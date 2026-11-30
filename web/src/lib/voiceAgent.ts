import { ApiError, speakText, voiceTurn, type Turn, type TurnResult } from "./api";
import type { Language } from "./languages";

/**
 * Hands-free voice conversation engine: the patient never presses a mic or send button.
 *
 * Two ways to listen, chosen by the page:
 *  - "server":  the microphone stays open; an AudioWorklet + energy-based voice detector cuts out each spoken
 *               sentence as a 16 kHz WAV and sends it to POST /api/voice/turn (speech-to-text, next question and
 *               text-to-speech in one request). Speaking over the assistant interrupts it (barge-in).
 *  - "browser": no server speech key needed. The browser's own SpeechRecognition (Chrome / Edge) listens
 *               continuously and the transcript goes to the same endpoint as text.
 * The reply is spoken with server audio when available, otherwise with the browser's voice.
 * The engine keeps the whole conversation history, because every question depends on the earlier answers.
 */

export type VoiceState = "connecting" | "listening" | "hearing" | "thinking" | "speaking" | "error" | "finished";
export type Engine = "server" | "browser" | "none";

export interface VoiceHandlers {
  onState: (s: VoiceState) => void;
  onLevel: (level: number) => void; // 0..1, drives the orb
  onUser: (text: string) => void; // what the patient said
  onReply: (r: TurnResult) => void; // the assistant's reply text (shown right away)
  onFinished: (r: TurnResult) => void; // the last reply was spoken: time to analyse
  onNotHeard: (count: number) => void;
  onError: (msg: string) => void;
  onIdle: () => void;
}

const TARGET_RATE = 16000;
const FRAME_MS = 20;
const PREROLL_FRAMES = 20; //          400 ms kept before speech starts so the first word is not clipped
const START_FRAMES = 8; //             160 ms of speech starts an utterance
const BARGE_IN_FRAMES = 18; //         360 ms (and a higher threshold) to interrupt the assistant
const HANGOVER_FRAMES = 45; //         900 ms of silence ends the utterance
const MAX_UTTERANCE_FRAMES = 1250; //  25 s
const MIN_VOICED_FRAMES = 15; //       under 300 ms of speech is a click or cough: ignore it
const MIN_RMS = 0.012;
const IDLE_MS = 120_000;
const MAX_TURNS = 24;

const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor() { super(); this.n = Math.round(sampleRate * ${FRAME_MS} / 1000); this.buf = new Float32Array(this.n); this.i = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.buf[this.i++] = ch[k];
      if (this.i === this.n) { this.port.postMessage(this.buf.slice()); this.i = 0; }
    }
    return true;
  }
}
registerProcessor("cap", Cap);
`;

export function encodeWav(samples: Int16Array, rate = TARGET_RATE): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, samples.length * 2, true);
  new Int16Array(buf, 44).set(samples);
  return new Blob([buf], { type: "audio/wav" });
}

function toPcm16(f: Float32Array, ratio: number): Int16Array {
  const n = Math.floor(f.length / ratio);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i * ratio);
    const e = Math.min(f.length, Math.max(s + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = s; j < e; j++) sum += f[j];
    const x = Math.max(-1, Math.min(1, sum / (e - s)));
    out[i] = x < 0 ? x * 0x8000 : x * 0x7fff;
  }
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecognition = any;
const speechRecognitionCtor = (): AnyRecognition | null => {
  const w = window as unknown as Record<string, AnyRecognition>;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};
export const browserCanListen = () => speechRecognitionCtor() !== null;

export class VoiceSession {
  readonly history: Turn[] = [];
  patientName = "";
  englishSummary = "";
  redFlag = false;

  private h: VoiceHandlers;
  private lang: Language;
  private engine: Engine;
  private state: VoiceState = "connecting";
  private closed = false;
  private muted = false;
  private hasMic = false;
  private turns = 0;
  private misses = 0;
  private lastActivity = Date.now();
  private idleTimer?: ReturnType<typeof setInterval>;
  private pulseTimer?: ReturnType<typeof setInterval>;

  // server engine
  private ctx?: AudioContext;
  private stream?: MediaStream;
  private node?: AudioWorkletNode;
  private audio: HTMLAudioElement | null = null;
  private noise = 0.004;
  private ring: Int16Array[] = [];
  private utter: Int16Array[] = [];
  private capturing = false;
  private run = 0;
  private silence = 0;
  private voiced = 0;
  private audioResolve?: () => void; //  resolves the pending speak() when playback is interrupted
  private serverVoice = false; // true while server audio (not the browser voice) is playing: barge-in is safe then

  // browser engine
  private recog: AnyRecognition | null = null;

  constructor(lang: Language, engine: Engine, handlers: VoiceHandlers) {
    this.lang = lang;
    this.engine = engine;
    this.h = handlers;
  }

  private set(s: VoiceState) {
    if (this.state === s) return;
    this.state = s;
    this.h.onState(s);
  }

  /** The state to rest in between turns. */
  private rest(): VoiceState {
    if (this.closed) return this.state;
    return this.hasMic || this.engine === "browser" ? "listening" : "error";
  }

  // --- start / stop ----------------------------------------------------------------------------------------
  /** Must be called from a click (it opens the microphone and unlocks audio playback). */
  async start(greeting: string) {
    if (this.engine === "server") await this.openMic();
    else if (this.engine === "browser") this.hasMic = true;
    this.lastActivity = Date.now();
    this.idleTimer = setInterval(() => {
      if (this.state === "listening" && Date.now() - this.lastActivity > IDLE_MS) this.h.onIdle();
    }, 1000);
    if (this.engine === "browser") {
      this.pulseTimer = setInterval(() => this.h.onLevel(this.state === "hearing" ? 0.25 + Math.random() * 0.45 : 0), 120);
    }
    this.history.push({ role: "assistant", text: greeting });
    await this.say(greeting);
    if (!this.closed && this.state !== "finished") this.afterSpeech();
  }

  private async openMic() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no mic");
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (this.closed) { this.stream.getTracks().forEach((t) => t.stop()); return; }
      this.ctx = new AudioContext();
      await this.ctx.resume();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      await this.ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.node = new AudioWorkletNode(this.ctx, "cap", { numberOfInputs: 1, numberOfOutputs: 0 });
      this.node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onFrame(e.data);
      src.connect(this.node);
      this.hasMic = true;
    } catch {
      this.hasMic = false;
      this.h.onError("mic");
      this.set("error");
    }
  }

  stop() {
    this.closed = true;
    clearInterval(this.idleTimer);
    clearInterval(this.pulseTimer);
    this.stopPlayback();
    try { this.recog?.abort(); } catch { /* already stopped */ }
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    window.speechSynthesis?.cancel();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) {
      this.capturing = false; this.utter = []; this.run = 0;
      try { this.recog?.abort(); } catch { /* ignore */ }
      if (this.state === "hearing") this.set("listening");
    } else if (this.engine === "browser" && this.state === "listening") {
      this.listenBrowser();
    }
    this.lastActivity = Date.now();
  }

  /** Stop talking and listen again (tap on the orb). */
  interrupt() {
    this.stopPlayback();
    window.speechSynthesis?.cancel();
    if (this.state === "speaking") this.afterSpeech();
  }

  /** A typed message goes through the same pipeline as speech. */
  async sendText(text: string) {
    const t = text.trim();
    if (!t || this.state === "thinking" || this.closed) return;
    this.interrupt();
    this.h.onUser(t); // shown right away
    await this.turn({ text: t, echoed: true });
  }

  // --- listening: server engine (worklet + VAD) -------------------------------------------------------------
  private onFrame(f: Float32Array) {
    if (this.closed) return;
    let sum = 0;
    for (let i = 0; i < f.length; i++) sum += f[i] * f[i];
    const rms = Math.sqrt(sum / f.length);
    this.h.onLevel(Math.min(1, rms * 9));
    if (this.muted || this.state === "thinking" || this.state === "connecting" || this.state === "error" || this.state === "finished") return;

    const speakingNow = this.state === "speaking";
    if (speakingNow && !this.serverVoice) return; // the browser voice would be picked up by the mic: do not listen while it talks
    const threshold = Math.max(MIN_RMS, this.noise * 3.2) * (speakingNow ? 2.2 : 1);
    const isSpeech = rms > threshold;
    if (!isSpeech && !this.capturing) this.noise = Math.max(0.002, this.noise * 0.95 + rms * 0.05);

    const pcm = toPcm16(f, this.ctx!.sampleRate / TARGET_RATE);

    if (!this.capturing) {
      this.ring.push(pcm);
      if (this.ring.length > PREROLL_FRAMES) this.ring.shift();
      this.run = isSpeech ? this.run + 1 : Math.max(0, this.run - 1);
      if (this.run >= (speakingNow ? BARGE_IN_FRAMES : START_FRAMES)) {
        if (speakingNow) this.stopPlayback(); // barge-in
        this.capturing = true;
        this.utter = [...this.ring];
        this.voiced = this.run;
        this.silence = 0;
        this.lastActivity = Date.now();
        this.set("hearing");
      }
      return;
    }

    this.utter.push(pcm);
    if (isSpeech) { this.voiced++; this.silence = 0; this.lastActivity = Date.now(); } else this.silence++;
    if (this.silence >= HANGOVER_FRAMES || this.utter.length >= MAX_UTTERANCE_FRAMES) this.finishUtterance();
  }

  private finishUtterance() {
    const frames = this.utter, voiced = this.voiced;
    this.capturing = false; this.utter = []; this.ring = []; this.run = 0; this.silence = 0; this.voiced = 0;
    if (voiced < MIN_VOICED_FRAMES) { this.set("listening"); return; } // noise burst
    const trimmed = frames.slice(0, Math.max(1, frames.length - (HANGOVER_FRAMES - 15)));
    const total = trimmed.reduce((n, a) => n + a.length, 0);
    const pcm = new Int16Array(total);
    let o = 0;
    for (const a of trimmed) { pcm.set(a, o); o += a.length; }
    void this.turn({ audio: encodeWav(pcm) });
  }

  // --- listening: browser engine (SpeechRecognition) ---------------------------------------------------------
  private listenBrowser() {
    if (this.closed || this.muted || this.engine !== "browser" || this.recog) return;
    if (this.state !== "listening" && this.state !== "hearing") return;
    const Ctor = speechRecognitionCtor();
    if (!Ctor) { this.set("error"); this.h.onError("no-speech-recognition"); return; }
    const r: AnyRecognition = new Ctor();
    r.lang = this.lang.tts;
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 1;
    let heard = "";
    r.onspeechstart = () => { this.lastActivity = Date.now(); this.set("hearing"); };
    r.onresult = (e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => {
      for (let i = 0; i < e.results.length; i++) if (e.results[i].isFinal) heard += e.results[i][0].transcript + " ";
    };
    r.onerror = (e: { error: string }) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.hasMic = false;
        this.h.onError("mic");
        this.set("error");
      }
    };
    r.onend = () => {
      this.recog = null;
      if (this.closed || this.muted) return;
      const text = heard.trim();
      if (text) { this.h.onUser(text); void this.turn({ text, echoed: true }); return; }
      if (this.state === "hearing") this.set("listening");
      if (this.state === "listening") setTimeout(() => this.listenBrowser(), 250);
    };
    this.recog = r;
    try { r.start(); } catch { this.recog = null; }
  }

  // --- one conversation turn --------------------------------------------------------------------------------
  private async turn(input: { audio?: Blob; text?: string; echoed?: boolean }) {
    try { this.recog?.abort(); } catch { /* ignore */ }
    this.recog = null;
    this.set("thinking");
    this.turns++;
    const form = new FormData();
    if (input.audio) form.append("audio", input.audio, "voice.wav");
    if (input.text) form.append("text", input.text);
    form.append("lang", this.lang.code);
    form.append("history", JSON.stringify(this.history));
    form.append("name", this.patientName);
    try {
      const res = await voiceTurn(form);
      if (this.closed) return;
      if (res.empty) {
        this.misses++;
        this.h.onNotHeard(this.misses);
        this.set(this.rest());
        if (this.engine === "browser") this.listenBrowser();
        return;
      }
      this.misses = 0;
      this.lastActivity = Date.now();
      this.history.push({ role: "patient", text: res.transcript });
      if (!input.echoed) this.h.onUser(res.transcript);
      const reply = res.reply ?? "";
      this.history.push({ role: "assistant", text: reply });
      if (res.patient_name) this.patientName = res.patient_name;
      if (res.english_summary) this.englishSummary = res.english_summary;
      this.redFlag = this.redFlag || !!res.red_flag;
      this.h.onReply(res);
      if (this.turns >= MAX_TURNS) res.done = true;

      await this.speak(reply, res.audio ? `data:${res.audio_mime || "audio/mpeg"};base64,${res.audio}` : null);
      if (this.closed) return;
      if (res.done) {
        this.set("finished");
        this.h.onFinished(res);
      } else if (!this.capturing) {
        this.afterSpeech(); // if the patient already started talking over the reply, stay in "hearing"
      }
    } catch (e) {
      if (this.closed) return;
      const err = e as ApiError;
      this.h.onError(err.code === "key_not_set" ? "key_not_set" : err.status === 429 ? "busy" : err.message || "network");
      this.set(this.rest());
      if (this.engine === "browser") this.listenBrowser();
    }
  }

  private afterSpeech() {
    if (this.closed || this.state === "finished") return;
    this.lastActivity = Date.now();
    this.set(this.rest());
    if (this.engine === "browser") this.listenBrowser();
  }

  // --- speaking -------------------------------------------------------------------------------------------------
  /** Speak a line that is not part of a turn (the greeting). */
  async say(text: string) {
    let audioUrl: string | null = null;
    try {
      const r = await speakText(text, this.lang.code);
      if (r.audio) audioUrl = `data:${r.audio_mime || "audio/mpeg"};base64,${r.audio}`;
    } catch { /* the browser voice is the fallback */ }
    await this.speak(text, audioUrl);
  }

  private async speak(text: string, audioUrl: string | null) {
    this.set("speaking");
    this.stopPlayback();
    if (audioUrl) {
      this.serverVoice = true;
      await new Promise<void>((resolve) => {
        const a = new Audio(audioUrl);
        this.audio = a;
        const done = () => { if (this.audio === a) this.audio = null; this.audioResolve = undefined; resolve(); };
        this.audioResolve = done;
        a.onended = done;
        a.onerror = done;
        a.play().catch(done); // autoplay blocked: the text is on screen
      });
      return;
    }
    this.serverVoice = false;
    await this.speakBrowser(text);
  }

  private speakBrowser(text: string): Promise<void> {
    return new Promise((resolve) => {
      const synth = window.speechSynthesis;
      if (!synth || !text) return resolve();
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.lang.tts;
      u.rate = 0.95;
      const want = this.lang.tts.toLowerCase();
      const voices = synth.getVoices();
      const v = voices.find((x) => x.lang.replace("_", "-").toLowerCase() === want) ||
        voices.find((x) => x.lang.toLowerCase().startsWith(this.lang.code));
      if (v) u.voice = v;
      let finished = false;
      const fin = () => { if (finished) return; finished = true; clearTimeout(timer); resolve(); };
      const timer = setTimeout(fin, Math.min(25000, 3000 + text.length * 130)); // some devices never fire onend
      u.onend = fin;
      u.onerror = fin;
      synth.speak(u);
    });
  }

  private stopPlayback() {
    const a = this.audio;
    const resolve = this.audioResolve;
    this.audio = null;
    this.audioResolve = undefined;
    if (a) { a.onended = null; a.onerror = null; a.pause(); }
    resolve?.(); // never leave a turn waiting on audio that was cut off
  }
}

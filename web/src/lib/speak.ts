import { speakText } from "./api";
import type { Language } from "./languages";

let current: HTMLAudioElement | null = null;

/** Play base64 audio from the server (edge-tts). Resolves when it ends or fails. */
export function playAudio(base64: string, mime = "audio/mpeg"): Promise<void> {
  stopSpeaking();
  return new Promise((resolve) => {
    const a = new Audio(`data:${mime};base64,${base64}`);
    current = a;
    const done = () => { if (current === a) current = null; resolve(); };
    a.onended = done;
    a.onerror = done;
    a.play().catch(done); // autoplay blocked: the text is already on screen
  });
}

/** Speak with the browser's own voice (last resort when the server voice is unavailable). */
export function speakWithBrowser(text: string, lang: Language): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || !text) return resolve();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang.tts;
    u.rate = 0.95;
    const v = synth.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang.code));
    if (v) u.voice = v;
    let finished = false;
    const fin = () => { if (!finished) { finished = true; clearTimeout(t); resolve(); } };
    const t = setTimeout(fin, Math.min(20000, 2500 + text.length * 120));
    u.onend = fin;
    u.onerror = fin;
    synth.speak(u);
  });
}

export function stopSpeaking() {
  current?.pause();
  current = null;
  window.speechSynthesis?.cancel();
}

/** Speak a text once: server voice when the backend has one, otherwise the browser's voice. */
export async function speakOnce(text: string, lang: Language) {
  stopSpeaking();
  try {
    const r = await speakText(text, lang.code);
    if (r.audio) {
      const a = new Audio(`data:${r.audio_mime || "audio/mpeg"};base64,${r.audio}`);
      current = a;
      await a.play();
      return;
    }
  } catch { /* fall through to the browser voice */ }
  const synth = window.speechSynthesis;
  if (!synth) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang.tts;
  u.rate = 0.95;
  const voices = synth.getVoices();
  const v = voices.find((x) => x.lang.replace("_", "-").toLowerCase() === lang.tts.toLowerCase()) ||
    voices.find((x) => x.lang.toLowerCase().startsWith(lang.code));
  if (v) u.voice = v;
  synth.speak(u);
}

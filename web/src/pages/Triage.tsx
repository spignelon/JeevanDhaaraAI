import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Globe, Loader2, Mic, Phone, PhoneOff, Send, Volume2, VolumeX } from "lucide-react";
import { chatTurn, getConfig, speakText, type ServerConfig, type Turn } from "../lib/api";
import { LANGUAGES, getLanguage, type Language } from "../lib/languages";
import { rememberCall } from "../lib/peer";
import { playAudio, speakWithBrowser, stopSpeaking } from "../lib/speak";
import { requestLocation, submitForTriage, type Conversation, type Coords } from "../lib/triage";
import Orb, { type OrbState } from "../components/Orb";
import { Button, Card, Eyebrow } from "../components/ui";

interface Msg { who: "ai" | "me"; text: string }

/**
 * Text conversation. The patient dictates (for example with the Wispr Flow desktop app typing into this box) or types,
 * then presses Send. The reply comes from the local LLM and is spoken aloud with edge-tts.
 */
export default function Triage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [cfg, setCfg] = useState<ServerConfig | null | undefined>(undefined);
  const [lang, setLang] = useState<Language | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [finished, setFinished] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const conv = useRef<Conversation>({ history: [], patientName: "", englishSummary: "", redFlag: false });
  const coords = useRef<Coords | null>(null);
  const startedAt = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const retry = useRef<(() => void) | null>(null);
  const voice = useRef(true);
  voice.current = voiceOn;

  useEffect(() => {
    getConfig().then(setCfg).catch(() => setCfg(null));
    return () => stopSpeaking();
  }, []);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [messages, busy]);

  const add = (who: Msg["who"], text: string) => setMessages((m) => [...m, { who, text }]);

  /** Speak one line: server voice (edge-tts) when we have audio, otherwise the browser's voice. */
  const say = async (l: Language, text: string, audio?: string | null, mime?: string | null) => {
    if (!voice.current) return;
    setSpeaking(true);
    try {
      if (audio) await playAudio(audio, mime || "audio/mpeg");
      else await speakWithBrowser(text, l);
    } finally {
      setSpeaking(false);
    }
  };

  const finalize = async (l: Language) => {
    setAnalyzing(true);
    try {
      const { callId, classification } = await submitForTriage(conv.current, l, startedAt.current, coords.current);
      rememberCall(callId);
      nav(`${classification === "emergency" ? "/emergency" : "/report"}/${callId}?lang=${l.code}`);
    } catch {
      setAnalyzing(false);
      setNotice("We could not analyse the consultation. If this is urgent, call 112.");
      retry.current = () => void finalize(l);
    }
  };

  const begin = (l: Language) => {
    setLang(l);
    setMessages([{ who: "ai", text: l.ui.greeting }]);
    conv.current = { history: [{ role: "assistant", text: l.ui.greeting }], patientName: "", englishSummary: "", redFlag: false };
    startedAt.current = Date.now();
    requestLocation(coords);
    setTimeout(() => input.current?.focus(), 100);
    // Greeting: a click just happened, so the browser allows audio.
    void speakText(l.ui.greeting, l.code)
      .then((r) => say(l, l.ui.greeting, r.audio, r.audio_mime))
      .catch(() => say(l, l.ui.greeting));
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || busy || finished || !lang) return;
    stopSpeaking();
    setSpeaking(false);
    setDraft("");
    setNotice(null);
    add("me", text);
    setBusy(true);
    try {
      const res = await chatTurn({ lang: lang.code, text, history: conv.current.history, name: conv.current.patientName, speak: voice.current });
      const reply = res.reply ?? "";
      conv.current.history = [...conv.current.history, { role: "patient", text } as Turn, { role: "assistant", text: reply } as Turn];
      if (res.patient_name) conv.current.patientName = res.patient_name;
      if (res.english_summary) conv.current.englishSummary = res.english_summary;
      conv.current.redFlag = conv.current.redFlag || !!res.red_flag;
      add("ai", reply);
      setBusy(false);
      await say(lang, reply, res.audio, res.audio_mime);
      if (res.done) {
        setFinished(true);
        void finalize(lang);
      } else {
        input.current?.focus();
      }
    } catch (e) {
      setBusy(false);
      setNotice(((e as Error).message || "").length > 0 ? "Could not reach the server. Check that the app is running and try again." : "Something went wrong.");
      setDraft(text); // give the message back so nothing is lost
    }
  };

  const end = () => { stopSpeaking(); nav("/"); };
  const orb: OrbState = finished ? "finished" : busy ? "thinking" : speaking ? "speaking" : "idle";

  // ------------------------------------------------------------------------------------------ language picker
  if (!lang) {
    const preferred = params.get("lang") ? getLanguage(params.get("lang") || undefined).code : null;
    const llmDown = cfg && !cfg.llm.ready && cfg.llm.provider === "llamacpp";
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:py-16">
        <div className="text-center">
          <Eyebrow>Start triage</Eyebrow>
          <h1 className="mt-2 text-3xl font-extrabold text-sky-950 sm:text-4xl">अपनी भाषा चुनें · Choose your language</h1>
          <p className="mx-auto mt-3 max-w-xl text-slate-600">
            Describe how you feel in your language. Dictate with the Wispr Flow app on your computer, or type, then press Send. Each reply is spoken aloud.
          </p>
        </div>
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              onClick={() => begin(l)}
              className={`group rounded-3xl border-2 bg-white p-6 text-center shadow-card transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-glow ${preferred === l.code ? "border-teal-500" : "border-teal-200"}`}
            >
              <span className="block text-3xl font-bold text-sky-950">{l.label}</span>
              <span className="mt-1 block text-sm text-slate-500">{l.english}</span>
            </button>
          ))}
        </div>
        {llmDown && (
          <p className="mt-6 text-center text-sm text-amber-700">The local language model is still starting. Questions will use the built-in script until it is ready.</p>
        )}
        <div className="mt-10 flex justify-center">
          <a href="tel:112" className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-2.5 font-bold text-white shadow-lg shadow-red-600/25">
            <Phone className="size-4" /> Call 112
          </a>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------------------------------ conversation
  const status = busy ? lang.ui.thinking : speaking ? lang.ui.speaking : finished ? "…" : lang.ui.typeHere;
  const hint = !busy && !speaking && !finished ? "Dictate with Wispr Flow or type, then press Send" : "";

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-6 lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:py-6 short:h-[calc(100dvh-8.5rem)] short:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] short:grid-rows-[minmax(0,1fr)] short:gap-3 short:py-3 md:short:h-[calc(100dvh-4rem)]">
      {analyzing && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-sky-950/60 backdrop-blur-sm">
          <Card className="flex flex-col items-center gap-4 p-10">
            <Loader2 className="size-10 animate-spin text-teal-500" />
            <p className="text-lg font-bold text-sky-950">Analysing your consultation…</p>
            <p className="text-sm text-slate-500">This takes a few seconds</p>
          </Card>
        </div>
      )}

      <Card className="flex flex-col items-center justify-between gap-4 bg-gradient-to-b from-white to-sky-50 p-4 sm:gap-6 sm:p-8 short:gap-2 short:p-3 short:sm:p-3 short:sm:gap-2">
        <div className="flex w-full items-center justify-between">
          <button
            onClick={() => { stopSpeaking(); setSpeaking(false); setLang(null); }}
            className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-bold text-sky-900 hover:bg-sky-50"
          >
            <Globe className="size-4" /> {lang.label}
          </button>
          <span className="hidden text-xs font-semibold text-slate-500 sm:inline short:hidden">
            {cfg?.llm.ready ? `AI: local ${cfg.llm.provider === "gemini" ? "Gemini" : "Gemma 3 1B"}` : "AI: built-in script"} · Voice: {cfg?.tts === "edge" ? "edge-tts" : "browser"}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-center gap-4 py-1 sm:flex-col sm:gap-6 sm:py-2 short:flex-row! short:gap-4 short:py-0">
          <div className="hidden sm:block short:hidden"><Orb state={orb} size={210} onClick={() => { stopSpeaking(); setSpeaking(false); }} /></div>
          <div className="sm:hidden short:block"><Orb state={orb} size={84} onClick={() => { stopSpeaking(); setSpeaking(false); }} /></div>
          <div className="text-left sm:text-center short:text-left" aria-live="polite">
            <p className="text-xl font-extrabold text-sky-950 sm:text-2xl">{status}</p>
            {hint && <p className="mt-1 hidden text-sm text-slate-500 sm:block">{hint}</p>}
          </div>
        </div>

        <div className="flex items-center gap-3 [&_button]:size-12 sm:[&_button]:size-14 [&_a]:size-12 sm:[&_a]:size-14">
          <button
            onClick={() => { const v = !voiceOn; setVoiceOn(v); if (!v) { stopSpeaking(); setSpeaking(false); } }}
            aria-label={voiceOn ? "Turn spoken replies off" : "Turn spoken replies on"}
            className={`grid size-14 place-items-center rounded-full border shadow-sm ${voiceOn ? "border-sky-200 bg-white text-sky-900" : "border-red-200 bg-red-50 text-red-600"}`}
          >
            {voiceOn ? <Volume2 /> : <VolumeX />}
          </button>
          <button onClick={end} className="inline-flex !h-12 !w-auto items-center gap-2 rounded-full bg-red-600 px-6 font-bold sm:!h-14 sm:px-7 text-white shadow-lg shadow-red-600/25 hover:bg-red-700">
            <PhoneOff className="size-5" /> End
          </button>
          <a href="tel:112" aria-label="Call 112" className="grid size-14 place-items-center rounded-full border border-red-200 bg-red-50 text-red-600 shadow-sm">
            <Phone />
          </a>
        </div>
      </Card>

      <Card className="flex h-[calc(100dvh-27rem)] min-h-[320px] flex-col overflow-hidden lg:h-auto lg:min-h-[420px] short:h-auto short:min-h-0">
        <div className="flex items-center justify-between border-b border-sky-100 px-5 py-4">
          <h2 className="font-bold text-sky-950">Conversation</h2>
          <span className="text-xs font-semibold text-slate-400">{lang.english}</span>
        </div>
        {notice && (
          <div className="mx-5 mt-4 flex items-start justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span>{notice}</span>
            {retry.current && <Button size="sm" onClick={() => { setNotice(null); retry.current?.(); }}>Try again</Button>}
          </div>
        )}
        <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.who === "me" ? "justify-end" : "justify-start"}`}>
              <p className={`max-w-[85%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl px-4 py-3 text-[17px] leading-relaxed ${m.who === "me" ? "rounded-br-md bg-teal-500 text-white" : "rounded-bl-md bg-sky-50 text-sky-950"}`}>
                {m.text}
              </p>
            </div>
          ))}
          {busy && (
            <div className="flex justify-start">
              <p className="rounded-2xl rounded-bl-md bg-sky-50 px-4 py-3 text-slate-400">…</p>
            </div>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="scroll-mb-24 border-t border-sky-100 p-3">
          <div className="flex items-end gap-2">
            <textarea
              ref={input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
              placeholder={lang.ui.typeHere}
              rows={2}
              disabled={finished}
              className="max-h-40 min-h-[56px] min-w-0 flex-1 resize-none rounded-2xl border border-sky-200 bg-sky-50/60 px-4 py-3 text-lg text-sky-950 outline-none placeholder:text-slate-400 focus:border-teal-400 focus:bg-white"
            />
            <Button type="submit" size="lg" aria-label={lang.ui.send} disabled={!draft.trim() || busy || finished} className="h-14 shrink-0">
              <Send className="size-5" /> <span className="hidden sm:inline">{lang.ui.send}</span>
            </Button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 px-1 text-xs text-slate-400">
            <Mic className="size-3.5" /> Click the box and dictate with the Wispr Flow app, or type. Press Enter or Send.
          </p>
        </form>
      </Card>
    </div>
  );
}

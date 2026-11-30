import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Globe, Keyboard, Loader2, Mic, MicOff, Phone, PhoneOff, Send } from "lucide-react";
import { getConfig, type ServerConfig } from "../lib/api";
import { LANGUAGES, getLanguage, type Language } from "../lib/languages";
import { browserCanListen, VoiceSession, type Engine, type VoiceState } from "../lib/voiceAgent";
import { rememberCall } from "../lib/peer";
import { requestLocation, submitForTriage, type Coords } from "../lib/triage";
import { stopSpeaking } from "../lib/speak";
import Orb from "../components/Orb";
import { Button, Card, Eyebrow } from "../components/ui";

interface Msg { who: "ai" | "me"; text: string }

export default function Triage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [cfg, setCfg] = useState<ServerConfig | null | undefined>(undefined);
  const [lang, setLang] = useState<Language | null>(null);
  const [state, setState] = useState<VoiceState>("connecting");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [muted, setMuted] = useState(false);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [engine, setEngine] = useState<Engine>("none");

  const session = useRef<VoiceSession | null>(null);
  const level = useRef<((l: number) => void) | null>(null);
  const coords = useRef<Coords | null>(null);
  const startedAt = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getConfig().then(setCfg).catch(() => setCfg(null));
    return () => { session.current?.stop(); stopSpeaking(); };
  }, []);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [messages, state]);

  const add = (who: Msg["who"], text: string) => setMessages((m) => [...m, { who, text }]);

  const finalize = async (s: VoiceSession, l: Language) => {
    setAnalyzing(true);
    try {
      const { callId, classification } = await submitForTriage(s, l, startedAt.current, coords.current);
      rememberCall(callId);
      s.stop();
      nav(`${classification === "emergency" ? "/emergency" : "/report"}/${callId}?lang=${l.code}`);
    } catch {
      setAnalyzing(false);
      setNotice("We could not analyse the consultation. If this is urgent, call 112.");
      retry.current = () => void finalize(s, l);
    }
  };
  const retry = useRef<(() => void) | null>(null);

  const begin = (l: Language) => {
    const chosen: Engine = cfg?.speech_to_text ? "server" : browserCanListen() ? "browser" : "none";
    setEngine(chosen);
    setLang(l);
    setMessages([{ who: "ai", text: l.ui.greeting }]);
    setNotice(null);
    startedAt.current = Date.now();
    requestLocation(coords);

    const s = new VoiceSession(l, chosen, {
      onState: setState,
      onLevel: (v) => level.current?.(v),
      onUser: (t) => add("me", t),
      onReply: (r) => add("ai", r.reply ?? ""),
      onFinished: () => void finalize(s, l),
      onNotHeard: (n) => { if (n >= 2) setNotice(l.ui.notHeard); },
      onError: (code) => {
        if (code === "mic") setNotice("The microphone is off or blocked. You can type your answers below.");
        else if (code === "key_not_set") setNotice("Speech key not set on the server. You can type your answers below.");
        else if (code === "busy") setNotice("The assistant is busy. Please try again in a moment.");
        else if (code === "no-speech-recognition") setNotice("This browser cannot listen. Please type your answers below.");
        else setNotice("Could not reach the server. Check your connection and try again.");
      },
      onIdle: () => setNotice("Still there? Just start talking, or type below."),
    });
    session.current = s;
    void s.start(l.ui.greeting);
  };

  // A language chosen on the home page is only highlighted: browsers allow the microphone only after a click.
  const preset = params.get("lang");

  const end = () => {
    session.current?.stop();
    stopSpeaking();
    nav("/");
  };
  const send = () => {
    const t = draft.trim();
    if (!t) return;
    setDraft("");
    void session.current?.sendText(t);
  };

  // ------------------------------------------------------------------------------------------ language picker
  if (!lang) {
    const preferred = preset ? getLanguage(preset).code : null;
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:py-16">
        <div className="text-center">
          <Eyebrow>Start triage</Eyebrow>
          <h1 className="mt-2 text-3xl font-extrabold text-sky-950 sm:text-4xl">अपनी भाषा चुनें · Choose your language</h1>
          <p className="mx-auto mt-3 max-w-xl text-slate-600">
            Tap your language once and allow the microphone. After that, just talk: there is nothing else to press.
          </p>
        </div>
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              disabled={cfg === undefined}
              onClick={() => begin(l)}
              className={`group rounded-3xl border-2 bg-white p-6 text-center shadow-card transition hover:-translate-y-0.5 hover:border-teal-400 hover:shadow-glow disabled:opacity-60 ${preferred === l.code ? "border-teal-500" : "border-teal-200"}`}
            >
              <span className="block text-3xl font-bold text-sky-950">{l.label}</span>
              <span className="mt-1 block text-sm text-slate-500">{l.english}</span>
            </button>
          ))}
        </div>
        {cfg !== undefined && !cfg?.speech_to_text && !browserCanListen() && (
          <p className="mt-6 text-center text-sm text-amber-700">Voice listening is not available in this browser, so you will type your answers.</p>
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
  const status =
    state === "hearing" ? lang.ui.hearing
    : state === "thinking" ? lang.ui.thinking
    : state === "speaking" ? lang.ui.speaking
    : state === "finished" ? "…"
    : state === "error" ? lang.ui.typeHere
    : lang.ui.listening;
  const hint = state === "listening" ? lang.ui.justTalk : state === "speaking" ? "Tap the circle to interrupt" : "";

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-6 lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:py-6">
      {analyzing && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-sky-950/60 backdrop-blur-sm">
          <Card className="flex flex-col items-center gap-4 p-10">
            <Loader2 className="size-10 animate-spin text-teal-500" />
            <p className="text-lg font-bold text-sky-950">Analysing your consultation…</p>
            <p className="text-sm text-slate-500">This takes a few seconds</p>
          </Card>
        </div>
      )}

      <Card className="flex flex-col items-center justify-between gap-6 bg-gradient-to-b from-white to-sky-50 p-6 sm:p-8">
        <div className="flex w-full items-center justify-between">
          <button
            onClick={() => { session.current?.stop(); stopSpeaking(); setLang(null); setState("connecting"); }}
            className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-bold text-sky-900 hover:bg-sky-50"
          >
            <Globe className="size-4" /> {lang.label}
          </button>
          <span className="text-xs font-semibold text-slate-500">
            {engine === "server" ? `Speech: ${(cfg?.stt ?? []).map((n) => n[0].toUpperCase() + n.slice(1)).join(" → ")}` : engine === "browser" ? "Speech: browser" : "Typing mode"}
          </span>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-2">
          <div className="hidden sm:block">
            <Orb state={state} muted={muted} size={230} levelSource={level} onClick={() => session.current?.interrupt()} />
          </div>
          <div className="sm:hidden">
            <Orb state={state} muted={muted} size={170} levelSource={level} onClick={() => session.current?.interrupt()} />
          </div>
          <div className="text-center" aria-live="polite">
            <p className="text-2xl font-extrabold text-sky-950">{status}</p>
            {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {engine !== "none" && (
            <button
              onClick={() => { const m = !muted; setMuted(m); session.current?.setMuted(m); }}
              aria-label={muted ? "Unmute" : "Mute"}
              className={`grid size-14 place-items-center rounded-full border ${muted ? "border-red-200 bg-red-50 text-red-600" : "border-sky-200 bg-white text-sky-900"} shadow-sm`}
            >
              {muted ? <MicOff /> : <Mic />}
            </button>
          )}
          <button onClick={end} className="inline-flex h-14 items-center gap-2 rounded-full bg-red-600 px-7 font-bold text-white shadow-lg shadow-red-600/25 hover:bg-red-700">
            <PhoneOff className="size-5" /> End
          </button>
          <a href="tel:112" aria-label="Call 112" className="grid size-14 place-items-center rounded-full border border-red-200 bg-red-50 text-red-600 shadow-sm">
            <Phone />
          </a>
        </div>
      </Card>

      <Card className="flex min-h-[420px] flex-col overflow-hidden">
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
              <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-[17px] leading-relaxed ${m.who === "me" ? "rounded-br-md bg-teal-500 text-white" : "rounded-bl-md bg-sky-50 text-sky-950"}`}>
                {m.text}
              </p>
            </div>
          ))}
          {state === "thinking" && (
            <div className="flex justify-start">
              <p className="rounded-2xl rounded-bl-md bg-sky-50 px-4 py-3 text-slate-400">…</p>
            </div>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-center gap-2 border-t border-sky-100 p-3">
          <Keyboard className="ml-2 size-5 shrink-0 text-slate-400" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={lang.ui.typeHere}
            className="h-12 min-w-0 flex-1 rounded-2xl border border-sky-100 bg-sky-50/60 px-4 text-base text-sky-950 outline-none placeholder:text-slate-400 focus:border-teal-400 focus:bg-white"
          />
          <Button type="submit" aria-label={lang.ui.send} disabled={!draft.trim() || state === "thinking"}><Send className="size-4" /></Button>
        </form>
      </Card>
    </div>
  );
}

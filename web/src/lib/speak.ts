import { speakText } from "./api";
import type { Language } from "./languages";

let current: HTMLAudioElement | null = null;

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

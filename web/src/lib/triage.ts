import { analyze } from "./api";
import type { Turn } from "./api";
import type { Language } from "./languages";

export interface Coords { latitude: number; longitude: number }

/** Everything the triage agents need to know about a finished conversation. */
export interface Conversation {
  history: Turn[];
  patientName: string;
  englishSummary: string;
  redFlag: boolean;
}

/** Ask the browser for the patient's location without blocking the conversation. */
export function requestLocation(into: { current: Coords | null }) {
  if (!("geolocation" in navigator)) return;
  navigator.geolocation.getCurrentPosition(
    (p) => { into.current = { latitude: p.coords.latitude, longitude: p.coords.longitude }; },
    () => { /* optional: the ambulance map falls back to a default location */ },
    { timeout: 8000, maximumAge: 60000 }
  );
}

/**
 * Hand the finished conversation to the triage agents. The query keeps the same shape the triage service
 * has always parsed; call_id joins the app, both services and the database.
 */
export async function submitForTriage(session: Conversation, lang: Language, startedAt: number, coords: Coords | null) {
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const duration = `${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`;
  const callId = `CALL_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
  const name = (session.patientName || "Patient").replace(/[.\n]/g, " ").trim();
  const gps = coords ? `Patient GPS: ${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}. ` : "";
  const transcript = session.history.map((t) => `${t.role === "assistant" ? "Doctor" : "Patient"}: ${t.text}`).join("\n");
  const summary = (session.englishSummary || "").replace(/\s+/g, " ");

  const query = `Call ID: ${callId}. Patient name: ${name}. Language: ${lang.code}. ${gps}Red flag: ${session.redFlag ? "yes" : "no"}. Patient had a voice consultation lasting ${duration}.

English summary: ${summary}

Full conversation transcript:
${transcript}`;

  const result = await analyze(query);
  return { callId, classification: result.classification };
}

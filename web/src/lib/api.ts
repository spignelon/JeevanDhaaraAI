// API client. In Docker, nginx serves the app and proxies /api, /agents and /peerjs (same origin, no CORS).
// In `npm run dev`, vite.config.ts proxies the same paths.

export const API = "/api";
export const AGENTS = "/agents";

export interface ServerConfig {
  llm: { provider: string; ready: boolean };
  tts: "edge" | "browser";
  gemini: boolean;
  wispr: boolean;
  nokia: boolean;
  storage: string;
}

export interface Turn { role: "assistant" | "patient"; text: string }

export interface ChatResult {
  empty: boolean;
  transcript?: string;
  reply?: string;
  done?: boolean;
  red_flag?: boolean;
  english_summary?: string;
  patient_name?: string;
  mode?: string;
  audio?: string | null;
  audio_mime?: string | null;
  providers?: { llm: string | null; tts: string | null };
  timings?: { think_ms: number; tts_ms: number };
}

export interface MedicalRecord {
  call_id: string;
  patient_information: { name: string; date: string; duration: string };
  chief_complaint: string;
  reported_symptoms: string[];
  ai_analysis: string;
  recommended_specialty: string;
  language?: string;
  transcript?: string;
  created_at?: string;
}

export interface EmergencyRecord {
  call_id: string;
  status: string;
  driver: { name: string; status: string; latitude: number; longitude: number };
  patient: { location: string; latitude: number; longitude: number };
  patient_name?: string;
  chief_complaint?: string;
  language?: string;
  created_at?: string;
}

export interface StatusResponse {
  call_id: string;
  emergency_details: EmergencyRecord | "No emergency data";
  medical_record_details: MedicalRecord | "No medical record data";
}

export interface AnalyzeResponse {
  classification: "emergency" | "non_emergency" | "unknown";
  message?: string;
  result?: unknown;
}

export interface DashboardRequest {
  call_id: string;
  kind: "emergency" | "consultation";
  priority: "high" | "normal";
  name: string;
  complaint: string;
  specialty: string;
  symptoms: string[];
  summary: string;
  status: string;
  language: string;
  created_at: string;
  location: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(url: string, init: RequestInit = {}, timeoutMs = 45000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      let code: string | undefined;
      try {
        const body = await res.json();
        msg = body.message || body.detail || body.error || msg;
        code = body.error;
      } catch { /* not JSON */ }
      throw new ApiError(msg, res.status, code);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const getConfig = () => request<ServerConfig>(`${API}/config`, {}, 8000);

/** One chat turn: the patient's message in, the assistant's reply (and its spoken audio) out. */
export const chatTurn = (body: { lang: string; text: string; history: Turn[]; name: string; speak: boolean }) =>
  request<ChatResult>(`${API}/chat/turn`, post(body), 60000);

export const speakText = (text: string, lang: string) =>
  request<{ audio: string | null; audio_mime: string | null; provider: string | null }>(`${API}/tts`, post({ text, lang }), 30000);

export async function localize(lang: string, text: string, specialty?: string): Promise<string> {
  try {
    return (await request<{ text: string }>(`${API}/localize`, post({ lang, text, specialty }), 45000)).text;
  } catch {
    return text;
  }
}

export const analyze = (query: string) => request<AnalyzeResponse>(`${AGENTS}/analyze`, post({ query }), 90000);

export const getStatus = (callId: string) =>
  request<StatusResponse>(`${API}/status?call_id=${encodeURIComponent(callId)}`, {}, 15000);

export async function pollStatus(callId: string, attempts = 12, interval = 1500): Promise<StatusResponse> {
  for (let i = 0; i < attempts; i++) {
    try {
      const s = await getStatus(callId);
      if (typeof s.emergency_details === "object" || typeof s.medical_record_details === "object") return s;
    } catch { /* record not written yet */ }
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error("The report is not ready yet. Please try again in a moment.");
}

export const getRequests = async () =>
  (await request<{ requests: DashboardRequest[] }>(`${API}/requests`, {}, 15000)).requests;

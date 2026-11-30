// API client for the JeevanDhaara AI backend (FastAPI) and triage service (Flask + LangGraph).
import { Platform } from 'react-native'

// Where the services live:
//  - Docker/web build: nginx serves the app and proxies /api and /agents (same origin, no CORS).
//  - Expo dev (web or phone): http://localhost:8000 / :5000. On an Android phone over USB run
//    `adb reverse tcp:8000 tcp:8000 && adb reverse tcp:5000 tcp:5000`.
//  - Anything else: set EXPO_PUBLIC_BACKEND_URL and EXPO_PUBLIC_AGENTS_URL (for example your laptop's LAN IP).
const isWeb = Platform.OS === 'web'
const webSameOrigin = isWeb && !__DEV__
export const BACKEND_BASE_URL =
  process.env.EXPO_PUBLIC_BACKEND_URL || (webSameOrigin ? '/api' : 'http://localhost:8000')
export const MULTI_AGENT_BASE_URL =
  process.env.EXPO_PUBLIC_AGENTS_URL || (webSameOrigin ? '/agents' : 'http://localhost:5000')

// ---------------------------------------------------------------- types
// These mirror the Pydantic models in backend/main.py. Change them together.

export interface EmergencyResponse {
  classification: 'emergency'
  message: string
  result: {
    call_sid: string
    ambulance_location: { latitude: number; longitude: number } | null
    status: string
  }
}

export interface NonEmergencyResponse {
  classification: 'non_emergency'
  message: string
  result: MedicalRecord
}

export type AnalyzeResponse = EmergencyResponse | NonEmergencyResponse

export interface MedicalRecord {
  call_id: string
  patient_information: { name: string; date: string; duration: string }
  chief_complaint: string
  reported_symptoms: string[]
  ai_analysis: string
  recommended_specialty: string
  language?: string
  transcript?: string
  created_at?: string
}

export interface DriverInfo {
  name: string
  status: string
  latitude: number
  longitude: number
}

export interface PatientLocation {
  location: string
  latitude: number
  longitude: number
}

export interface EmergencyRecord {
  call_id: string
  status: string
  driver: DriverInfo
  patient: PatientLocation
  patient_name?: string
  chief_complaint?: string
  language?: string
  created_at?: string
}

export interface StatusResponse {
  call_id: string
  emergency_details: EmergencyRecord | 'No emergency data'
  medical_record_details: MedicalRecord | 'No medical record data'
}

export interface ServerConfig {
  gemini: boolean
  wispr: boolean
  speech_to_text: boolean
  storage: string
}

export interface Turn {
  role: 'assistant' | 'patient'
  text: string
}

export interface ConverseResult {
  reply: string
  done: boolean
  red_flag: boolean
  english_summary: string
  patient_name?: string
  mode?: string
}

export interface TranscribeResult {
  text: string
  language: string
  provider: string
  note?: string
}

export interface DashboardRequest {
  call_id: string
  kind: 'emergency' | 'consultation'
  priority: 'high' | 'normal'
  name: string
  complaint: string
  specialty: string
  symptoms: string[]
  summary: string
  status: string
  language: string
  created_at: string
  location: string
}

export class KeyNotSetError extends Error {
  constructor(message = 'Speech-to-text key not set') {
    super(message)
    this.name = 'KeyNotSetError'
  }
}

// ---------------------------------------------------------------- helpers

async function request<T>(url: string, init: RequestInit = {}, timeoutMs = 30000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok) {
      let detail = ''
      try {
        const body = await response.json()
        detail = body.message || body.detail || body.error || ''
      } catch {}
      if (response.status === 503 && detail.toLowerCase().includes('key')) throw new KeyNotSetError(detail)
      const err: any = new Error(detail || `Request failed (${response.status})`)
      err.status = response.status
      throw err
    }
    return (await response.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

// ---------------------------------------------------------------- voice pipeline

export const getConfig = () => request<ServerConfig>(`${BACKEND_BASE_URL}/config`, {}, 8000)

/** Upload a recording. `uri` is a file:// path on phones and a blob: URL on web. */
export async function transcribeAudio(uri: string, lang: string): Promise<TranscribeResult> {
  const form = new FormData()
  if (isWeb) {
    const blob = await (await fetch(uri)).blob()
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
    form.append('file', blob, `speech.${ext}`)
  } else {
    const ext = (uri.split('.').pop() || 'm4a').split('?')[0]
    form.append('file', { uri, name: `speech.${ext}`, type: `audio/${ext === 'm4a' ? 'mp4' : ext}` } as any)
  }
  form.append('lang', lang)
  return request<TranscribeResult>(`${BACKEND_BASE_URL}/transcribe`, { method: 'POST', body: form }, 60000)
}

export const converse = (lang: string, history: Turn[], name = '') =>
  request<ConverseResult>(`${BACKEND_BASE_URL}/converse`, json({ lang, history, name }), 45000)

export async function localize(lang: string, text: string): Promise<string> {
  try {
    const out = await request<{ text: string }>(`${BACKEND_BASE_URL}/localize`, json({ lang, text }), 45000)
    return out.text
  } catch {
    return text
  }
}

// ---------------------------------------------------------------- triage + records

export const analyzeQuery = (query: string) =>
  request<AnalyzeResponse>(`${MULTI_AGENT_BASE_URL}/analyze`, json({ query }), 90000)

export async function getStatus(callId: string): Promise<StatusResponse> {
  return request<StatusResponse>(`${BACKEND_BASE_URL}/status?call_id=${encodeURIComponent(callId)}`, {}, 15000)
}

// Poll /status until a record for this call_id exists
export async function pollStatus(
  callId: string,
  options: { maxAttempts?: number; interval?: number; onProgress?: (attempt: number, max: number) => void } = {}
): Promise<StatusResponse> {
  const { maxAttempts = 5, interval = 2000, onProgress } = options
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    onProgress?.(attempt, maxAttempts)
    try {
      const status = await getStatus(callId)
      if (typeof status.emergency_details === 'object' || typeof status.medical_record_details === 'object') {
        return status
      }
    } catch {
      // 404 just means the record is not written yet
    }
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error('Timeout: data not available after maximum attempts')
}

export async function getRequests(): Promise<DashboardRequest[]> {
  const data = await request<{ requests: DashboardRequest[] }>(`${BACKEND_BASE_URL}/requests`, {}, 15000)
  return data.requests
}

export async function checkMultiAgentHealth(): Promise<boolean> {
  try {
    return (await fetch(`${MULTI_AGENT_BASE_URL}/health`)).ok
  } catch {
    return false
  }
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    return (await fetch(`${BACKEND_BASE_URL}/health`)).ok
  } catch {
    return false
  }
}

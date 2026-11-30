# JeevanDhaara AI

**A voice-first health triage assistant in your own language.**
Built for the Scaler x Wispr hackathon *India Runs on Voice* (Healthcare track).

A farmer in rural Bihar or a grandmother in Madurai opens the app, picks their language once, and simply **talks**: no mic button, no send button. JeevanDhaara listens, asks short follow-up questions out loud in Hindi, Tamil, Bengali, Kannada, Telugu, Marathi or English, and decides whether it is an emergency. In an emergency it sends help (an ambulance on a live map plus an alert call); otherwise it tells the patient which kind of doctor to see, in their own language. The doctor receives a structured English report, can start a video call with the patient, and sees Emergency SOS cases first.

It is a **PWA**: it opens at `http://localhost:3000` with one Docker command, looks right on a laptop and a phone, and installs on Android like a native app.

## Team

- **Pushpender Singh**
- **Ujjawal Saini**
- **Yashika Gupta**

## Run it (one command)

Requires Docker with Compose.

```bash
docker compose up --build
```

Open **http://localhost:3000**: the app is the home page. It starts and works **without any keys**. Features that need a key show a "key not set" message, and without keys the conversation still runs hands-free using your browser's built-in speech recognition (Chrome or Edge) and a scripted set of follow-up questions.

Port 3000 busy? `WEB_PORT=3100 docker compose up --build`.

### Add your keys (optional, enables the AI features)

```bash
cp .env.example .env     # then edit .env
```

| Variable | What for | Where to get it |
| --- | --- | --- |
| `WISPR_API_KEY` | Speech-to-text (Wispr Flow API) | https://platform.wisprflow.ai , API Keys, Create new key (Wispr approves API access per organization; ask on the hackathon Discord or at enterprise@wisprflow.ai) |
| `SARVAM_API_KEY` | Indian-language speech-to-text (Saaras) and natural voices (Bulbul) | https://www.sarvam.ai |
| `GEMINI_API_KEY` | Agent orchestration and reasoning: follow-up questions, triage, specialist routing, translation | https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | Gemini model (default `gemini-2.5-flash`) | |
| `NOKIA_NETWORK_AS_CODE_API_KEY` | Real device location / status from Nokia Network-as-Code (otherwise the ambulance is simulated) | https://networkascode.nokia.io |
| `TWILIO_*`, `EMERGENCY_CONTACT_NUMBER` | Real emergency call (otherwise simulated) | https://www.twilio.com |

Speech-to-text uses the first of Wispr Flow, Sarvam Saaras and Gemini that has a key. Wispr Flow is called as documented in its [REST API](https://api-docs.wisprflow.ai/rest_api_transcribe): `POST https://platform-api.wisprflow.ai/api/v1/dash/api` with a base64 16 kHz WAV and `language: ["hi"]`.

## How the hands-free conversation works

The patient taps a language once (this also grants the microphone). From then on:

1. The microphone stays open. An `AudioWorklet` plus an energy-based voice detector (adaptive noise floor, pre-roll, silence hangover) cuts out each spoken sentence as a 16 kHz WAV.
2. One request to `POST /api/voice/turn` does speech-to-text, asks Gemini for the next short follow-up question (it sees the whole conversation so far, never diagnoses, and forces the emergency path on red-flag words), and synthesizes the reply.
3. The reply is spoken (server voice when available, otherwise the browser's voice) and the app listens again. Speaking over the assistant interrupts it.
4. After at most five questions it hands the conversation to the triage agents and opens the report or the emergency map.

A text box is always available, and a **Call 112** button is always on screen.

## Features

- **Hands-free voice triage** in 7 languages (above).
- **Triage agents** (LangGraph): a conservative emergency classifier, an emergency agent (ambulance + alert call) and a specialist agent (specialty + structured record).
- **Live ambulance map** (OpenStreetMap, no map key) with ETA.
- **Doctor dashboard** with Emergency SOS first, expandable reports and a **Video call** button per patient.
- **Video call** (WebRTC through a PeerJS server in the stack): the doctor rings the patient's open report page, no ids to type.
- **Nokia Network-as-Code** integration for device location and status, active when its key is set.
- **PWA**: installable, works offline for the app shell, themed in teal and navy.

## Install on Android

Open the site in Chrome on the phone and tap **Install app** (or the browser menu, *Add to Home screen*). It must be served over HTTPS (or `localhost`) for the microphone to work. A native Expo build is also in `react_native/`.

## Architecture

```mermaid
graph TD
    P["Patient: PWA (laptop, Android, iOS) or Expo app"] -->|"voice turn: audio or text"| B["FastAPI backend"]
    B -->|"16 kHz WAV"| W["Wispr Flow API"]
    B -->|"Indian-language STT / TTS"| S["Sarvam"]
    B -->|"questions, translation"| G["Gemini"]
    P -->|"transcript + summary + GPS"| A["Triage service: Flask + LangGraph + Gemini"]
    A --> C{"Emergency?"}
    C -->|yes| E["Emergency agent: ambulance + alert call"]
    C -->|no| X["Specialist agent: specialty + record"]
    E --> B
    X --> B
    B --> DB[("MongoDB")]
    DB --> D["Doctor dashboard: SOS first"]
    D -->|"video call"| V["PeerJS server"]
    V --> P
```

`call_id` is the key that joins the app, both services and the database.

| Folder | What it is |
| --- | --- |
| `web/` | The PWA: Vite + React + TypeScript + Tailwind. Served by nginx on port 3000 in Docker. |
| `backend/` | FastAPI: `/voice/turn`, `/transcribe`, `/converse`, `/localize`, `/tts`, `/requests`, `/status`, `/device_location`, `/device_status`, record storage. |
| `multi_agents/` | Flask + LangGraph triage service: classifier, emergency agent, specialist agent. |
| `react_native/` | Native Expo app (Android and iOS) with the same flow, plus the original video call screen. |
| `docker-compose.yml` | web (nginx, port 3000), backend, triage, PeerJS and MongoDB. |

## Native app (Expo, optional)

The Expo app uses native modules, so use a development build, not Expo Go.

```bash
docker compose up --build -d
cd react_native && npm install
adb reverse tcp:3000 tcp:3000            # Android over USB debugging
EXPO_PUBLIC_BACKEND_URL=http://localhost:3000/api \
EXPO_PUBLIC_AGENTS_URL=http://localhost:3000/agents \
npx expo run:android                      # iOS (Mac): npx expo prebuild --clean && npx expo run:ios
```

## Develop

```bash
# backend
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # needs ffmpeg
.venv/bin/uvicorn main:app --port 8000
# triage
cd multi_agents && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
BACKEND_URL=http://localhost:8000 .venv/bin/python main.py                          # port 5000
# PWA (proxies /api, /agents and /peerjs to the services above)
cd web && npm install && npm run dev
```

## Deployment

Deployed at **https://jeevandhaara.soch.top** (Docker Compose behind an nginx reverse proxy with a Let's Encrypt certificate). For a small shared server there is a production override that caps memory and binds the web container to localhost only:

```bash
WEB_PORT=127.0.0.1:3110 docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Put a reverse proxy with HTTPS in front of `127.0.0.1:3110` and forward WebSocket upgrades on `/peerjs/` (browsers only allow the microphone and camera over HTTPS).

## Honest limits

- The ambulance and its position are **simulated** near the patient's location unless a Nokia key is set; the emergency call is simulated unless Twilio keys are set.
- Triage output is an **intake and routing aid, not a diagnosis**; a doctor stays in the loop.
- Video calls use public STUN servers and no TURN relay, so they can fail between strict networks.
- Without a server speech key the keyless mode needs Chrome or Edge and an internet connection (it uses the browser's speech service).
- Speech quality for each Indian language depends on the speech provider's language support.

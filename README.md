<p align="center">
  <img src="docs/banner.png" alt="JeevanDhaara AI: health in your own language" width="820">
</p>

# JeevanDhaara AI

**A voice-first health triage assistant in your own language, with no API keys.**
Built for the Scaler x Wispr hackathon *India Runs on Voice* (Healthcare track).

## Demo videos

- **[Watch the latest demo (recommended)](https://youtu.be/zA_wsY4771E)**: the pitch, then a live walkthrough of the current app: Hindi dictation, the red-flag emergency path with the ambulance map, and the doctor dashboard.
- [Earlier demo video](https://youtu.be/YF6As0TREPc): an earlier recording of the project. It is still available, but please watch the latest one above, which matches this repository.

> **Why there are two videos:** we made the second (newer) video in the last few minutes before the 11:59 pm submission deadline, but we could not submit it. The hackathon website itself went down for several minutes, and it only came back up after the submission form had closed. So the older video is the one that was uploaded in the website's submission form. **We kindly request you to watch the newer video**, which shows the final version of the app.

## Presentation

- [Pitch deck (PDF)](https://drive.google.com/file/d/1qOgH18_UgQl_1sDO85Hyhz76KAz7G0b3/view?usp=sharing): the problem, solution, system architecture, tools, wireframes, impact and scalability.

## The pitch

**Meet Raj.** He is a farmer in a small village in Bihar. One evening his father gets chest pain and starts sweating, but says it is just gas. The nearest specialist is 80 kilometres away, so they do what most families in Bharat do: they wait.

Raj is not unusual. About two out of three Indians live in rural areas, but only about 27% of our doctors work there, and specialists are scarcer still. The government's Health Dynamics of India report shows that rural community health centres need almost 22,000 specialists and only 4,413 are in place, an 80% shortfall.

So the question is not "Can Raj see a cardiologist?" It is **"Will he even know he needs one in time?"**

### What we built

JeevanDhaara AI is a health assistant that **runs on the clinic's own machine**: the language model, the triage rules and the patient records all live in the local Docker stack. There is no account and no API key, and patient records are stored only in the local database.

Raj clicks the text box and speaks in Hindi, with Wispr Flow turning his speech into text: *"Mere pitaji ke seene mein dard hai, pasina aa raha hai, aur baayen haath mein bhi dard hai."*

The local multilingual model understands Hindi and English, asks short follow-up questions, and flags red-flag symptoms right away. Chest pain with sweating or arm pain goes straight to the **emergency path**: an alert, a simulated ambulance on a live map, and the case at the top of the doctor's dashboard. Every reply is **read aloud** in the patient's language, so people who cannot read are included too.

For less urgent cases the app produces a structured report in seconds: symptoms, duration, a recommended specialty, and advice for the patient in their own language.

### The second problem we solve

When Raj's father finally reaches the specialist, he has to tell his whole story again. Every repeated question wastes minutes, and some details get lost. With JeevanDhaara, the whole conversation is transcribed and handed over as a report the doctor can read in seconds, and the doctor can start a video call straight from it.

### Impact

The general doctor stays in charge and the AI does the triage, so each scarce specialist only sees the patients who truly need them. We are not replacing doctors. We are stretching 4,413 specialists to cover a country of 1.4 billion.

*Raj's father reached the cardiologist that same night, with his entire history already on the doctor's screen. Not days later. Not too late. In healthcare, time is life, and we give that time back.*

> **Honest note:** the model, triage and records are local, but the spoken replies use [edge-tts](https://pypi.org/project/edge-tts/), which needs an internet connection (the reply text is sent to Microsoft's speech service). Offline, the app falls back to the browser's own voice. See [Honest limits](#honest-limits).

## What it does

A farmer in rural Bihar or a grandmother in Madurai opens the app, picks a language, and describes how they feel by **dictating** (with the Wispr Flow desktop app typing into the box) or typing, then presses **Send**. A local AI model asks short follow-up questions, and every reply is **spoken aloud** in their language. In an emergency the app sends help (an ambulance on a live map plus an alert call); otherwise it tells the patient which kind of doctor to see. The doctor receives a structured report, can start a video call with the patient, and sees Emergency SOS cases first.

It is a **PWA**: it opens at `http://localhost:3000` with one Docker command, looks right on a laptop and a phone, and installs like a native app.

## Team

- **Pushpender Singh**
- **Ujjawal Saini**
- **Yashika Gupta**

## Run it (one command, no keys)

Requires Docker with Compose and an internet connection for the first build.

```bash
docker compose up --build
```

Open **http://localhost:3000**: the app is the home page. Nothing else is needed: no `.env`, no API key, no account.

- The build downloads the language model (about 1 GB, public, from Hugging Face) into the `llm` image, so it runs offline afterwards.
- Spoken replies use [edge-tts](https://pypi.org/project/edge-tts/) (Microsoft's neural voices, no key), which needs internet access when the app speaks. If it is unreachable the app falls back to the browser's own voice, and the text is always on screen.

Port 3000 busy? `WEB_PORT=3100 docker compose up --build`.

## How a consultation works

1. Pick a language (Hindi, Tamil, Bengali, Kannada, Telugu, Marathi or English).
2. **Click the box and dictate** with the Wispr Flow app installed on your computer (it types into whatever box is focused), or type. Press **Send** (or Enter).
3. The backend asks the local model for the reply and speaks it with edge-tts. The conversation continues for at most five short follow-up questions: how long, how bad, where, fever or breathing trouble, other illnesses.
4. The conversation goes to the triage agents. **Emergency:** an ambulance is dispatched (simulated) with a live map, and the case appears first on the doctor dashboard. **Otherwise:** a record with the recommended specialty is stored and the patient gets advice in their own language.

A **Call 112** button is always on screen, and red-flag words (cannot breathe, unconscious, heavy bleeding, chest pain with sweating, stroke signs) force the emergency path at any point.

## The language model, and what it is trusted with

`docker-compose.yml` runs [llama.cpp](https://github.com/ggml-org/llama.cpp)'s server with **Gemma 3 1B Instruct, Q4_K_M (806 MB)**. We compared three small models on the same tasks (acknowledging a patient in Hindi, Tamil, Bengali and English; translating; filling a JSON record):

| Model | Size | Result |
| --- | --- | --- |
| Gemma 3 270M (Q8_0) | 292 MB | Fast, but inconsistent: fine English, garbled Kannada, echoed symptoms in Telugu |
| Qwen2.5 0.5B / Qwen3 0.6B | 398 / 484 MB | Nonsense in Indian languages, hallucinated translations |
| Qwen2.5 1.5B (Q4_K_M) | 986 MB | Good English, mixed Hindi, copied examples in the other languages |
| Qwen3 1.7B (Q4_K_M) | 1,282 MB | Echoed the patient, invented a symptom, refused once |
| BLOOMZ 1B7 (Q4_K_M) | 1,495 MB | Only copied the examples |
| **Gemma 3 1B (Q4_K_M)** | **806 MB** | **Cleanest English and Hindi, smallest and faster than the 1.5B models; Telugu and Kannada drift into other scripts, which the app never relies on** |

A model this small cannot be trusted with medical text, so it only does the part it is good at, and code does the rest:

- **Code decides what to ask next**: fixed, reviewed questions in each language, with red-flag detection on every message.
- **The model writes a short acknowledgement** in front of each question. Its system prompt casts it as a caring virtual doctor doing a normal medical interview and tells it never to refuse, so it does not stall on health topics; any reply that refuses, hedges, gives advice or sounds cheerful about symptoms is thrown away. It is validated (length, script, no echoing the patient, no advice), Hindi must also use an approved vocabulary, and other languages use fixed text. If a model sentence fails the checks, the question is sent alone.
- **Triage is rule-based**: the emergency classifier, the specialty and the symptoms list come from multilingual keyword rules with negation handling ("no fever" is never recorded as a fever). The doctor's record therefore cannot contain a symptom the patient did not report. The patient's advice is fixed, reviewed text per language.

Want better replies in Indian languages? Set `LLM_PROVIDER=gemini` and a `GEMINI_API_KEY` (see `.env.example`); everything else keeps working the same.

## Optional keys

None are needed. `cp .env.example .env` only if you want an extra:

| Variable | What for |
| --- | --- |
| `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` | Use Gemini instead of the local model |
| `WISPR_API_KEY` | Server-side speech-to-text for the native Expo app, using the [Wispr Flow API](https://api-docs.wisprflow.ai/rest_api_transcribe) (access is approval-gated) |
| `NOKIA_NETWORK_AS_CODE_API_KEY` | Real device location / status from Nokia Network-as-Code (otherwise the ambulance is simulated) |
| `TWILIO_*`, `EMERGENCY_CONTACT_NUMBER` | Real emergency call (otherwise simulated) |

## Features

- **Dictate-or-type chat in 7 languages** with spoken replies (edge-tts) and a local LLM.
- **Triage agents** (LangGraph): a conservative emergency classifier, an emergency agent (ambulance + alert call) and a specialist agent (specialty + structured record).
- **Live ambulance map** (OpenStreetMap, no map key) with ETA.
- **Doctor dashboard** with Emergency SOS first, expandable reports and a **Video call** button per patient.
- **Video call** (WebRTC through a PeerJS server in the stack): the doctor rings the patient's open report page, no ids to type.
- **Nokia Network-as-Code** integration for device location and status, active when its key is set.
- **PWA**: installable, works offline for the app shell, themed in teal and navy.

## Install as an app

In Chrome or Edge on a laptop, use the install icon in the address bar. On an Android phone connected over USB debugging, run `adb reverse tcp:3000 tcp:3000`, open `http://localhost:3000` in Chrome and tap **Install app** (`localhost` counts as a secure context, so install and the camera work). A native Expo build is also in `react_native/`.

## Architecture

```mermaid
graph TD
    P["Patient: PWA (laptop, Android) or Expo app"] -->|"typed / dictated message"| B["FastAPI backend"]
    B -->|"prompt"| L["llama.cpp: Gemma 3 1B"]
    B -->|"text"| T["edge-tts: spoken reply"]
    P -->|"conversation + GPS"| A["Triage service: Flask + LangGraph (rules)"]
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
| `backend/` | FastAPI: `/chat/turn`, `/tts`, `/converse`, `/localize`, `/requests`, `/status`, `/device_location`, `/device_status`, record storage. |
| `multi_agents/` | Flask + LangGraph triage service: classifier, emergency agent, specialist agent. |
| `llm/` | Dockerfile for the local model (llama.cpp server + Gemma 3 1B, downloaded at build time). |
| `react_native/` | Native Expo app (Android and iOS) with the same flow, plus the original video call screen. |
| `docker-compose.yml` | web (nginx, port 3000), backend, triage, llm, PeerJS and MongoDB. |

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
docker compose up -d llm mongo peerjs                                               # the model and database
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt    # needs ffmpeg
LLAMA_URL=http://localhost:8080 .venv/bin/uvicorn main:app --port 8000              # expose llm's port 8080 to use this
cd multi_agents && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
BACKEND_URL=http://localhost:8000 .venv/bin/python main.py                          # port 5000
cd web && npm install && npm run dev                                                # proxies /api, /agents and /peerjs
```

## Honest limits

- The local model is small: replies in Tamil, Bengali, Kannada, Telugu and Marathi use fixed questions and acknowledgements rather than free generation, and Hindi acknowledgements are restricted to an approved vocabulary.
- Triage output is an **intake and routing aid, not a diagnosis**; a doctor stays in the loop.
- The ambulance and its position are **simulated** unless a Nokia key is set; the emergency call is simulated unless Twilio keys are set.
- Speaking needs internet access for edge-tts (no key), and video calls use public STUN servers with no TURN relay, so they can fail between strict networks.
- Dictation uses the Wispr Flow desktop app on the user's computer; the app itself does not call the Wispr API unless you add a key for the native app.

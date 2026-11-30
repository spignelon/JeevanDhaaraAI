# JeevanDhaara AI

**A voice-first health triage assistant in your own language.**
Built for the Scaler x Wispr hackathon *India Runs on Voice* (Healthcare track).

A farmer in rural Bihar or a grandmother in Madurai can tap one big microphone button and describe how they feel in Hindi, Tamil, Bengali, Kannada, Telugu, Marathi or English. The app asks short follow-up questions out loud, decides whether it is an emergency, and either sends help (an ambulance on a live map plus an alert call) or tells the patient which kind of doctor to see, in their own language. The doctor receives a structured English report before the visit.

## Team

- **Pushpender Singh**
- **Ujjawal Saini**
- **Yashika Gupta**

## What it does

1. **Pick a language.** Native-script buttons, no typing needed.
2. **Talk.** The phone records the patient; the backend converts the audio to 16 kHz WAV and transcribes it with **Wispr Flow** speech-to-text.
3. **Follow-up questions.** **Gemini** drives the conversation and asks at most five short questions, one at a time (how long, how bad, where, fever or breathing trouble, other illnesses), and the phone speaks each one in the patient's language. It never diagnoses.
4. **Triage.** A LangGraph multi-agent pipeline, with **Gemini** doing the reasoning, classifies the case. It is deliberately conservative, and red-flag phrases (cannot breathe, unconscious, heavy bleeding, crushing chest pain, stroke signs) always force the emergency path.
   - **Emergency:** an ambulance is dispatched (simulated), a map shows it approaching, an emergency call is placed (Twilio, or simulated without keys), and the case appears first on the doctor dashboard as an **Emergency SOS**.
   - **Non-emergency:** a specialist agent picks the right specialty and stores a structured record; the patient hears plain-language advice in their own language, and the doctor sees the English report.
5. **Safety nets.** If the microphone fails or nothing is heard twice, the app switches to typing; a **Call 112** button is always on screen.

## Run it (one command)

Requires Docker with Compose.

```bash
docker compose up --build
```

Then open **http://localhost:3000**. The app starts and shows its main screen **without any keys**. Features that need a key show a "key not set" message.

Port 3000 busy? `WEB_PORT=3100 docker compose up --build`.

### Add your keys (optional, enables the AI features)

```bash
cp .env.example .env     # then edit .env
```

| Variable | What for | Where to get it |
| --- | --- | --- |
| `WISPR_API_KEY` | Speech-to-text (Wispr Flow API) | https://platform.wisprflow.ai , then API Keys, then Create new key. Wispr says API access is approved per organization; ask on the hackathon Discord or email enterprise@wisprflow.ai if the page is not available to you. |
| `GEMINI_API_KEY` | Agent orchestration and reasoning: follow-up questions, triage, specialist routing, translation | https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | Gemini model (default `gemini-2.5-flash`) | |
| `TWILIO_*`, `EMERGENCY_CONTACT_NUMBER` | Real emergency call (otherwise simulated) | https://www.twilio.com |

Wispr Flow is called as documented in its [REST API](https://api-docs.wisprflow.ai/rest_api_transcribe): `POST https://platform-api.wisprflow.ai/api/v1/dash/api` with a base64 16 kHz WAV and `language: ["hi"]`.

## Deployment

The stack is deployed at **https://jeevandhaara.soch.top** (Docker Compose behind an nginx reverse proxy with a Let's Encrypt certificate). For a small shared server there is a production override that caps memory and binds the web container to localhost only:

```bash
WEB_PORT=127.0.0.1:3110 docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Put your own reverse proxy in front of `127.0.0.1:3110` (browsers only allow microphone access over HTTPS). The Android release APK in GitHub Releases is built to talk to the deployed server.

## Architecture

```mermaid
graph TD
    P["Patient: Expo app (Android, iOS, web)"] -->|"recording (m4a / webm)"| B["FastAPI backend"]
    B -->|"16 kHz WAV via ffmpeg"| W["Wispr Flow API"]
    B -->|"questions, translation"| G["Gemini"]
    P -->|"transcript + English summary + GPS"| A["Triage service: Flask + LangGraph"]
    A --> C{"Emergency?"}
    C -->|yes| E["Emergency agent: ambulance + alert call"]
    C -->|no| S["Specialist agent: specialty + record"]
    E --> B
    S --> B
    B --> DB[("MongoDB or in-memory")]
    DB --> D["Doctor dashboard: Emergency SOS first"]
```

`call_id` is the key that joins the app, both services and both database collections.

| Folder | What it is |
| --- | --- |
| `react_native/` | Expo SDK 54 + expo-router app. Screens: language picker and voice consultation (`firstscreen`), report, emergency, doctor dashboard. Also builds to web (served by nginx in Docker). |
| `backend/` | FastAPI: `/transcribe`, `/converse`, `/localize`, `/requests`, `/status`, record storage. Records are stored in MongoDB. |
| `multi_agents/` | Flask + LangGraph triage service: classifier, emergency agent, specialist agent. |
| `docker-compose.yml` | web (nginx, port 3000) + backend + triage + MongoDB. |

## Run the app on a phone

The app uses native modules (microphone, speech, location), so use a development build, not Expo Go.

### Android (USB debugging)

```bash
docker compose up --build -d            # backend stack (web is on :3000)
cd react_native && npm install
adb devices                              # phone must be listed (enable USB debugging)
adb reverse tcp:3000 tcp:3000            # phone's localhost:3000 -> laptop
EXPO_PUBLIC_BACKEND_URL=http://localhost:3000/api \
EXPO_PUBLIC_AGENTS_URL=http://localhost:3000/agents \
npx expo run:android
```

Needs JDK 17 and the Android SDK (`ANDROID_HOME`). On Wi-Fi instead of USB, use your laptop's LAN IP in the two `EXPO_PUBLIC_*` variables.

### iOS (needs a Mac with Xcode)

```bash
cd react_native
npm install
EXPO_PUBLIC_BACKEND_URL=http://<mac-lan-ip>:3000/api \
EXPO_PUBLIC_AGENTS_URL=http://<mac-lan-ip>:3000/agents \
npx expo prebuild --clean && npx expo run:ios
```

On the iOS simulator `localhost` works too. Voices: the phone's text-to-speech needs an installed voice for the language (Settings, Accessibility, Spoken Content on iOS; Google text-to-speech data on Android). Without a voice, the text is still shown on screen.

### Build an APK

```bash
cd react_native
eas build --platform android --profile preview
```

## Run the services without Docker

```bash
# backend
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # needs ffmpeg
.venv/bin/uvicorn main:app --port 8000
# triage
cd multi_agents && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
BACKEND_URL=http://localhost:8000 .venv/bin/python main.py    # port 5000
# app (web)
cd react_native && npm install && npx expo start --web
```

## Honest limits

- The ambulance and its position are **simulated** near the patient's GPS location. No real dispatch happens, and the emergency call is simulated unless Twilio keys are set.
- Triage output is an **intake and routing aid, not a diagnosis**; a doctor stays in the loop.
- Speech recognition quality for each Indian language depends on Wispr Flow's language support; the language codes sent are `hi`, `ta`, `bn`, `kn`, `te`, `mr`, `en`.

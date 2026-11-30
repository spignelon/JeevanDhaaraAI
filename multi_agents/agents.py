"""JeevanDhaara AI triage graph (LangGraph).

classify_and_route -> emergency_agent  (ambulance + emergency call + record)
                   -> specialist_agent (specialty + structured record)

Works without keys: with no Gemini key a keyword red-flag classifier and a template specialist record are used,
so the pipeline (and the records the doctor dashboard reads) never depends on a secret.
`call_id` is the join key shared with the app, the backend and the database.
"""
import json
import os
import re
from datetime import datetime
from typing import Dict, List, Literal, Optional, TypedDict

import requests
from dotenv import load_dotenv
from langgraph.graph import END, StateGraph
from twilio.rest import Client

import gemini

load_dotenv()

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000").rstrip("/")

# Twilio is optional: without it the emergency call is simulated.
_twilio_sid = os.getenv("TWILIO_ACCOUNT_SID")
_twilio_token = os.getenv("TWILIO_AUTH_TOKEN")
_twilio_from = os.getenv("TWILIO_PHONE_NUMBER")
_emergency_contact = os.getenv("EMERGENCY_CONTACT_NUMBER")
if all([_twilio_sid, _twilio_token, _twilio_from, _emergency_contact]):
    twilio_client: Optional[Client] = Client(_twilio_sid, _twilio_token)
else:
    twilio_client = None
    print("Twilio not configured: the emergency call will be simulated.")

DEFAULT_LAT, DEFAULT_LNG = 28.5494, 77.2588  # New Delhi, used only when the phone sends no GPS


class AgentState(TypedDict, total=False):
    query: str
    classification: Literal["emergency", "non_emergency", "unknown"]
    specialist: str
    call_sid: str
    ambulance_location: str
    error: str


# ---------------------------------------------------------------- helpers

def parse_query(query: str) -> Dict[str, object]:
    """The app builds the query as a header line followed by the transcript. Read the fields back out."""
    def grab(pattern: str, default: str = "") -> str:
        m = re.search(pattern, query, re.IGNORECASE)
        return m.group(1).strip() if m else default

    call_id = grab(r"Call ID:\s*([A-Za-z0-9_\-]+)") or f"CALL_{int(datetime.now().timestamp())}"
    name = grab(r"Patient name:\s*([^.\n]+)", "Patient") or "Patient"
    lang = grab(r"Language:\s*([a-z]{2})", "en")
    duration = grab(r"lasting\s+([^.\n]+)", "N/A")
    gps = re.search(r"GPS:\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)", query)
    lat, lng = (float(gps.group(1)), float(gps.group(2))) if gps else (DEFAULT_LAT, DEFAULT_LNG)
    summary = grab(r"English summary:\s*(.+?)(?:\n\s*\n|\nFull conversation|$)", "")
    patient_lines = re.findall(r"^Patient:\s*(.+)$", query, re.MULTILINE)
    return {
        "call_id": call_id, "name": name, "lang": lang, "duration": duration, "lat": lat, "lng": lng,
        "summary": summary, "patient_text": " ".join(patient_lines),
        "has_gps": bool(gps),
        "red_flag": bool(re.search(r"Red flag:\s*yes", query, re.IGNORECASE)),
    }


def _json_from(text: str) -> dict:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.MULTILINE).strip()
    return json.loads(text)


_FORCE_EMERGENCY = re.compile(
    r"can'?t breathe|cannot breathe|unable to breathe|not breathing|unconscious|not responding|passed out|"
    r"heavy bleeding|bleeding (a lot|won'?t stop|heavily)|chest pain.*(sweat|arm|jaw|breath)|"
    r"(sweat|arm|jaw|breath).*chest pain|crushing chest|face (is )?droop|slurred speech|seizure|overdose|poison|"
    r"heart attack|stroke|saans nahi|behosh|सांस नहीं|साँस नहीं|बेहोश|बहुत खून|दिल का दौरा",
    re.IGNORECASE | re.DOTALL,
)

_SPECIALTIES = [
    (r"chest|heart|palpitation|blood pressure|सीने|दिल", "Cardiology"),
    (r"cough|asthma|wheez|lung|खांसी", "Pulmonology"),
    (r"skin|rash|itch|acne|allergy", "Dermatology"),
    (r"stomach|abdomen|vomit|diarrh|nausea|acidity|पेट|उल्टी", "Gastroenterology"),
    (r"head ?ache|migraine|dizz|numb|seizure|faint|सिर", "Neurology"),
    (r"bone|joint|back pain|knee|fracture|muscle|जोड़|कमर", "Orthopedics"),
    (r"eye|vision|ear |throat|nose|sinus|tooth|dental", "ENT / Ophthalmology / Dental"),
    (r"pregnan|period|menstru|gynae", "Gynecology"),
    (r"child|baby|infant|kid", "Pediatrics"),
    (r"sugar|diabet|thyroid", "Endocrinology"),
]


def _guess_specialty(text: str) -> str:
    for pattern, spec in _SPECIALTIES:
        if re.search(pattern, text, re.IGNORECASE):
            return spec
    return "General Physician"


def _post(path: str, payload: dict) -> None:
    try:
        r = requests.post(f"{BACKEND_URL}{path}", json=payload, timeout=10)
        if r.status_code not in (200, 201):
            print(f"Backend {path} returned {r.status_code}: {r.text[:200]}")
    except requests.exceptions.RequestException as exc:
        print(f"Error posting to backend {path}: {exc}")


# ---------------------------------------------------------------- agents

def classify_and_route(state: AgentState) -> AgentState:
    """Conservative triage: only IMMEDIATE danger to life is an emergency. Red-flag words always are."""
    print("--- Classifying and Routing Query ---")
    query = state["query"]
    info = parse_query(query)
    evidence = f"{info['summary']} {info['patient_text']}"

    if info["red_flag"] or _FORCE_EMERGENCY.search(evidence):
        print("-> EMERGENCY (red-flag reported or phrase matched)")
        return {**state, "classification": "emergency"}

    if not gemini.is_configured():
        print("-> NON-EMERGENCY (no Gemini key, rules only)")
        return {**state, "classification": "non_emergency"}

    prompt = f"""You are a medical triage AI. Decide if the patient needs IMMEDIATE emergency care (call 112 / ambulance) or can see a doctor later.
Be VERY conservative: answer YES only if there is immediate risk to life or limb RIGHT NOW.

TRUE EMERGENCIES: active heart attack (crushing chest pain, radiating to arm/jaw, sweating), stroke signs (one-sided weakness, face drooping, slurred speech), cannot breathe or choking or turning blue, uncontrollable bleeding, unconscious or unresponsive, large burns, poisoning or overdose, seizure over 5 minutes, severe head injury with loss of consciousness, anaphylaxis.
NOT EMERGENCIES: headache, fever alone, cold, cough, sore throat, rash, joint or back pain, nausea, vomiting, diarrhoea, ear pain, toothache, minor cuts, sprains, UTI symptoms, mild abdominal pain.

The conversation may be in any Indian language. English summary: {info['summary'] or 'n/a'}
Full text: "{query}"

Answer with ONLY one word: YES or NO."""
    try:
        answer = gemini.generate([{"text": prompt}], temperature=0.0).strip().upper()
        print(f"Triage decision: {answer}")
        return {**state, "classification": "emergency" if answer.startswith("YES") else "non_emergency"}
    except Exception as exc:  # noqa: BLE001
        print(f"Classification error: {exc}")
        # Default to non-emergency on error to avoid false ambulance calls (red flags were already checked above).
        return {**state, "error": str(exc), "classification": "non_emergency"}


def emergency_agent(state: AgentState) -> AgentState:
    """Fetch an ambulance position, place the emergency call (or simulate it) and store the emergency record."""
    print("--- Activating Emergency Agent ---")
    info = parse_query(state["query"])
    call_id = str(info["call_id"])
    lat, lng = float(info["lat"]), float(info["lng"])

    ambulance_location = None
    try:
        r = requests.get(f"{BACKEND_URL}/device_location", params={"lat": lat, "lng": lng}, timeout=10)
        if r.status_code == 200:
            ambulance_location = r.json()
    except requests.exceptions.RequestException as exc:
        print(f"Error fetching ambulance location: {exc}")

    if twilio_client:
        try:
            call = twilio_client.calls.create(
                twiml="<Response><Say>This is an emergency alert from JeevanDhaara AI. A patient needs immediate help.</Say></Response>",
                to=_emergency_contact, from_=_twilio_from,
            )
            call_sid = call.sid
        except Exception as exc:  # noqa: BLE001
            print(f"Error making Twilio call: {exc}")
            call_sid = f"SIMULATED_{call_id}"
    else:
        call_sid = f"SIMULATED_{call_id}"

    complaint = str(info["summary"] or info["patient_text"])[:300] or "Emergency detected"
    amb = ambulance_location or {"latitude": lat + 0.02, "longitude": lng + 0.02}
    _post("/emergency_detected", {
        "call_id": call_id,
        "status": "dispatched",
        "driver": {"name": "Ambulance Driver", "status": "en route",
                   "latitude": amb["latitude"], "longitude": amb["longitude"]},
        "patient": {"location": "Shared from phone GPS" if info["has_gps"] else "Location not shared (default used)",
                    "latitude": lat, "longitude": lng},
        "patient_name": str(info["name"]),
        "chief_complaint": complaint,
        "language": str(info["lang"]),
    })
    return {**state, "call_sid": call_sid,
            "ambulance_location": json.dumps(ambulance_location) if ambulance_location else "Location unavailable"}


def specialist_agent(state: AgentState) -> AgentState:
    """Non-emergency: pick a specialty, write a structured record, store it."""
    print("--- Activating Specialist Agent ---")
    query = state["query"]
    info = parse_query(query)
    call_id = str(info["call_id"])
    evidence = f"{info['summary']} {info['patient_text']}"

    record = {
        "chief_complaint": (str(info["summary"]) or str(info["patient_text"]))[:120] or "Not provided",
        "reported_symptoms": [],
        "ai_analysis": ("AI analysis was not available (Gemini key not set or the service was busy), "
                        "so this record only holds what the patient said. Please review the transcript. "
                        "This is not a diagnosis."),
        "recommended_specialty": _guess_specialty(evidence),
    }

    if gemini.is_configured():
        prompt = f"""You are an AI Medical Specialist Agent. Read this patient intake and recommend the most suitable medical specialty.
Never diagnose and never suggest drugs or doses. The text may be in any Indian language; write ALL output in English.

Intake: "{query}"

Return ONLY JSON:
{{
  "chief_complaint": "main symptom in a few words",
  "reported_symptoms": ["symptom1", "symptom2"],
  "ai_analysis": "2-3 plain sentences: what the patient reported (duration, severity, location, conditions) and why this specialty, plus what to do while waiting",
  "recommended_specialty": "e.g. General Physician, Cardiology, Gastroenterology"
}}"""
        try:
            record.update({k: v for k, v in _json_from(gemini.generate([{"text": prompt}], json_out=True)).items() if v})
        except Exception as exc:  # noqa: BLE001
            print(f"Specialist agent Gemini error, using rules: {exc}")

    formatted = {
        "call_id": call_id,
        "patient_information": {"name": str(info["name"]), "date": datetime.now().strftime("%Y-%m-%d"),
                                "duration": str(info["duration"])},
        "chief_complaint": str(record["chief_complaint"]),
        "reported_symptoms": [str(s) for s in record["reported_symptoms"]],
        "ai_analysis": str(record["ai_analysis"]),
        "recommended_specialty": str(record["recommended_specialty"]),
        "language": str(info["lang"]),
        "transcript": query[-4000:],
    }
    _post("/medical_record", formatted)
    return {**state, "specialist": json.dumps(formatted)}


def route_query(state: AgentState) -> Literal["emergency_route", "specialist_route", "end_route"]:
    classification = state.get("classification")
    if classification == "emergency":
        return "emergency_route"
    if classification == "non_emergency":
        return "specialist_route"
    return "end_route"


# ---------------------------------------------------------------- graph
workflow = StateGraph(AgentState)
workflow.add_node("classify_and_route", classify_and_route)
workflow.add_node("emergency_agent", emergency_agent)
workflow.add_node("specialist_agent", specialist_agent)
workflow.set_entry_point("classify_and_route")
workflow.add_conditional_edges(
    "classify_and_route", route_query,
    {"emergency_route": "emergency_agent", "specialist_route": "specialist_agent", "end_route": END},
)
workflow.add_edge("emergency_agent", END)
workflow.add_edge("specialist_agent", END)
app = workflow.compile()


if __name__ == "__main__":
    print("JeevanDhaara triage ready. Type 'exit' to quit.")
    while True:
        text = input("\nDescribe the patient's problem: ")
        if text.lower() == "exit":
            break
        if not text.strip():
            continue
        final = None
        for output in app.stream({"query": text}):
            for value in output.values():
                final = value
        print(json.dumps(final, indent=2, ensure_ascii=False) if final else "No result")

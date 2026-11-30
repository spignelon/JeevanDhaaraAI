"""JeevanDhaara AI backend (FastAPI).

Routes
  POST /chat/turn         typed or dictated message -> reply (local LLM) -> spoken reply (edge-tts)
  POST /tts               speak text with edge-tts
  GET  /config            which optional services (Gemini, Wispr Flow, database) are configured
  POST /transcribe        audio -> text (Wispr Flow, Gemini fallback)
  POST /converse          next follow-up question in the patient's language
  POST /localize          translate advice into the patient's language
  GET  /device_location   simulated ambulance position near the patient
  POST /emergency_detected, POST /medical_record   written by the triage service
  GET  /status            records for one call_id (the join key across the whole system)
  GET  /requests          everything, emergencies first (doctor dashboard)

Everything works without secrets: missing keys give a clear "key_not_set" answer instead of a crash.
"""
import math
import os
import random
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

load_dotenv()

import gemini  # noqa: E402  (after load_dotenv so keys are visible)
import llm  # noqa: E402
import llama  # noqa: E402
import speech  # noqa: E402
import tts  # noqa: E402
import chat  # noqa: E402
from store import Store  # noqa: E402

app = FastAPI(title="JeevanDhaara AI API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
store = Store()
app.include_router(chat.router)

# Nokia Network-as-Code (device location / status / QoD). Optional: used only when its key is set.
_nokia = None
if os.getenv("NOKIA_NETWORK_AS_CODE_API_KEY"):
    try:
        from NokiaIntegration import NokiaIntegration

        _nokia = NokiaIntegration()
    except Exception as exc:  # noqa: BLE001 - never block startup on an optional integration
        print(f"[nokia] integration unavailable: {exc}")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ----------------------------------------
# MODELS (keep in sync with multi_agents/agents.py and react_native/app/services/api.ts)
# ----------------------------------------

class Driver(BaseModel):
    name: str
    status: str
    latitude: float
    longitude: float


class PatientLocation(BaseModel):
    location: str
    latitude: float
    longitude: float


class Emergency(BaseModel):
    call_id: str
    status: str
    driver: Driver
    patient: PatientLocation
    patient_name: str = "Emergency Patient"
    chief_complaint: str = ""
    language: str = "en"
    created_at: Optional[str] = None


class PatientInfo(BaseModel):
    name: str
    date: str
    duration: str


class MedicalRecord(BaseModel):
    call_id: str
    patient_information: PatientInfo
    chief_complaint: str
    reported_symptoms: List[str]
    ai_analysis: str
    recommended_specialty: str
    language: str = "en"
    transcript: str = ""
    created_at: Optional[str] = None


class Turn(BaseModel):
    role: str  # "assistant" or "patient"
    text: str


class ConverseRequest(BaseModel):
    lang: str = "en"
    history: List[Turn] = Field(default_factory=list)
    name: str = ""


class LocalizeRequest(BaseModel):
    lang: str = "en"
    text: str = ""
    specialty: Optional[str] = None


# ----------------------------------------
# CONFIG / HEALTH
# ----------------------------------------

@app.get("/")
def home():
    return {"message": "JeevanDhaara AI API", "docs": "/docs", "config": "/config"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/config")
def config():
    stt = [n for n, ok in (("wispr", speech.wispr_key() is not None), ("gemini", gemini.is_configured())) if ok]
    return {
        "llm": {"provider": llm.PROVIDER, "ready": llama.ready() if llm.PROVIDER == "llamacpp" else gemini.is_configured()},
        "tts": "edge" if tts.edge_available() else "browser",
        "gemini": gemini.is_configured(),
        "wispr": speech.wispr_key() is not None,
        "stt": stt,
        "speech_to_text": bool(stt),
        "nokia": _nokia is not None,
        "storage": store.mode,
    }


# ----------------------------------------
# VOICE PIPELINE
# ----------------------------------------

@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...), lang: str = Form("en")):
    raw = await file.read()
    if len(raw) < 200:
        return {"text": "", "language": lang, "provider": "none", "note": "audio too short"}
    suffix = os.path.splitext(file.filename or "")[1] or ".m4a"
    try:
        return speech.transcribe(raw, lang, suffix)
    except LookupError:
        return JSONResponse(
            status_code=503,
            content={"error": "key_not_set", "message": "Speech-to-text key not set (WISPR_API_KEY or GEMINI_API_KEY)."},
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Speech-to-text failed: {exc}")


@app.post("/converse")
def converse(req: ConverseRequest):
    return llm.converse(req.lang, [t.model_dump() for t in req.history], req.name)


@app.post("/localize")
def localize(req: LocalizeRequest):
    return llm.localize(req.lang, req.text, req.specialty)


# ----------------------------------------
# AMBULANCE (simulated, no telecom API needed)
# ----------------------------------------

@app.get("/device_location")
def device_location(lat: float = Query(28.5494), lng: float = Query(77.2588)):
    """Ambulance position. With a Nokia Network-as-Code key this is the Nokia device location (as in the original
    project); otherwise a simulated ambulance 2-4 km from the patient."""
    if _nokia is not None:
        try:
            location = _nokia.get_device_location()
            return {"latitude": location.latitude, "longitude": location.longitude, "source": "nokia"}
        except Exception as exc:  # noqa: BLE001
            print(f"[nokia] location failed, simulating: {exc}")
    distance_km = random.uniform(2.0, 4.0)
    bearing = random.uniform(0, 2 * math.pi)
    dlat = (distance_km / 111.0) * math.cos(bearing)
    dlng = (distance_km / (111.0 * max(math.cos(math.radians(lat)), 0.1))) * math.sin(bearing)
    return {"latitude": round(lat + dlat, 6), "longitude": round(lng + dlng, 6), "source": "simulated"}


@app.get("/device_status")
def device_status():
    """Connectivity status of the patient's device (Nokia Network-as-Code), or 'unknown' without a key."""
    if _nokia is None:
        return {"status": "unknown", "source": "simulated"}
    try:
        return {"status": str(_nokia.get_device_status()), "source": "nokia"}
    except Exception as exc:  # noqa: BLE001
        return {"status": "unknown", "source": "nokia", "error": str(exc)[:120]}


# ----------------------------------------
# RECORDS
# ----------------------------------------

@app.post("/emergency_detected")
def create_emergency_record(payload: Emergency):
    doc = payload.model_dump(mode="json")
    doc["created_at"] = doc.get("created_at") or now_iso()
    store.insert("emergency", doc)
    return {"message": "Emergency record stored successfully", "call_id": payload.call_id}


@app.post("/medical_record")
def create_medical_record(payload: MedicalRecord):
    doc = payload.model_dump(mode="json")
    doc["created_at"] = doc.get("created_at") or now_iso()
    store.insert("medical_record", doc)
    return {"message": "Medical record stored successfully", "call_id": payload.call_id}


@app.get("/status")
def get_status(call_id: str = Query(..., description="Unique call ID")):
    emergency = store.find_one("emergency", {"call_id": call_id})
    medical = store.find_one("medical_record", {"call_id": call_id})
    if not emergency and not medical:
        raise HTTPException(status_code=404, detail="No records found for this call_id")
    return {
        "call_id": call_id,
        "emergency_details": emergency or "No emergency data",
        "medical_record_details": medical or "No medical record data",
    }


@app.get("/requests")
def list_requests(limit: int = 100):
    """Doctor dashboard queue: Emergency SOS first, then newest consultations."""
    items: List[Dict[str, Any]] = []
    for e in store.list("emergency", limit):
        items.append({
            "call_id": e["call_id"], "kind": "emergency", "priority": "high",
            "name": e.get("patient_name", "Emergency Patient"),
            "complaint": e.get("chief_complaint") or "Emergency detected",
            "specialty": "Emergency", "symptoms": [], "summary": "",
            "status": e.get("status", ""), "language": e.get("language", "en"),
            "created_at": e.get("created_at", ""),
            "location": e.get("patient", {}).get("location", ""),
        })
    for m in store.list("medical_record", limit):
        items.append({
            "call_id": m["call_id"], "kind": "consultation", "priority": "normal",
            "name": m.get("patient_information", {}).get("name", "Patient"),
            "complaint": m.get("chief_complaint", ""),
            "specialty": m.get("recommended_specialty", ""),
            "symptoms": m.get("reported_symptoms", []), "summary": m.get("ai_analysis", ""),
            "status": "waiting", "language": m.get("language", "en"),
            "created_at": m.get("created_at", ""), "location": "",
        })
    items.sort(key=lambda i: i["created_at"], reverse=True)
    items.sort(key=lambda i: 0 if i["kind"] == "emergency" else 1)
    return {"count": len(items), "requests": items[:limit]}


@app.get("/debug")
def debug():
    return {"storage": store.mode, "storage_error": store.error, **config()}

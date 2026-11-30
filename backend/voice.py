"""One-request voice turn for the hands-free web app.

POST /voice/turn  (audio WAV or typed text) -> speech-to-text -> next follow-up question -> text-to-speech.
Doing all three in one round trip keeps the conversation fast.
"""
import json
import time
from typing import Optional

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

import llm
import speech
import tts

router = APIRouter()

MIN_AUDIO = 3_000  # bytes: anything smaller is a click, not speech
MAX_AUDIO = 4_000_000


def _history(raw: str):
    try:
        data = json.loads(raw or "[]")
        return [{"role": str(t.get("role", "")), "text": str(t.get("text", ""))} for t in data if isinstance(t, dict)]
    except (ValueError, TypeError):
        return []


@router.post("/voice/turn")
async def voice_turn(
    audio: Optional[UploadFile] = File(None),
    text: str = Form(""),
    lang: str = Form("en"),
    history: str = Form("[]"),
    name: str = Form(""),
):
    t0 = time.perf_counter()
    stt_ms = 0
    provider = None
    transcript = text.strip()

    if not transcript:
        if audio is None:
            return {"empty": True, "transcript": ""}
        raw = await audio.read()
        if len(raw) > MAX_AUDIO:
            return JSONResponse(status_code=413, content={"error": "too_large", "message": "Recording too long."})
        if len(raw) < MIN_AUDIO:
            return {"empty": True, "transcript": ""}
        try:
            out = await run_in_threadpool(speech.transcribe, raw, lang, ".wav")
        except LookupError:
            return JSONResponse(status_code=503, content={
                "error": "key_not_set", "message": "Speech-to-text key not set (WISPR_API_KEY, SARVAM_API_KEY or GEMINI_API_KEY)."})
        except Exception as exc:  # noqa: BLE001
            return JSONResponse(status_code=502, content={"error": "stt_failed", "message": f"Speech-to-text failed: {exc}"})
        transcript = (out.get("text") or "").strip()
        provider = out.get("provider")
        stt_ms = round((time.perf_counter() - t0) * 1000)
        if len(transcript) < 2:
            return {"empty": True, "transcript": "", "providers": {"stt": provider, "tts": None}}

    t1 = time.perf_counter()
    convo = _history(history) + [{"role": "patient", "text": transcript}]
    result = await run_in_threadpool(llm.converse, lang, convo, name)
    think_ms = round((time.perf_counter() - t1) * 1000)

    t2 = time.perf_counter()
    voice = await run_in_threadpool(tts.synthesize, result["reply"], lang)
    tts_ms = round((time.perf_counter() - t2) * 1000)

    return {
        "empty": False,
        "transcript": transcript,
        "reply": result["reply"],
        "done": result["done"],
        "red_flag": result["red_flag"],
        "english_summary": result["english_summary"],
        "patient_name": result.get("patient_name", ""),
        "mode": result.get("mode"),
        "audio": voice["audio"] if voice else None,
        "audio_mime": voice["mime"] if voice else None,
        "providers": {"stt": provider, "tts": voice["provider"] if voice else None},
        "timings": {"stt_ms": stt_ms, "think_ms": think_ms, "tts_ms": tts_ms},
    }


class SpeakRequest(BaseModel):
    text: str
    lang: str = "en"


@router.post("/tts")
async def speak(req: SpeakRequest):
    """Speak arbitrary text (greeting, report advice). audio is null when the browser should use its own voice."""
    voice = await run_in_threadpool(tts.synthesize, req.text, req.lang)
    return {"audio": voice["audio"] if voice else None, "audio_mime": voice["mime"] if voice else None,
            "provider": voice["provider"] if voice else None}

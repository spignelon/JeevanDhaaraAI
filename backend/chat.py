"""Text chat turn for the web app: the patient types or dictates (for example with the Wispr Flow desktop app) and presses Send.

POST /chat/turn  ->  next reply (local LLM + guarded questions)  ->  spoken reply (edge-tts) in one round trip.
"""
import time
from typing import List

from fastapi import APIRouter
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import llm
import tts

router = APIRouter()


class ChatTurn(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    lang: str = "en"
    text: str
    history: List[ChatTurn] = Field(default_factory=list)
    name: str = ""
    speak: bool = True


@router.post("/chat/turn")
async def chat_turn(req: ChatRequest):
    text = req.text.strip()[:1000]
    if not text:
        return {"empty": True}
    convo = [{"role": t.role, "text": t.text} for t in req.history] + [{"role": "patient", "text": text}]

    t0 = time.perf_counter()
    result = await run_in_threadpool(llm.converse, req.lang, convo, req.name)
    think_ms = round((time.perf_counter() - t0) * 1000)

    voice, tts_ms = None, 0
    if req.speak:
        t1 = time.perf_counter()
        voice = await run_in_threadpool(tts.synthesize, result["reply"], req.lang)
        tts_ms = round((time.perf_counter() - t1) * 1000)

    return {
        "empty": False,
        "transcript": text,
        "reply": result["reply"],
        "done": result["done"],
        "red_flag": result["red_flag"],
        "english_summary": result["english_summary"],
        "patient_name": result.get("patient_name", ""),
        "mode": result.get("mode"),
        "audio": voice["audio"] if voice else None,
        "audio_mime": voice["mime"] if voice else None,
        "providers": {"llm": result.get("mode"), "tts": voice["provider"] if voice else None},
        "timings": {"think_ms": think_ms, "tts_ms": tts_ms},
    }

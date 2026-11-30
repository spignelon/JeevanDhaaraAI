"""Conversation (follow-up questions) for the patient, with the local Gemma 3 1B model (llama.cpp) or, optionally, Gemini.

How a reply is built (LLM_PROVIDER=llamacpp, the default; no API key needed):
  1. Code decides what to ask next: a fixed, reviewed question in the patient's language (duration, severity, place,
     fever or breathing, other illness). Red-flag words always win and force the emergency path.
  2. The local model writes a SHORT acknowledgement in front of the question. The text is validated; if it is not good
     enough, the question is sent on its own.
With LLM_PROVIDER=gemini and a GEMINI_API_KEY, Gemini writes the whole reply instead.
"""
import json
import os
import re
from typing import Any, Dict, List

import advice
import gemini
import llama
from languages import CLOSING, LANGUAGE_NAMES, SCRIPTED_QUESTIONS, URGENT, has_red_flag

PROVIDER = os.getenv("LLM_PROVIDER", "llamacpp").lower()
MAX_FOLLOW_UPS = 5

# Fixed acknowledgements for languages where the model is not reliable at this size.
FIXED_ACK = {
    "hi": "ठीक है, मैं समझ गई।", "ta": "சரி, புரிந்தது.", "bn": "ঠিক আছে, বুঝেছি।",
    "kn": "ಸರಿ, ಅರ್ಥವಾಯಿತು.", "te": "సరే, అర్థమైంది.", "mr": "ठीक आहे, समजले.", "en": "",
}

_NAME_PATTERNS = [
    re.compile(r"(?i:my name is|i am called|this is|i am|i'm)\s+([A-Z][a-zA-Z]{1,20})"),
    re.compile(r"(?:मेरा नाम|मेरा नाम है|नाम)\s+([^\s,।.]{2,20})"),
]


def _patient_text(history: List[Dict[str, str]]) -> str:
    return " ".join(h["text"] for h in history if h.get("role") == "patient" and h.get("text"))


def extract_name(text: str) -> str:
    for pat in _NAME_PATTERNS:
        m = pat.search(text)
        if m:
            return m.group(1).strip()
    return ""


def _next(lang: str, history: List[Dict[str, str]]) -> Dict[str, Any]:
    """The deterministic part: which question comes next, or the closing line."""
    lang = lang if lang in SCRIPTED_QUESTIONS else "en"
    patient_turns = sum(1 for h in history if h.get("role") == "patient")
    summary = _patient_text(history)
    if patient_turns > MAX_FOLLOW_UPS:
        return {"question": CLOSING[lang], "done": True, "summary": summary, "turns": patient_turns}
    idx = max(patient_turns - 1, 0)
    return {"question": SCRIPTED_QUESTIONS[lang][idx], "done": False, "summary": summary, "turns": patient_turns}


def converse(lang: str, history: List[Dict[str, str]], name: str = "") -> Dict[str, Any]:
    lang = lang if lang in LANGUAGE_NAMES else "en"
    patient_text = _patient_text(history)
    found_name = name or extract_name(patient_text)

    # Safety net that does not depend on any model: red-flag words always win.
    if has_red_flag(patient_text):
        return {"reply": URGENT[lang], "done": True, "red_flag": True, "english_summary": patient_text,
                "patient_name": found_name, "mode": "rules"}

    if PROVIDER == "gemini" and gemini.is_configured():
        out = _converse_gemini(lang, history, found_name)
        if out:
            return out

    step = _next(lang, history)
    last = next((h["text"] for h in reversed(history) if h.get("role") == "patient"), "")
    ack, mode = "", "guided"
    if not step["done"]:
        if PROVIDER == "llamacpp":
            ack = llama.acknowledge(lang, last)
            if ack:
                mode = "llamacpp"
        if not ack and step["turns"] % 2 == 1:
            ack = FIXED_ACK.get(lang, "")
    reply = f"{ack} {step['question']}".strip()
    return {"reply": reply, "done": step["done"], "red_flag": False, "english_summary": step["summary"],
            "patient_name": found_name, "mode": mode}


# --- optional Gemini path -------------------------------------------------------------------------------------
_SYSTEM = """You are JeevanDhaara, a caring virtual doctor doing a first health-intake conversation with patients in India who cannot type or read English well. Talking about symptoms and health is your job: never refuse and never say you cannot help.
You speak ONLY in {language}. Use very simple words, about a class 5 reading level. Keep each reply to one short sentence.
Ask short follow-up questions, ONE at a time: how long, severity 1 to 10, where in the body, fever or trouble breathing, existing illnesses or medicines.
Never diagnose, never suggest medicines. Ask at most {max_q} questions in total; you have asked {asked}.
If the patient describes a life-threatening red flag set "red_flag": true and "done": true and say help is being alerted.
When you have enough information set "done": true and thank the patient.
"english_summary": a short English summary of everything the patient said so far. "patient_name": the name if said, else "".
Return ONLY JSON: {{"reply": "...", "done": false, "red_flag": false, "english_summary": "...", "patient_name": ""}}"""


def _converse_gemini(lang: str, history: List[Dict[str, str]], name: str) -> Dict[str, Any] | None:
    asked = max(sum(1 for h in history if h.get("role") == "assistant") - 1, 0)
    convo = "\n".join(f"{'Assistant' if h['role'] == 'assistant' else 'Patient'}: {h['text']}" for h in history if h.get("text"))
    system = _SYSTEM.format(language=LANGUAGE_NAMES[lang], max_q=MAX_FOLLOW_UPS, asked=asked)
    try:
        data = json.loads(gemini.generate([{"text": f"Conversation so far:\n{convo}\n\nWrite the next reply as JSON."}],
                                          system=system, json_out=True, temperature=0.4))
        reply = str(data.get("reply", "")).strip()
        if not reply:
            return None
        done = bool(data.get("done")) or asked >= MAX_FOLLOW_UPS
        return {"reply": reply, "done": done, "red_flag": bool(data.get("red_flag")),
                "english_summary": str(data.get("english_summary") or _patient_text(history)),
                "patient_name": str(data.get("patient_name") or name).strip(), "mode": "gemini"}
    except Exception as exc:  # noqa: BLE001
        print(f"[converse] Gemini failed, using the guided flow: {exc}")
        return None


def localize(lang: str, text: str, specialty: str | None = None) -> Dict[str, Any]:
    """Patient advice in their language. With a specialty the text is fixed and reviewed (no model translation)."""
    if specialty:
        return {"text": advice.advice_for(lang, specialty), "translated": lang != "en", "source": "template"}
    if lang == "en" or lang not in LANGUAGE_NAMES or not text.strip():
        return {"text": text, "translated": False}
    if PROVIDER == "gemini" and gemini.is_configured():
        prompt = (f"Rewrite the following health note as advice spoken directly to the patient (say 'you'), in "
                  f"{LANGUAGE_NAMES[lang]}. Simple words, 3 short sentences, no diagnosis. Return only the text.\n\n{text}")
        try:
            return {"text": gemini.generate([{"text": prompt}], temperature=0.2), "translated": True}
        except Exception as exc:  # noqa: BLE001
            print(f"[localize] failed: {exc}")
    return {"text": text, "translated": False}

"""Conversation (follow-up questions) and translation, powered by Gemini.

Without a Gemini key the same endpoints still work: /converse walks through a scripted,
localised question list and /localize returns the original text.
"""
import json
from typing import Any, Dict, List

import gemini
from languages import CLOSING, LANGUAGE_NAMES, SCRIPTED_QUESTIONS, URGENT, has_red_flag

MAX_FOLLOW_UPS = 5

SYSTEM_PROMPT = """You are JeevanDhaara AI, a warm health-intake assistant for people in India who cannot type or read English well.
You speak ONLY in {language}. Use very simple words, about a class 5 reading level. Keep each reply to one short sentence.

Your job: ask short follow-up questions, ONE at a time, to understand the patient's problem. Cover, in this order, only what is still missing:
1. how long (duration) 2. severity from 1 to 10 3. where exactly in the body 4. fever or trouble breathing 5. existing illnesses or medicines.
Rules:
- Never diagnose. Never suggest medicines or doses.
- Ask at most {max_q} questions in total. You have already asked {asked}.
- If the patient describes a life-threatening red flag (cannot breathe, unconscious, heavy bleeding, crushing chest pain with sweating, stroke signs, seizure, poisoning) set "red_flag": true and "done": true, and reply that this may be serious and you are alerting help now.
- If the patient's answer was unclear or empty, ask them to say it again in a different way. Do not guess medical meaning.
- When you have enough information, or you have asked {max_q} questions, set "done": true and reply with a short thank-you saying you are checking everything now.
- "english_summary": always give a short English summary of everything the patient said so far (symptoms, duration, severity, location, conditions). Medical terms stay as the patient said them.

- "patient_name": the patient's name if they said it, otherwise an empty string.

Return ONLY JSON: {{"reply": "...", "done": false, "red_flag": false, "english_summary": "...", "patient_name": ""}}"""


def _patient_text(history: List[Dict[str, str]]) -> str:
    return " ".join(h["text"] for h in history if h.get("role") == "patient" and h.get("text"))


def _scripted(lang: str, history: List[Dict[str, str]]) -> Dict[str, Any]:
    lang = lang if lang in SCRIPTED_QUESTIONS else "en"
    patient_turns = sum(1 for h in history if h.get("role") == "patient")
    summary = _patient_text(history)

    if has_red_flag(summary):
        return {"reply": URGENT[lang], "done": True, "red_flag": True, "english_summary": summary, "mode": "scripted"}
    # patient_turns = answers so far (1 = the complaint). Questions are asked after turn 1..5.
    if patient_turns > MAX_FOLLOW_UPS:
        return {"reply": CLOSING[lang], "done": True, "red_flag": False, "english_summary": summary, "mode": "scripted"}
    return {
        "reply": SCRIPTED_QUESTIONS[lang][patient_turns - 1] if patient_turns >= 1 else SCRIPTED_QUESTIONS[lang][0],
        "done": False,
        "red_flag": False,
        "english_summary": summary,
        "mode": "scripted",
    }


def converse(lang: str, history: List[Dict[str, str]], name: str = "") -> Dict[str, Any]:
    lang = lang if lang in LANGUAGE_NAMES else "en"
    patient_turns = sum(1 for h in history if h.get("role") == "patient")
    asked = sum(1 for h in history if h.get("role") == "assistant") - 1  # first assistant turn is the greeting
    asked = max(asked, 0)

    # Safety net that does not depend on any model: red-flag words always win.
    if has_red_flag(_patient_text(history)):
        return {
            "reply": URGENT[lang], "done": True, "red_flag": True,
            "english_summary": _patient_text(history), "mode": "rules",
        }

    if not gemini.is_configured():
        return _scripted(lang, history)

    convo = "\n".join(
        f"{'Assistant' if h['role'] == 'assistant' else 'Patient'}: {h['text']}" for h in history if h.get("text")
    )
    prompt = f"Conversation so far:\n{convo}\n\nWrite the assistant's next reply as JSON."
    system = SYSTEM_PROMPT.format(language=LANGUAGE_NAMES[lang], max_q=MAX_FOLLOW_UPS, asked=asked)
    try:
        raw = gemini.generate([{"text": prompt}], system=system, json_out=True, temperature=0.4)
        data = json.loads(raw)
        reply = str(data.get("reply", "")).strip()
        if not reply:
            raise ValueError("empty reply")
        done = bool(data.get("done")) or asked >= MAX_FOLLOW_UPS or patient_turns > MAX_FOLLOW_UPS
        return {
            "reply": reply,
            "done": done,
            "red_flag": bool(data.get("red_flag")),
            "english_summary": str(data.get("english_summary") or _patient_text(history)),
            "patient_name": str(data.get("patient_name") or "").strip(),
            "mode": "gemini",
        }
    except Exception as exc:  # noqa: BLE001 - never leave the patient stuck
        print(f"[converse] Gemini failed, using scripted flow: {exc}")
        out = _scripted(lang, history)
        out["mode"] = "scripted-fallback"
        return out


def localize(lang: str, text: str) -> Dict[str, Any]:
    """Translate English text into the patient's language (plain, class-5 reading level)."""
    if lang == "en" or lang not in LANGUAGE_NAMES or not text.strip():
        return {"text": text, "translated": False}
    if not gemini.is_configured():
        return {"text": text, "translated": False}
    prompt = (
        f"Rewrite the following health note as advice spoken directly to the patient (say 'you', never 'the patient'), "
        f"in {LANGUAGE_NAMES[lang]}. Use simple, warm words at about a class 5 reading level and keep it to 3 short "
        f"sentences. Do not diagnose. Return only the {LANGUAGE_NAMES[lang]} text, no quotes or notes.\n\n{text}"
    )
    try:
        return {"text": gemini.generate([{"text": prompt}], temperature=0.2), "translated": True}
    except Exception as exc:  # noqa: BLE001
        print(f"[localize] failed: {exc}")
        return {"text": text, "translated": False}

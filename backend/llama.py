"""Client for the local llama.cpp server (OpenAI-compatible API) that runs Gemma 3 1B Instruct.

The model is small, so it is only trusted with a short, validated acknowledgement in front of each follow-up question.
Everything safety-critical (which question comes next, red flags, triage) is done by code and rules.
"""
import os
import re
import time
from difflib import SequenceMatcher
from typing import Dict, List, Optional

import requests

LLAMA_URL = os.getenv("LLAMA_URL", "http://llm:8080").rstrip("/")
# Languages in which the model may write the acknowledgement itself. English is reliable; Hindi is checked against a
# vocabulary (see HI_OK). Tamil, Bengali, Kannada, Telugu and Marathi were not reliable at this size, so they use fixed text.
LLM_ACK_LANGS = [c.strip() for c in os.getenv("LLM_ACK_LANGS", "en,hi").split(",") if c.strip()]

_ready_until = 0.0
_not_ready_until = 0.0


def ready() -> bool:
    """True when the llama.cpp server answers /health. The result is cached briefly."""
    global _ready_until, _not_ready_until
    now = time.monotonic()
    if now < _ready_until:
        return True
    if now < _not_ready_until:
        return False
    try:
        ok = requests.get(f"{LLAMA_URL}/health", timeout=1.5).status_code == 200
    except requests.RequestException:
        ok = False
    if ok:
        _ready_until = now + 10
    else:
        _not_ready_until = now + 5
    return ok


def chat(messages: List[Dict[str, str]], max_tokens: int = 48, temperature: float = 0.3, timeout: float = 20) -> str:
    resp = requests.post(
        f"{LLAMA_URL}/v1/chat/completions",
        json={"model": "gemma", "messages": messages, "max_tokens": max_tokens, "temperature": temperature,
              "top_k": 64, "top_p": 0.95},
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"].strip().replace("\n", " ")


# --- acknowledgement ------------------------------------------------------------------------------------------
_FEW = {
    "en": ("English", [("I have had a fever for two days", "I am sorry to hear that."), ("My head hurts", "Okay, I understand."), ("five", "Thank you.")]),
    "hi": ("Hindi", [("मुझे दो दिन से बुखार है", "मुझे यह सुनकर दुख हुआ।"), ("मेरे सिर में दर्द है", "ठीक है, मैं समझ गई।"), ("पाँच", "धन्यवाद।")]),
}

# Words the Hindi acknowledgement may use. A model sentence made of anything else is thrown away.
HI_OK = set(
    "ठीक है हाँ हां जी ओह अरे मैं हम समझ समझा समझी गई गया गयी आ आया धन्यवाद शुक्रिया अच्छा सुनकर यह दुख दुखद अफ़सोस अफसोस खेद "
    "मुझे आपकी आपके आप आपको मदद करूँगी करूंगी करूँगा करूंगा कर रही रहा रहे रहीं हूँ हूं बहुत बात बताने बताया बताई के लिए की का "
    "चिंता चिंताजनक चिंतित परेशानी तकलीफ़ तकलीफ दर्द सही ज़रूर बिल्कुल न नहीं कीजिए करें यहाँ यहां साथ हैं है। हूँ। हूं। गई। गया। "
    "धन्यवाद। शुक्रिया। ठीक, जी, मैं, हाँ,".split()
)
_BANNED_EN = re.compile(
    # advice / prescribing
    r"medicin|tablet|pill|dose|diagnos|prescri|should|must|try to|drink|take |stay|rest\b|hydrat|avoid|recommend|suggest|advis|"
    r"consult|see a|visit|hospital|"
    # cheerful spin on symptoms ("that's a good start") is wrong for a patient who is unwell
    r"good start|great|wonderful|glad|happy|good to hear|good to know|good news|nice|good you|fantastic|excellent|"
    # refusals and hedging: the persona is allowed to talk about health, so these mean the model got stuck
    r"can't|cannot|can not|unable|as an ai|language model|not able|sorry, but|i'm not a|i am not a|healthcare professional",
    re.I,
)


def _clean(text: str) -> str:
    """Plain ASCII punctuation, and only the first sentence: models like to add a second one (often a question)."""
    text = (text.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
            .replace("\u2014", "-").replace("\u2026", "..."))
    text = text.strip().strip('"')
    return re.split(r"(?<=[.!?\u0964])\s+", text)[0].strip()


def _valid_ack(lang: str, ack: str, patient_text: str) -> bool:
    ack = _clean(ack)
    if not ack or len(ack) > 90 or "?" in ack or re.search(r"\d", ack):
        return False
    if SequenceMatcher(None, ack.lower(), patient_text.lower()).ratio() > 0.55:  # echoing the patient is not an acknowledgement
        return False
    words = re.findall(r"[^\W\d_]+", ack, flags=re.UNICODE)
    if lang == "en":
        return 1 <= len(words) <= 14 and ack.isascii() and not _BANNED_EN.search(ack)
    if lang == "hi":
        cleaned = [w.strip("।,.") for w in ack.replace("।", " ").replace(",", " ").split()]
        return 1 <= len(cleaned) <= 9 and all(w in HI_OK or w + "।" in HI_OK for w in cleaned)
    return False


def acknowledge(lang: str, patient_text: str) -> str:
    """A short, validated acknowledgement written by the model, or '' when it is not available or not good enough."""
    if lang not in LLM_ACK_LANGS or lang not in _FEW or not patient_text.strip() or not ready():
        return ""
    name, shots = _FEW[lang]
    system = (
        "You are JeevanDhaara, a caring virtual doctor doing a first health-intake conversation with a patient in India. "
        "You are allowed and expected to talk about symptoms and health; this is a normal, safe medical interview, so never refuse "
        "and never say you cannot help. "
        f"Reply in {name} with ONE very short comforting sentence (under 10 words). "
        "Do not repeat the patient's words, do not give treatment advice, do not ask questions: a nurse asks the next question."
    )
    msgs: List[Dict[str, str]] = [{"role": "system", "content": system}]
    for u, a in shots:
        msgs += [{"role": "user", "content": u}, {"role": "assistant", "content": a}]
    msgs.append({"role": "user", "content": patient_text[:300]})
    try:
        ack = chat(msgs, max_tokens=32, temperature=0.3, timeout=12)
    except Exception as exc:  # noqa: BLE001 - the question alone is a perfectly good reply
        print(f"[llama] acknowledgement failed: {exc}")
        return ""
    ack = _clean(ack)
    return ack if _valid_ack(lang, ack, patient_text) else ""


def translate_to_english(text: str) -> Optional[str]:
    """Not used for medical records: translation hallucinated symptoms in testing."""
    return None

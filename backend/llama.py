"""Client for the local llama.cpp server (OpenAI-compatible API) that runs Qwen2.5 1.5B Instruct.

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
        json={"model": "qwen", "messages": messages, "max_tokens": max_tokens, "temperature": temperature,
              "top_k": 20, "top_p": 0.8},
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
    "ठीक है हाँ हां जी मैं समझ गई गया गयी धन्यवाद शुक्रिया अच्छा सुनकर यह दुख हुआ खेद मुझे आपकी आपके आप मदद करूँगी करूंगी "
    "करूँगा करूंगा कर रही रहा हूँ हूं बहुत बात है। शुक्रिया। धन्यवाद। ठीक, जी, चिंता न करें न नहीं कीजिए चिंता मैं यहाँ यहां हूँ। हूं। "
    "समझ गया। समझ गई। सुनकर। हुआ। दुख".split()
)
_BANNED_EN = re.compile(r"medicin|tablet|pill|dose|diagnos|prescri|should|must|try to|drink|take |stay|rest\b|hydrat|avoid|recommend|suggest|advis|doctor|hospital", re.I)


def _valid_ack(lang: str, ack: str, patient_text: str) -> bool:
    ack = ack.strip().strip('"“”')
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
    system = (f"You are a kind health-intake assistant. Reply in {name} with ONE very short comforting sentence "
              "(under 10 words). Never repeat the patient's words, never give advice, never ask questions.")
    msgs: List[Dict[str, str]] = [{"role": "system", "content": system}]
    for u, a in shots:
        msgs += [{"role": "user", "content": u}, {"role": "assistant", "content": a}]
    msgs.append({"role": "user", "content": patient_text[:300]})
    try:
        ack = chat(msgs, max_tokens=32, temperature=0.3, timeout=12)
    except Exception as exc:  # noqa: BLE001 - the question alone is a perfectly good reply
        print(f"[llama] acknowledgement failed: {exc}")
        return ""
    return ack if _valid_ack(lang, ack, patient_text) else ""


def translate_to_english(text: str) -> Optional[str]:
    """Not used for medical records: translation hallucinated symptoms in testing."""
    return None

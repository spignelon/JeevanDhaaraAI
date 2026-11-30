"""Tiny Gemini REST client (no SDK, so the image stays small and nothing fails at import)."""
import base64
import os
import time
from typing import Any, Dict, List, Optional

import requests

API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models"


def api_key() -> Optional[str]:
    key = (os.getenv("GEMINI_API_KEY") or "").strip()
    # Ignore the placeholder that ships in .env.example
    if not key or key.lower().startswith("your_") or key == "changeme":
        return None
    return key


def model_name() -> str:
    return os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


# Quotas are per model (the free tier allows only ~20 requests a day for each), and models come and go.
# So every call walks a chain: the configured model first, then these. Override with GEMINI_FALLBACK_MODELS.
DEFAULT_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3-flash-preview", "gemini-3.5-flash"]
_cooldown: Dict[str, float] = {}  # model -> time.monotonic() until which we skip it


def model_chain() -> List[str]:
    extra = os.getenv("GEMINI_FALLBACK_MODELS")
    fallbacks = [m.strip() for m in extra.split(",") if m.strip()] if extra else DEFAULT_FALLBACKS
    chain: List[str] = []
    for m in [model_name()] + fallbacks:
        if m not in chain:
            chain.append(m)
    return chain


def is_configured() -> bool:
    return api_key() is not None


class GeminiError(RuntimeError):
    pass


def generate(
    parts: List[Dict[str, Any]],
    system: Optional[str] = None,
    json_out: bool = False,
    temperature: float = 0.3,
    timeout: int = 10,
    deadline: int = 30,
) -> str:
    """Call generateContent and return the text of the first candidate."""
    key = api_key()
    if not key:
        raise GeminiError("GEMINI_API_KEY is not set")

    body: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": temperature},
    }
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if json_out:
        body["generationConfig"]["responseMimeType"] = "application/json"

    headers = {"x-goog-api-key": key, "Content-Type": "application/json"}

    started = time.monotonic()
    chain = model_chain()
    # Skip models that recently hit their quota or failed; if everything is cooling down, try them all anyway.
    candidates = [m for m in chain if _cooldown.get(m, 0) <= started] or chain

    last = ""
    resp = None
    for m in candidates:
        if time.monotonic() - started > deadline:
            break
        url = f"{API_ROOT}/{m}:generateContent"
        # 2.5-flash can skip "thinking" for speed. Other models get default settings, because a zero
        # thinking budget makes some of them stall or fail.
        if "2.5-flash" in m:
            body["generationConfig"]["thinkingConfig"] = {"thinkingBudget": 0}
        else:
            body["generationConfig"].pop("thinkingConfig", None)
        try:
            resp = requests.post(url, json=body, headers=headers, timeout=timeout)
        except requests.exceptions.RequestException as exc:  # timeout / connection reset
            last = f"{m}: {type(exc).__name__}"
            _cooldown[m] = time.monotonic() + 30
            resp = None
            continue
        if resp.status_code == 200:
            _cooldown.pop(m, None)
            break
        last = f"{m}: HTTP {resp.status_code}: {resp.text[:160]}"
        if resp.status_code in (401, 403):
            break  # bad key: no model will help
        # 429 = quota used up (about a day on the free tier, so rest it for 10 min), 404 = model retired.
        rest = {429: 600, 404: 3600}.get(resp.status_code, 30)
        _cooldown[m] = time.monotonic() + rest
    if resp is None or resp.status_code != 200:
        raise GeminiError(f"Gemini failed ({last})")

    data = resp.json()
    try:
        out = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
    except (KeyError, IndexError):
        raise GeminiError(f"Gemini returned no text: {str(data)[:300]}")
    return out.strip()


def audio_part(wav_bytes: bytes, mime: str = "audio/wav") -> Dict[str, Any]:
    return {"inline_data": {"mime_type": mime, "data": base64.b64encode(wav_bytes).decode()}}

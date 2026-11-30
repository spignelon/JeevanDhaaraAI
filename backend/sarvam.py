"""Sarvam AI (Indian-language speech): Saaras speech-to-text and Bulbul text-to-speech.

Used as the second speech-to-text step (after Wispr Flow) and as the preferred text-to-speech voice.
A rejected key or a rate limit switches it off for a few minutes so one bad key never slows every turn.
"""
import os
import time
from typing import Optional

import requests

BASE = "https://api.sarvam.ai"
STT_MODEL = os.getenv("SARVAM_STT_MODEL", "saaras:v4")
TTS_MODEL = os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash")

CODES = {"hi": "hi-IN", "ta": "ta-IN", "bn": "bn-IN", "kn": "kn-IN", "te": "te-IN", "mr": "mr-IN", "en": "en-IN"}

_off_until = 0.0
last_error = ""


def api_key() -> Optional[str]:
    key = (os.getenv("SARVAM_API_KEY") or "").strip().strip('"')
    if not key or key.lower().startswith("your_"):
        return None
    return key


def configured() -> bool:
    return api_key() is not None


def available() -> bool:
    return configured() and time.monotonic() >= _off_until


def _switch_off(resp: requests.Response) -> None:
    """401/403 (bad key), 402 (no credits) and 429 (rate limit): rest Sarvam for a while."""
    global _off_until, last_error
    last_error = f"HTTP {resp.status_code}"
    _off_until = time.monotonic() + (600 if resp.status_code in (401, 402, 403) else 60)


def transcribe(wav: bytes, lang: str) -> str:
    key = api_key()
    if not key:
        raise RuntimeError("SARVAM_API_KEY is not set")
    resp = requests.post(
        f"{BASE}/speech-to-text",
        headers={"api-subscription-key": key},
        files={"file": ("voice.wav", wav, "audio/wav")},
        data={"model": STT_MODEL, "language_code": CODES.get(lang, "unknown")},
        timeout=40,
    )
    if resp.status_code >= 400:
        _switch_off(resp)
        raise RuntimeError(f"Sarvam STT HTTP {resp.status_code}: {resp.text[:160]}")
    return (resp.json().get("transcript") or "").strip()


def synthesize(text: str, lang: str) -> bytes:
    """Returns MP3 bytes. Raises on any failure (the caller falls back to the browser's voice)."""
    import base64

    key = api_key()
    if not key:
        raise RuntimeError("SARVAM_API_KEY is not set")
    body = {
        "text": text, "language_code": CODES.get(lang, "hi-IN"), "model": TTS_MODEL,
        "output_audio_codec": "mp3", "speech_sample_rate": 24000, "pace": 1.0,
    }
    speaker = os.getenv("SARVAM_SPEAKER", "").strip()
    if speaker:
        body["speaker"] = speaker
    resp = requests.post(f"{BASE}/text-to-speech", headers={"api-subscription-key": key}, json=body, timeout=40)
    if resp.status_code >= 400:
        _switch_off(resp)
        raise RuntimeError(f"Sarvam TTS HTTP {resp.status_code}: {resp.text[:160]}")
    audio = b"".join(base64.b64decode(a) for a in resp.json().get("audios", []))
    if not audio:
        raise RuntimeError("Sarvam returned no audio")
    return audio

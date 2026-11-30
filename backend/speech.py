"""Speech-to-text: Wispr Flow first, Gemini as a fallback.

Wispr Flow REST API (https://api-docs.wisprflow.ai/rest_api_transcribe):
POST https://platform-api.wisprflow.ai/api/v1/dash/api
Authorization: Bearer <key>; body {"audio": <base64 16 kHz WAV>, "language": ["hi"], "context": {...}}
"""
import base64
import os
import subprocess
import tempfile
from typing import Any, Dict, Optional

import requests

import gemini
from languages import LANGUAGE_NAMES

WISPR_URL = os.getenv("WISPR_API_URL", "https://platform-api.wisprflow.ai/api/v1/dash/api")


def wispr_key() -> Optional[str]:
    key = (os.getenv("WISPR_API_KEY") or "").strip()
    if not key or key.lower().startswith("your_"):
        return None
    return key


def to_wav16k(raw: bytes, suffix: str = ".m4a") -> bytes:
    """Convert whatever the phone/browser recorded (m4a, webm, wav, 3gp...) to 16 kHz mono 16-bit PCM WAV."""
    with tempfile.NamedTemporaryFile(suffix=suffix or ".bin") as src:
        src.write(raw)
        src.flush()
        proc = subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", src.name, "-ac", "1", "-ar", "16000",
             "-acodec", "pcm_s16le", "-f", "wav", "pipe:1"],
            capture_output=True, timeout=60,
        )
    if proc.returncode != 0 or not proc.stdout:
        raise ValueError(f"ffmpeg could not read the audio: {proc.stderr.decode(errors='ignore')[:200]}")
    return proc.stdout


def transcribe_wispr(wav: bytes, lang: str) -> Dict[str, Any]:
    key = wispr_key()
    if not key:
        raise RuntimeError("WISPR_API_KEY is not set")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    audio_b64 = base64.b64encode(wav).decode()
    body = {
        "audio": audio_b64,
        "language": [lang],
        "context": {"app": {"name": "JeevanDhaara AI", "type": "ai"}},
    }
    resp = requests.post(WISPR_URL, json=body, headers=headers, timeout=40)
    if resp.status_code in (400, 422) and "No audio" not in resp.text:
        # Older schema: some deployments still require the deprecated "properties" object.
        legacy = {"audio": audio_b64, "properties": {"language": lang, "app_type": "ai"}}
        resp = requests.post(WISPR_URL, json=legacy, headers=headers, timeout=40)
    if resp.status_code != 200:
        raise RuntimeError(f"Wispr Flow HTTP {resp.status_code}: {resp.text[:200]}")
    data = resp.json()
    return {"text": (data.get("text") or "").strip(), "language": data.get("detected_language") or lang}


def transcribe_gemini(wav: bytes, lang: str) -> Dict[str, Any]:
    prompt = (
        f"Transcribe this audio exactly as spoken. The speaker most likely speaks {LANGUAGE_NAMES.get(lang, lang)} "
        "and may mix in English words. Write it in the native script of the language spoken. "
        "Return ONLY the transcript. If there is no clear speech, return an empty string."
    )
    text = gemini.generate([{"text": prompt}, gemini.audio_part(wav)], temperature=0.0)
    return {"text": text.strip().strip('"'), "language": lang}


def transcribe(raw: bytes, lang: str, suffix: str) -> Dict[str, Any]:
    """Speech-to-text chain: Wispr Flow, then Sarvam, then Gemini.
    Returns {text, language, provider, note?}. Raises LookupError when no provider is configured."""
    import sarvam

    if not (wispr_key() or sarvam.configured() or gemini.is_configured()):
        raise LookupError("key_not_set")

    wav = to_wav16k(raw, suffix)
    notes = []
    if wispr_key():
        try:
            out = transcribe_wispr(wav, lang)
            out["provider"] = "wispr"
            return out
        except Exception as exc:  # noqa: BLE001
            notes.append(f"wispr: {exc}")
    if sarvam.available():
        try:
            return {"text": sarvam.transcribe(wav, lang), "language": lang, "provider": "sarvam",
                    **({"note": "; ".join(notes)} if notes else {})}
        except Exception as exc:  # noqa: BLE001
            notes.append(f"sarvam: {exc}")
    if gemini.is_configured():
        out = transcribe_gemini(wav, lang)
        out["provider"] = "gemini"
        if notes:
            out["note"] = "; ".join(notes)
        return out
    raise RuntimeError("; ".join(notes) or "no speech-to-text provider available")

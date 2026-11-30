"""Text-to-speech for the web app: Sarvam Bulbul when it is available, otherwise None.
When None, the browser speaks the reply with its own voice (speechSynthesis)."""
import base64
from collections import OrderedDict
from typing import Optional, Tuple

import sarvam

_cache: "OrderedDict[Tuple[str, str], str]" = OrderedDict()


def speech_text(text: str, limit: int = 320) -> str:
    """Keep replies short enough to speak quickly: cut at a sentence end."""
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    for mark in ("।", ".", "?", "!"):
        i = cut.rfind(mark)
        if i > limit // 2:
            return cut[: i + 1]
    return cut


def synthesize(text: str, lang: str) -> Optional[dict]:
    """Returns {"audio": base64 mp3, "mime": "audio/mpeg", "provider": "sarvam"} or None."""
    text = speech_text(text)
    if not text or not sarvam.available():
        return None
    key = (lang, text)
    if key in _cache:
        _cache.move_to_end(key)
        return {"audio": _cache[key], "mime": "audio/mpeg", "provider": "sarvam"}
    try:
        audio = base64.b64encode(sarvam.synthesize(text, lang)).decode()
    except Exception as exc:  # noqa: BLE001 - speech is a bonus; the text is already on screen
        print(f"[tts] Sarvam failed: {exc}")
        return None
    _cache[key] = audio
    if len(_cache) > 64:
        _cache.popitem(last=False)
    return {"audio": audio, "mime": "audio/mpeg", "provider": "sarvam"}

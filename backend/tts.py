"""Text-to-speech for the web app with edge-tts: free Microsoft neural voices for all seven languages, no API key.
Only if it fails (for example no internet) does the browser speak with its own voice (speechSynthesis)."""
import asyncio
import base64
from collections import OrderedDict
from typing import Optional, Tuple

VOICES = {
    "hi": "hi-IN-SwaraNeural", "ta": "ta-IN-PallaviNeural", "bn": "bn-IN-TanishaaNeural", "kn": "kn-IN-SapnaNeural",
    "te": "te-IN-ShrutiNeural", "mr": "mr-IN-AarohiNeural", "en": "en-IN-NeerjaNeural",
}

_cache: "OrderedDict[Tuple[str, str], Tuple[str, str]]" = OrderedDict()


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


def _edge(text: str, lang: str) -> bytes:
    """MP3 bytes from Microsoft Edge's neural voices through the edge-tts package."""
    import edge_tts

    async def run() -> bytes:
        buf = bytearray()
        async for chunk in edge_tts.Communicate(text, VOICES.get(lang, VOICES["en"]), rate="-4%").stream():
            if chunk["type"] == "audio":
                buf += chunk["data"]
        return bytes(buf)

    # Runs in a worker thread (no event loop), so asyncio.run is safe here.
    return asyncio.run(asyncio.wait_for(run(), timeout=20))


def edge_available() -> bool:
    try:
        import edge_tts  # noqa: F401
        return True
    except ImportError:
        return False


def synthesize(text: str, lang: str) -> Optional[dict]:
    """Returns {"audio": base64 mp3, "mime": "audio/mpeg", "provider": "edge"} or None."""
    text = speech_text(text)
    if not text:
        return None
    key = (lang, text)
    if key in _cache:
        provider, audio = _cache[key]
        _cache.move_to_end(key)
        return {"audio": audio, "mime": "audio/mpeg", "provider": provider}

    audio_bytes, provider = None, ""
    if edge_available():
        try:
            audio_bytes, provider = _edge(text, lang), "edge"
        except Exception as exc:  # noqa: BLE001 - the browser voice is the last resort
            print(f"[tts] edge-tts failed: {exc}")
    if not audio_bytes:
        return None
    audio = base64.b64encode(audio_bytes).decode()
    _cache[key] = (provider, audio)
    if len(_cache) > 64:
        _cache.popitem(last=False)
    return {"audio": audio, "mime": "audio/mpeg", "provider": provider}

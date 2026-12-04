"""A deterministic stand-in for the speech engine: 'speech' is any audio louder than 0.05."""

from __future__ import annotations

import numpy as np

from app.speech import SAMPLE_RATE, EngineStatus


class FakeEngine:
    def __init__(self) -> None:
        self.whisper = object()
        self.status = EngineStatus("ready", device="cpu")
        self.calls: list[tuple] = []

    async def ensure_loaded(self):
        return self.status

    async def run(self, fn, *args):
        return fn(*args)

    def vad(self, audio: np.ndarray):
        win = SAMPLE_RATE // 50  # 20 ms
        n = len(audio) // win
        loud = [float(np.abs(audio[i * win : (i + 1) * win]).max()) > 0.05 for i in range(n)]
        regions, start = [], None
        for i, v in enumerate(loud + [False]):
            if v and start is None:
                start = i
            elif not v and start is not None:
                regions.append((start * win / SAMPLE_RATE, i * win / SAMPLE_RATE))
                start = None
        return regions

    def transcribe(self, audio, lang, prompt, beam):
        self.calls.append(("asr", round(len(audio) / SAMPLE_RATE, 1), lang, beam))
        return f"speech {len(audio) / SAMPLE_RATE:.1f}s", lang

    def translate(self, text, src, tgt):
        self.calls.append(("mt", src, tgt))
        return text if src == tgt else f"[{tgt}] {text}"


def tone(seconds: float, amp: float = 0.3) -> np.ndarray:
    t = np.arange(int(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    return (amp * np.sin(2 * np.pi * 220 * t)).astype(np.float32)


def silence(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * SAMPLE_RATE), dtype=np.float32)


def frames(audio: np.ndarray, ms: int = 100):
    """16-bit PCM frames, as the app sends them."""
    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
    step = SAMPLE_RATE * ms // 1000 * 2
    for i in range(0, len(pcm), step):
        yield pcm[i : i + step]

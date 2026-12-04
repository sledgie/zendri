from __future__ import annotations

import asyncio
import wave
from pathlib import Path

import numpy as np
import pytest

from app.speech import MAX_PHRASE, StreamingPipeline, speech_model_present, translation_model_present

from .fake_engine import FakeEngine, frames, silence, tone


async def _run(audio: np.ndarray, src="ja", tgt="en", eng=None, after=None):
    out: list[dict] = []

    async def emit(m):
        out.append(m)

    p = StreamingPipeline(emit, src, tgt, eng or FakeEngine())
    for i, f in enumerate(frames(audio)):
        await p.feed(f)
        if p.task:
            await p.task
        if after:
            after(p, i)
    await p.flush()
    return p, out


def test_one_phrase_becomes_one_timed_segment():
    p, out = asyncio.run(_run(np.concatenate([silence(1.0), tone(2.0), silence(1.2)])))
    segs = [m for m in out if m["type"] == "segment"]
    assert len(segs) == 1
    s = segs[0]
    assert abs(s["start"] - 1.0) < 0.05 and abs(s["end"] - 3.0) < 0.05
    assert s["original"].startswith("speech") and s["translation"].startswith("[en] ")
    assert s["source_lang"] == "ja" and s["target_lang"] == "en"
    assert any(m["type"] == "partial" for m in out)  # live words while speaking
    assert p.segments == 1


def test_two_phrases_keep_stream_time():
    audio = np.concatenate([tone(1.5), silence(1.0), tone(1.0), silence(1.0)])
    _, out = asyncio.run(_run(audio))
    segs = [m for m in out if m["type"] == "segment"]
    assert [round(s["start"], 1) for s in segs] == [0.0, 2.5]
    assert [round(s["end"], 1) for s in segs] == [1.5, 3.5]


def test_long_speech_is_cut_into_phrases():
    _, out = asyncio.run(_run(np.concatenate([tone(MAX_PHRASE + 6), silence(1.0)])))
    segs = [m for m in out if m["type"] == "segment"]
    assert len(segs) >= 2
    assert segs[0]["end"] - segs[0]["start"] <= MAX_PHRASE + 0.6


def test_silence_produces_nothing_and_buffer_stays_small():
    p, out = asyncio.run(_run(silence(40.0)))
    assert [m for m in out if m["type"] in ("segment", "partial")] == []
    assert len(p.buf) / 16000 <= 1.6


def test_language_change_applies_to_next_phrase():
    def switch(p, i):
        if i == 30:
            p.set_langs(target="es")

    audio = np.concatenate([tone(1.0), silence(1.0), tone(1.0), silence(1.0)])
    _, out = asyncio.run(_run(audio, after=switch))
    segs = [m for m in out if m["type"] == "segment"]
    assert [s["target_lang"] for s in segs] == ["en", "es"]
    assert segs[1]["translation"].startswith("[es]")


def test_flush_finishes_a_phrase_in_progress():
    _, out = asyncio.run(_run(np.concatenate([silence(0.5), tone(1.5)])))  # no trailing silence
    assert len([m for m in out if m["type"] == "segment"]) == 1


def test_same_language_is_not_translated():
    eng = FakeEngine()
    _, out = asyncio.run(_run(np.concatenate([tone(1.0), silence(1.0)]), src="en", tgt="en", eng=eng))
    seg = [m for m in out if m["type"] == "segment"][0]
    assert seg["translation"] == seg["original"]


WAV = Path(__file__).parent / "speech_en.wav"


@pytest.mark.skipif(not (speech_model_present() and translation_model_present() and WAV.exists()), reason="real models not installed")
def test_real_models_transcribe_and_translate():
    """The real pipeline: Silero VAD + Whisper large-v3-turbo + NLLB, fed in 100 ms frames."""
    from app.speech import engine

    async def go():
        st = await engine.ensure_loaded()
        assert st.state == "ready"
        with wave.open(str(WAV)) as w:
            a = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768
        return await _run(np.concatenate([a, silence(1.0)]), src="en", tgt="ja", eng=engine)

    p, out = asyncio.run(go())
    segs = [m for m in out if m["type"] == "segment"]
    text = " ".join(s["original"] for s in segs).lower()
    assert "tea house" in text and "kyoto" in text and "green tea" in text
    assert all(s["translation"] for s in segs)
    assert any("京都" in s["translation"] for s in segs)
    assert segs[0]["start"] < 0.3 and segs[-1]["end"] > 8.0


def test_auto_detect_uses_the_detected_language():
    class Detecting(FakeEngine):
        def transcribe(self, audio, lang, prompt, beam):
            self.calls.append(("asr", lang))
            return "bonjour", "fr"

    eng = Detecting()

    async def go():
        out = []

        async def emit(m):
            out.append(m)

        p = StreamingPipeline(emit, "en", "ja", eng)
        p.auto_detect = True
        for f in frames(np.concatenate([tone(1.0), silence(1.0)])):
            await p.feed(f)
            if p.task:
                await p.task
        return out

    seg = [m for m in asyncio.run(go()) if m["type"] == "segment"][0]
    assert seg["source_lang"] == "fr" and seg["detected_lang"] == "fr"
    assert all(c[1] is None for c in eng.calls if c[0] == "asr")  # no forced language
    assert ("mt", "fr", "ja") in eng.calls

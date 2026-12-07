"""Stage 3 speech pipeline: Silero VAD → faster-whisper (large-v3-turbo) → NLLB-200 (CTranslate2).

One engine per process holds the models; all model work runs on a single worker thread (one GPU),
so sessions never block the event loop and never fight over GPU memory. Each live session has a
StreamingPipeline that buffers its 16 kHz audio, finds speech with the VAD and emits:

  {"type":"partial","text": "...", "start": s}                         while someone is speaking
  {"type":"segment","id": "...","start": s,"end": s,"original": "...",
   "translation": "...", "source_lang": "ja","target_lang": "en"}    when a phrase is finished

Times are seconds of audio received in this session ("stream time"); the client maps them to
the video's own clock. Audio is processed in memory and dropped; nothing is written to disk.
"""

from __future__ import annotations

import asyncio
import logging
import os
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable

import numpy as np

from .config import settings

log = logging.getLogger("live-translate.speech")

SAMPLE_RATE = 16000

# App language code → (Whisper code, NLLB code)
LANGS: dict[str, tuple[str, str]] = {
    "en": ("en", "eng_Latn"),
    "ja": ("ja", "jpn_Jpan"),
    "fil": ("tl", "tgl_Latn"),
    "zh": ("zh", "zho_Hans"),
    "ko": ("ko", "kor_Hang"),
    "fr": ("fr", "fra_Latn"),
    "es": ("es", "spa_Latn"),
    "de": ("de", "deu_Latn"),
    "pt": ("pt", "por_Latn"),
    "it": ("it", "ita_Latn"),
    "vi": ("vi", "vie_Latn"),
    "ru": ("ru", "rus_Cyrl"),
    # Classroom only for now (the Live Translate app's language list doesn't offer it yet).
    "ar": ("ar", "arb_Arab"),
}
WHISPER_TO_APP = {w: app for app, (w, _) in LANGS.items()}

SPEECH_DIR = lambda: settings.models_dir / "speech" / "large-v3-turbo"  # noqa: E731
TRANSLATION_DIR = lambda: settings.models_dir / "translation" / "nllb-200-600m"  # noqa: E731


def _complete(d: Path, required: tuple[str, ...]) -> bool:
    return d.is_dir() and all((d / f).is_file() and (d / f).stat().st_size > 0 for f in required)


def speech_model_present() -> bool:
    return _complete(SPEECH_DIR(), ("model.bin", "config.json", "tokenizer.json"))


def translation_model_present() -> bool:
    return _complete(TRANSLATION_DIR(), ("model.bin", "sentencepiece.bpe.model"))


def _add_cuda_dll_dirs() -> None:
    """Windows: make pip-installed NVIDIA libraries (cuBLAS etc.) findable by CTranslate2."""
    if sys.platform != "win32":
        return
    base = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia"
    if base.is_dir():
        for sub in base.iterdir():
            bin_dir = sub / "bin"
            if bin_dir.is_dir():
                os.add_dll_directory(str(bin_dir))
                os.environ["PATH"] = f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}"


@dataclass
class EngineStatus:
    state: str  # "not_installed" | "loading" | "ready" | "error"
    device: str | None = None
    message: str | None = None


class Engine:
    """Loads models once and runs all inference on one worker thread."""

    def __init__(self) -> None:
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="speech")
        self._lock = threading.Lock()
        self.whisper: Any = None
        self.translator: Any = None
        self.sp: Any = None
        self.status = EngineStatus("not_installed")
        self._loading: asyncio.Future | None = None

    # ---------- loading ----------
    def _load(self) -> None:
        with self._lock:
            if self.whisper is not None:
                return
            if not speech_model_present():
                self.status = EngineStatus("not_installed", message="The speech model isn't installed")
                return
            self.status = EngineStatus("loading")
            _add_cuda_dll_dirs()
            import ctranslate2
            from faster_whisper import WhisperModel

            device = "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
            whisper_type = "int8_float16" if device == "cuda" else "int8"
            try:
                whisper = WhisperModel(str(SPEECH_DIR()), device=device, compute_type=whisper_type)
                # A tiny real run, so a missing GPU library fails here and not mid-session.
                list(whisper.transcribe(np.zeros(SAMPLE_RATE, dtype=np.float32), language="en", beam_size=1)[0])
            except Exception as exc:  # noqa: BLE001 - fall back to CPU if the GPU path is broken
                if device != "cuda":
                    raise
                log.warning("GPU speech recognition failed (%s); using the CPU instead", exc)
                device, whisper_type = "cpu", "int8"
                whisper = WhisperModel(str(SPEECH_DIR()), device="cpu", compute_type="int8", cpu_threads=max(2, (os.cpu_count() or 4) - 2))
            translator = sp = None
            if translation_model_present():
                import sentencepiece

                translator = ctranslate2.Translator(str(TRANSLATION_DIR()), device=device, compute_type="int8_float16" if device == "cuda" else "int8")
                sp = sentencepiece.SentencePieceProcessor(model_file=str(TRANSLATION_DIR() / "sentencepiece.bpe.model"))
            self.whisper, self.translator, self.sp = whisper, translator, sp
            self.status = EngineStatus("ready", device=device, message=None if translator else "The translation model isn't installed")
            log.info("Speech engine ready on %s (translation %s)", device, "on" if translator else "off")

    async def ensure_loaded(self) -> EngineStatus:
        if self.whisper is not None:
            return self.status
        if not speech_model_present():
            self.status = EngineStatus("not_installed", message="The speech model isn't installed")
            return self.status
        loop = asyncio.get_running_loop()
        if self._loading is None or self._loading.done():
            self._loading = loop.run_in_executor(self.executor, self._load)
        try:
            await asyncio.shield(self._loading)
        except Exception as exc:  # noqa: BLE001
            log.exception("Speech engine failed to load")
            self.status = EngineStatus("error", message=f"The speech engine couldn't start: {exc}"[:300])
        return self.status

    def unload(self) -> None:
        """Frees the models (before they're removed or replaced). They reload on next use."""
        with self._lock:
            self.whisper = self.translator = self.sp = None
            self.status = EngineStatus("not_installed" if not speech_model_present() else "unloaded")

    # ---------- inference (worker thread) ----------
    def transcribe(self, audio: np.ndarray, lang: str | None, prompt: str | None, beam: int) -> tuple[str, str | None]:
        """Returns (text, detected app language code)."""
        segments, info = self.whisper.transcribe(
            audio,
            language=LANGS[lang][0] if lang in LANGS else None,
            beam_size=beam,
            condition_on_previous_text=False,
            initial_prompt=prompt or None,
            vad_filter=False,
            without_timestamps=True,
            temperature=0.0,
        )
        parts = []
        for s in segments:
            # Whisper invents text over music/silence; drop pieces it isn't confident are speech.
            if s.no_speech_prob > 0.6 and s.avg_logprob < -0.8:
                continue
            if s.compression_ratio > 2.6:
                continue
            parts.append(s.text.strip())
        return " ".join(p for p in parts if p).strip(), WHISPER_TO_APP.get(info.language)

    def translate(self, text: str, src: str, tgt: str) -> str:
        if not text or src == tgt or self.translator is None or src not in LANGS or tgt not in LANGS:
            return text if src == tgt else ""
        tokens = self.sp.encode(text, out_type=str)[:400]
        result = self.translator.translate_batch(
            [[LANGS[src][1], *tokens, "</s>"]],
            target_prefix=[[LANGS[tgt][1]]],
            beam_size=4,
            max_decoding_length=300,
            repetition_penalty=1.1,
        )
        out = result[0].hypotheses[0]
        if out and out[0] == LANGS[tgt][1]:
            out = out[1:]
        return self.sp.decode(out).strip()

    def vad(self, audio: np.ndarray) -> list[tuple[float, float]]:
        """Speech regions (seconds) in `audio`, using the Silero model bundled with faster-whisper."""
        from faster_whisper.vad import VadOptions, get_speech_timestamps

        opts = VadOptions(threshold=0.5, min_speech_duration_ms=200, min_silence_duration_ms=250, speech_pad_ms=100)
        return [(t["start"] / SAMPLE_RATE, t["end"] / SAMPLE_RATE) for t in get_speech_timestamps(audio, opts)]

    async def run(self, fn: Callable[..., Any], *args: Any) -> Any:
        return await asyncio.get_running_loop().run_in_executor(self.executor, fn, *args)


engine = Engine()

Emit = Callable[[dict[str, Any]], Awaitable[None]]

# Tuning (seconds)
PROCESS_EVERY = 0.3      # how often buffered audio is examined
END_SILENCE = 0.45       # silence after speech that ends a phrase
SOFT_PHRASE = 3.5        # past this, a phrase ends at the next short pause (between sentences)
MAX_PHRASE = 8.0         # phrases longer than this are cut even without a pause
PARTIAL_EVERY = 0.9      # live (translated) words cadence while someone speaks
MIN_PARTIAL = 0.6        # don't send partials for very short speech
KEEP_SILENCE = 1.0       # audio kept before speech starts (context)
MAX_BUFFER = 30.0


class StreamingPipeline:
    """Per-session streaming: buffers audio, finds phrases, transcribes and translates them."""

    installed = True

    def __init__(self, emit: Emit, source_lang: str, target_lang: str, eng: Engine | None = None) -> None:
        self.emit = emit
        self.source_lang = source_lang
        self.target_lang = target_lang
        # When on, Whisper detects the spoken language per phrase; source_lang is only a hint.
        self.auto_detect = False
        self.engine = eng or engine
        self.buf = np.zeros(0, dtype=np.float32)
        self.buf_start = 0.0  # stream time of buf[0]
        self.received = 0.0
        self.last_processed = 0.0
        self.last_partial = 0.0
        self.prev_text = ""
        self.last_partial_text = ""
        self.last_partial_tr = ""
        self.busy = False
        self.closed = False
        self.task: asyncio.Task | None = None
        self.segments = 0
        self.latency: list[float] = []

    def set_langs(self, source: str | None = None, target: str | None = None) -> None:
        if source:
            self.source_lang = source
        if target:
            self.target_lang = target

    async def feed(self, pcm: bytes) -> None:
        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
        self.buf = np.concatenate([self.buf, samples])
        self.received += len(samples) / SAMPLE_RATE
        if not self.busy and self.received - self.last_processed >= PROCESS_EVERY:
            self.busy = True
            self.last_processed = self.received
            self.task = asyncio.create_task(self._process_safe())

    async def flush(self) -> None:
        """Finish whatever phrase is in progress (session paused or ended)."""
        if self.task:
            await asyncio.gather(self.task, return_exceptions=True)
        if self.closed or self.engine.whisper is None or len(self.buf) < SAMPLE_RATE * 0.3:
            return
        self.busy = True
        try:
            regions = await self.engine.run(self.engine.vad, self.buf)
            if regions:
                await self._finalize(regions[0][0], regions[-1][1])
        finally:
            self.busy = False

    async def close(self) -> None:
        self.closed = True
        if self.task:
            self.task.cancel()
        self.buf = np.zeros(0, dtype=np.float32)

    async def _process_safe(self) -> None:
        try:
            await self._process()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            log.exception("speech pipeline error")
            await self.emit({"type": "error", "message": f"Speech processing failed: {exc}"[:200]})
        finally:
            self.busy = False

    async def _process(self) -> None:
        if self.closed or self.engine.whisper is None:
            return
        buf_len = len(self.buf) / SAMPLE_RATE
        regions = await self.engine.run(self.engine.vad, self.buf)
        if not regions:
            # Only silence/music: keep a little context, drop the rest.
            if buf_len > KEEP_SILENCE:
                self._cut(buf_len - KEEP_SILENCE)
            return
        first, last = regions[0][0], regions[-1][1]
        speech_open = buf_len - last < END_SILENCE
        if not speech_open:
            await self._finalize(first, last)
            return
        if last - first >= SOFT_PHRASE:
            # Continuous speech: end the phrase at the latest pause inside it (usually a sentence
            # break), so its translation shows now instead of when the speaker finally stops.
            pauses = [regions[i][1] for i in range(len(regions) - 1) if regions[i][1] - first >= 1.5]
            if pauses:
                await self._finalize(first, pauses[-1])
                return
            if last - first >= MAX_PHRASE:
                await self._finalize(first, first + MAX_PHRASE)
                return
        if last - first >= MIN_PARTIAL and self.received - self.last_partial >= PARTIAL_EVERY:
            self.last_partial = self.received
            audio = self.buf[int(first * SAMPLE_RATE) :]
            text, detected = await self.engine.run(self.engine.transcribe, audio, None if self.auto_detect else self.source_lang, self.prev_text, 1)
            if text and not self.closed:
                # Translate the words so far too: the viewer reads the meaning while it's being said.
                if text != self.last_partial_text:
                    src = detected if self.auto_detect and detected in LANGS else self.source_lang
                    self.last_partial_tr = await self.engine.run(self.engine.translate, text, src, self.target_lang)
                    self.last_partial_text = text
                if not self.closed:
                    await self.emit({"type": "partial", "text": text, "translation": self.last_partial_tr, "start": round(self.buf_start + first, 2)})
        if buf_len > MAX_BUFFER:
            self._cut(max(0.0, first - KEEP_SILENCE))

    async def _finalize(self, start: float, end: float) -> None:
        t0 = time.monotonic()
        s = max(0.0, start - 0.1)
        e = min(len(self.buf) / SAMPLE_RATE, end + 0.15)
        audio = self.buf[int(s * SAMPLE_RATE) : int(e * SAMPLE_RATE)]
        abs_start, abs_end = self.buf_start + start, self.buf_start + end
        self._cut(e)
        self.last_partial = self.received - PARTIAL_EVERY / 2
        self.last_partial_text = self.last_partial_tr = ""
        if len(audio) < SAMPLE_RATE * 0.25:
            return
        src, tgt = self.source_lang, self.target_lang
        text, detected = await self.engine.run(self.engine.transcribe, audio, None if self.auto_detect else src, self.prev_text[-200:], 5)
        if self.auto_detect and detected in LANGS:
            src = detected
        if not text or self.closed:
            await self.emit({"type": "partial", "text": "", "start": round(abs_start, 2)})
            return
        self.prev_text = text
        translation = await self.engine.run(self.engine.translate, text, src, tgt)
        self.segments += 1
        self.latency.append(time.monotonic() - t0)
        self.latency = self.latency[-20:]
        await self.emit(
            {
                "type": "segment",
                "id": uuid.uuid4().hex[:12],
                "start": round(abs_start, 2),
                "end": round(abs_end, 2),
                "original": text,
                "translation": translation,
                "source_lang": src,
                "detected_lang": detected,
                "target_lang": tgt,
                "processing_ms": round((time.monotonic() - t0) * 1000),
            }
        )

    def _cut(self, upto: float) -> None:
        n = int(upto * SAMPLE_RATE)
        if n <= 0:
            return
        self.buf = self.buf[n:]
        self.buf_start += n / SAMPLE_RATE

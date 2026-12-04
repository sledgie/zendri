"""In-process coordination for live sessions (one process serves the family; no Redis needed).

- Tracks WebSocket connections per translation session and fans out events to them.
- Counts received audio and reports processing status.
- Hands audio frames to the session's speech pipeline: app.speech.StreamingPipeline (VAD +
  faster-whisper + NLLB) when the models are installed, otherwise MeasuringPipeline, which only
  counts the audio. Nothing is written to disk either way.
"""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass, field
from typing import Any, Protocol

from fastapi import WebSocket


class SpeechPipeline(Protocol):
    """Receives 16 kHz mono PCM16 frames for one session. Emits events through `emit`."""

    installed: bool

    async def feed(self, pcm: bytes) -> None: ...
    async def flush(self) -> None: ...
    async def close(self) -> None: ...
    def set_langs(self, source: str | None = None, target: str | None = None) -> None: ...


class MeasuringPipeline:
    """Stage 2: no speech engine. Counts audio so clients can see it arrives; keeps nothing."""

    installed = False
    auto_detect = False

    def __init__(self) -> None:
        self.bytes = 0
        self.frames = 0

    async def feed(self, pcm: bytes) -> None:
        self.bytes += len(pcm)
        self.frames += 1

    async def flush(self) -> None:
        return None

    async def close(self) -> None:
        self.bytes = 0

    def set_langs(self, source: str | None = None, target: str | None = None) -> None:
        return None


def pipeline_factory() -> SpeechPipeline:
    return MeasuringPipeline()


@dataclass
class LiveSession:
    session_id: str
    user_id: str
    sockets: set[WebSocket] = field(default_factory=set)
    pipeline: SpeechPipeline = field(default_factory=pipeline_factory)
    received_bytes: int = 0
    frames: int = 0
    audio_format: dict[str, Any] | None = None
    source_state: str = "idle"
    last_report: float = 0.0
    last_seen: float = field(default_factory=time.monotonic)
    token: str = ""


class Hub:
    def __init__(self) -> None:
        self.sessions: dict[str, LiveSession] = {}
        self.browser_seen: dict[str, float] = {}  # browser session id -> last activity (monotonic)
        self._lock = asyncio.Lock()

    async def join(self, session_id: str, user_id: str, ws: WebSocket, token: str) -> LiveSession:
        async with self._lock:
            live = self.sessions.get(session_id)
            if live is None:
                live = LiveSession(session_id=session_id, user_id=user_id)
                self.sessions[session_id] = live
            live.sockets.add(ws)
            live.last_seen = time.monotonic()
            live.token = token
            return live

    async def leave(self, session_id: str, ws: WebSocket) -> None:
        async with self._lock:
            live = self.sessions.get(session_id)
            if not live:
                return
            live.sockets.discard(ws)
            live.last_seen = time.monotonic()

    async def drop(self, session_id: str) -> None:
        async with self._lock:
            live = self.sessions.pop(session_id, None)
        if live:
            await live.pipeline.close()
            for ws in list(live.sockets):
                try:
                    await ws.close(code=1000, reason="session ended")
                except RuntimeError:
                    pass

    async def broadcast(self, session_id: str, message: dict[str, Any]) -> None:
        live = self.sessions.get(session_id)
        if not live:
            return
        for ws in list(live.sockets):
            try:
                await ws.send_json(message)
            except (RuntimeError, ConnectionError):
                live.sockets.discard(ws)

    def active_translation_sessions(self) -> int:
        return sum(1 for s in self.sessions.values() if s.sockets)

    def connected_clients(self) -> int:
        return sum(len(s.sockets) for s in self.sessions.values())

    def touch_browser(self, browser_session_id: str) -> None:
        self.browser_seen[browser_session_id] = time.monotonic()

    def forget_browser(self, browser_session_id: str) -> None:
        self.browser_seen.pop(browser_session_id, None)

    def active_browser_sessions(self, window: float = 180.0) -> int:
        cutoff = time.monotonic() - window
        for k in [k for k, t in self.browser_seen.items() if t < cutoff]:
            del self.browser_seen[k]
        return len(self.browser_seen)


hub = Hub()

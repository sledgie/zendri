"""WebSocket /ws/translations/{session_id}

Protocol (JSON text frames unless noted):
  client → {"type":"auth","token":"<supabase access token>"}     must be first, within 10 s
  server → {"type":"ready","session":{...},"speech_engine":"not_installed"|"ready"}
  client → {"type":"audio_format","format":"pcm_s16le","sample_rate":16000,"channels":1,"frame_ms":100,"source_kind":"..."}
  client → binary frames: 16 kHz mono PCM16 little-endian (≤ 64 KB each)
  client → {"type":"source_status","state":"running"|"paused"|"stopped","message":...}
  client → {"type":"ping"}                                        server → {"type":"pong"}
  server → {"type":"processing","received_seconds":12.3,"frames":123,"speech_engine":"not_installed"}  (≈ 1/s)
  server → {"type":"session","session":{...}}                    after any status change
  server → {"type":"error","message":"..."}
Close codes: 4400 bad message, 4401 auth failed, 4403 not allowed, 4404 unknown session, 4408 auth timeout.
Audio is only measured in Stage 2; it is never written to disk or the database.
"""

from __future__ import annotations

import asyncio
import json
import time

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from ..auth import verify_token
from ..config import settings
from ..hub import hub
from ..languages import speech_engine_installed
from ..schemas import TranslationSession, TranslationSessionPatch
from ..store import get_store
from .translations import apply_patch

router = APIRouter()

MAX_FRAME = 64 * 1024
BYTES_PER_SECOND = 16000 * 2


def _origin_ok(ws: WebSocket) -> bool:
    origin = ws.headers.get("origin")
    # Native clients send no Origin; browsers must come from an allowed origin.
    return origin is None or origin in settings.allowed_origins or origin == "null" and "null" in settings.allowed_origins


@router.websocket("/ws/translations/{session_id}")
async def translation_socket(ws: WebSocket, session_id: str) -> None:
    if not _origin_ok(ws):
        await ws.close(code=4403, reason="origin not allowed")
        return
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_text(), timeout=10)
        msg = json.loads(first)
        if msg.get("type") != "auth" or not isinstance(msg.get("token"), str):
            raise ValueError
    except asyncio.TimeoutError:
        await ws.close(code=4408, reason="auth timeout")
        return
    except (ValueError, KeyError, WebSocketDisconnect, RuntimeError):
        await _close(ws, 4401, "auth required")
        return
    try:
        user = await verify_token(msg["token"])
    except HTTPException:
        await ws.close(code=4401, reason="invalid token")
        return

    store = get_store()
    try:
        row = await store.get(user, "lt_translation_sessions", session_id)
    except HTTPException:
        row = None
    if not row:  # missing, or another user's (RLS hides it)
        await ws.close(code=4404, reason="unknown session")
        return
    if row["status"] in ("ended", "failed"):
        await ws.close(code=4404, reason="session ended")
        return

    live = await hub.join(session_id, user.id, ws, msg["token"])
    engine = "ready" if speech_engine_installed() else "not_installed"
    await ws.send_json({"type": "ready", "session": TranslationSession.model_validate(row).model_dump(mode="json"), "speech_engine": engine})
    try:
        while True:
            event = await ws.receive()
            if event["type"] == "websocket.disconnect":
                break
            data = event.get("bytes")
            if data is not None:
                if len(data) > MAX_FRAME or len(data) % 2:
                    await ws.send_json({"type": "error", "message": "Audio frames must be 16-bit PCM, at most 64 KB"})
                    continue
                if live.source_state == "paused":
                    continue
                live.received_bytes += len(data)
                live.frames += 1
                await live.pipeline.feed(data)
                now = time.monotonic()
                if now - live.last_report >= 1.0:
                    live.last_report = now
                    await ws.send_json(
                        {"type": "processing", "received_seconds": round(live.received_bytes / BYTES_PER_SECOND, 2), "frames": live.frames, "speech_engine": engine}
                    )
                continue
            text = event.get("text")
            if text is None:
                continue
            try:
                m = json.loads(text)
                kind = m.get("type")
            except (ValueError, AttributeError):
                await ws.send_json({"type": "error", "message": "Messages must be JSON"})
                continue
            if kind == "ping":
                await ws.send_json({"type": "pong"})
            elif kind == "audio_format":
                if m.get("sample_rate") != 16000 or m.get("channels") != 1 or (m.get("format") or m.get("encoding")) != "pcm_s16le":
                    await ws.send_json({"type": "error", "message": "Only 16 kHz mono pcm_s16le audio is accepted"})
                else:
                    live.audio_format = {"sample_rate": 16000, "channels": 1, "encoding": "pcm_s16le"}
            elif kind == "source_status":
                state = m.get("state")
                if state in ("running", "paused", "stopped", "idle"):
                    live.source_state = state
            else:
                await ws.send_json({"type": "error", "message": f"Unknown message type: {kind}"})
    except WebSocketDisconnect:
        pass
    finally:
        await hub.leave(session_id, ws)
        asyncio.get_running_loop().create_task(_end_if_orphaned(session_id, user))


async def _close(ws: WebSocket, code: int, reason: str) -> None:
    try:
        await ws.close(code=code, reason=reason)
    except RuntimeError:
        pass


async def _end_if_orphaned(session_id: str, user) -> None:  # noqa: ANN001
    """If no client reconnects within the grace period, end the session so it doesn't stay 'active'."""
    await asyncio.sleep(settings.orphan_grace_seconds)
    live = hub.sessions.get(session_id)
    if live and live.sockets:
        return
    store = get_store()
    try:
        row = await store.get(user, "lt_translation_sessions", session_id)
        if row and row["status"] not in ("ended", "failed"):
            await apply_patch(user, store, session_id, TranslationSessionPatch(status="ended"))
    except HTTPException:
        pass  # token expired or DB unreachable; the client ends it on its next start
    await hub.drop(session_id)

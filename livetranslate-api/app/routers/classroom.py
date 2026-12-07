"""Classroom mode routes (see app/classroom.py for the ticket).

WebSocket /ws/classroom: the presenter's live captions.
  client → {"type":"auth","ticket":"<captions ticket>","spoken":"auto"|"en"|…,"target":"ja"|…}   first, within 10 s
  server → {"type":"ready","speech_engine":"ready"|"not_installed"|"error","engine_device":…,"engine_message":…}
  client → binary frames: 16 kHz mono PCM16 little-endian (≤ 64 KB each)
  client → {"type":"options","spoken":…,"target":…}       change languages without reconnecting
  client → {"type":"source_status","state":"running"|"paused"}   paused = presenter muted (finishes the phrase)
  client → {"type":"ping"}                                  server → {"type":"pong"}
  server → {"type":"partial",…} / {"type":"segment",…}      as in /ws/translations
  server → {"type":"error","message":…}
Close codes: 4401 ticket, 4403 origin or classroom mode off, 4408 auth timeout, 4409 replaced by a newer connection.
One connection per classroom session: a newer one (page reload, reconnect) replaces the older.

POST /api/classroom/translate  (Authorization: Bearer <chat ticket>)
  {"texts":["…"],"target":"ja","hint":"en"|null}  →  {"translations":[{"text":"…","source_lang":"en"|null}]}
  A text already in the target language, or with nothing to translate, comes back unchanged.
"""

from __future__ import annotations

import asyncio
import json
from collections import OrderedDict

from fastapi import APIRouter, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from ..classroom import TicketError, classroom_enabled, classroom_origin_ok, guess_language, verify_ticket
from ..speech import LANGS, StreamingPipeline, engine

router = APIRouter()

MAX_FRAME = 64 * 1024
_captions: dict[str, WebSocket] = {}


def _lang(value: object, *, allow_auto: bool = False) -> str | None:
    if allow_auto and value == "auto":
        return "auto"
    return value if isinstance(value, str) and value in LANGS else None


@router.websocket("/ws/classroom")
async def classroom_captions(ws: WebSocket) -> None:
    if not classroom_enabled() or not classroom_origin_ok(ws.headers.get("origin")):
        await ws.close(code=4403, reason="not allowed")
        return
    await ws.accept()
    try:
        msg = json.loads(await asyncio.wait_for(ws.receive_text(), timeout=10))
        if not isinstance(msg, dict) or msg.get("type") != "auth":
            raise ValueError
        ticket = verify_ticket(msg.get("ticket"), "captions")
    except asyncio.TimeoutError:
        await _close(ws, 4408, "auth timeout")
        return
    except TicketError as exc:
        await _close(ws, 4401, str(exc)[:100])
        return
    except (ValueError, KeyError, WebSocketDisconnect, RuntimeError):
        await _close(ws, 4401, "auth required")
        return

    spoken = _lang(msg.get("spoken"), allow_auto=True) or "auto"
    target = _lang(msg.get("target")) or "en"

    previous = _captions.get(ticket.session_id)
    _captions[ticket.session_id] = ws
    if previous is not None:
        await _close(previous, 4409, "replaced by a newer connection")

    async def emit(m: dict) -> None:
        try:
            await ws.send_json(m)
        except (RuntimeError, ConnectionError):
            pass

    st = await engine.ensure_loaded()
    state = st.state if st.state in ("ready", "error") else "not_installed"
    pipeline: StreamingPipeline | None = None
    if state == "ready":
        pipeline = StreamingPipeline(emit, "en" if spoken == "auto" else spoken, target, engine)
        pipeline.auto_detect = spoken == "auto"
    await ws.send_json({"type": "ready", "speech_engine": state, "engine_device": st.device, "engine_message": st.message})
    paused = False
    try:
        while True:
            event = await ws.receive()
            if event["type"] == "websocket.disconnect":
                break
            data = event.get("bytes")
            if data is not None:
                if len(data) > MAX_FRAME or len(data) % 2:
                    await emit({"type": "error", "message": "Audio frames must be 16-bit PCM, at most 64 KB"})
                elif pipeline and not paused:
                    await pipeline.feed(data)
                continue
            try:
                m = json.loads(event.get("text") or "")
                kind = m.get("type")
            except (ValueError, AttributeError):
                await emit({"type": "error", "message": "Messages must be JSON"})
                continue
            if kind == "ping":
                await emit({"type": "pong"})
            elif kind == "options":
                new_spoken = _lang(m.get("spoken"), allow_auto=True)
                new_target = _lang(m.get("target"))
                if pipeline and new_spoken:
                    pipeline.auto_detect = new_spoken == "auto"
                    pipeline.set_langs(source=None if new_spoken == "auto" else new_spoken)
                if pipeline and new_target:
                    pipeline.set_langs(target=new_target)
            elif kind == "source_status":
                paused = m.get("state") in ("paused", "stopped")
                if paused and pipeline:
                    await pipeline.flush()  # finish the phrase in progress
            else:
                await emit({"type": "error", "message": f"Unknown message type: {kind}"})
    except WebSocketDisconnect:
        pass
    finally:
        if _captions.get(ticket.session_id) is ws:
            del _captions[ticket.session_id]
        if pipeline:
            await pipeline.close()


async def _close(ws: WebSocket, code: int, reason: str) -> None:
    try:
        await ws.close(code=code, reason=reason)
    except RuntimeError:
        pass


# ---------- chat ----------


class TranslateBody(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=20)
    target: str
    hint: str | None = None


# Same text, same languages → one computation, even when asked for at the same moment.
_cache: "OrderedDict[tuple[str, str, str], asyncio.Future[str]]" = OrderedDict()
_CACHE_MAX = 2000


async def _translate_cached(text: str, src: str, tgt: str) -> str:
    key = (text, src, tgt)
    fut = _cache.get(key)
    if fut is None or (fut.done() and fut.exception() is not None):
        fut = asyncio.ensure_future(engine.run(engine.translate, text, src, tgt))
        _cache[key] = fut
        while len(_cache) > _CACHE_MAX:
            _cache.popitem(last=False)
    else:
        _cache.move_to_end(key)
    return await asyncio.shield(fut)


@router.post("/api/classroom/translate")
async def classroom_translate(body: TranslateBody, request: Request, authorization: str = Header(default="")) -> dict:
    if not classroom_enabled():
        raise HTTPException(403, "Classroom mode is off on this translator")
    if not classroom_origin_ok(request.headers.get("origin")):
        raise HTTPException(403, "Origin not allowed")
    try:
        verify_ticket(authorization[7:].strip() if authorization.lower().startswith("bearer ") else "", "chat")
    except TicketError as exc:
        raise HTTPException(401, str(exc)) from None
    target = _lang(body.target)
    if not target:
        raise HTTPException(422, f"target must be one of: {', '.join(LANGS)}")
    hint = _lang(body.hint)
    if any(len(t) > 2000 for t in body.texts):
        raise HTTPException(422, "Each text must be at most 2000 characters")
    st = await engine.ensure_loaded()
    if st.state != "ready" or engine.translator is None:
        raise HTTPException(503, st.message or "The translation model isn't ready")
    out = []
    for text in body.texts:
        src = guess_language(text, hint)
        if not text.strip() or src is None or src == target:
            out.append({"text": text, "source_lang": src})
            continue
        try:
            out.append({"text": await _translate_cached(text.strip(), src, target) or text, "source_lang": src})
        except Exception:  # noqa: BLE001 - one bad message shouldn't fail the batch
            out.append({"text": text, "source_lang": src})
    return {"translations": out}

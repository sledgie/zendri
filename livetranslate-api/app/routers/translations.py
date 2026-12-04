from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from ..auth import User, current_user
from ..hub import hub
from ..languages import CODES, list_languages
from ..schemas import TRANSITIONS, HistoryItem, Language, TranslationSession, TranslationSessionCreate, TranslationSessionPatch
from ..store import Store, get_store, now_iso

router = APIRouter(tags=["translations"])
T = "lt_translation_sessions"


def _check_langs(*codes: str | None) -> None:
    for c in codes:
        if c is not None and c not in CODES:
            raise HTTPException(422, f"Unsupported language: {c}")


@router.get("/api/languages", response_model=list[Language])
async def languages() -> list[dict]:
    return list_languages()


@router.post("/api/translations/sessions", response_model=TranslationSession, status_code=201)
async def create_session(body: TranslationSessionCreate, user: User = Depends(current_user), store: Store = Depends(get_store)):
    _check_langs(body.original_lang, body.target_lang)
    return await store.insert(user, T, {**body.model_dump(), "status": "created"})


@router.get("/api/translations/sessions", response_model=list[TranslationSession])
async def list_sessions(active: bool = False, user: User = Depends(current_user), store: Store = Depends(get_store)):
    filters = {"status": "in.(created,starting,active,paused)"} if active else None
    return await store.list(user, T, filters=filters, order="created_at.desc", limit=100)


@router.get("/api/translations/sessions/{session_id}", response_model=TranslationSession)
async def get_session(session_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    row = await store.get(user, T, str(session_id))
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Translation session not found")
    return row


async def apply_patch(user: User, store: Store, session_id: str, body: TranslationSessionPatch) -> dict:
    """Validates the status change, writes it, records history on end, and tells connected clients."""
    row = await store.get(user, T, session_id)
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Translation session not found")
    _check_langs(body.original_lang, body.target_lang)
    patch = body.model_dump(exclude_none=True)
    new_status = patch.get("status")
    if new_status and new_status != row["status"]:
        if new_status not in TRANSITIONS[row["status"]]:
            raise HTTPException(status.HTTP_409_CONFLICT, f"Can't change a session from {row['status']} to {new_status}")
        if new_status == "active" and not row.get("started_at"):
            patch["started_at"] = now_iso()
        if new_status in ("ended", "failed"):
            patch["ended_at"] = now_iso()
    elif new_status:
        patch.pop("status")  # same status: no-op
    elif row["status"] in ("ended", "failed") and patch:
        raise HTTPException(status.HTTP_409_CONFLICT, "This session has ended")
    if not patch:
        return row
    updated = await store.update(user, T, session_id, patch)
    if not updated:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Translation session not found")
    if new_status in ("ended", "failed") and new_status != row["status"]:
        await _record_history(user, store, updated)
        await hub.broadcast(session_id, {"type": "session", "session": TranslationSession.model_validate(updated).model_dump(mode="json")})
        await hub.drop(session_id)
    else:
        live = hub.sessions.get(session_id)
        if live:
            live.pipeline.set_langs(patch.get("original_lang"), patch.get("target_lang"))
        await hub.broadcast(session_id, {"type": "session", "session": TranslationSession.model_validate(updated).model_dump(mode="json")})
    return updated


def _segments(session_id: str) -> int:
    live = hub.sessions.get(session_id)
    return getattr(live.pipeline, "segments", 0) if live else 0


async def _record_history(user: User, store: Store, s: dict) -> None:
    if not s.get("started_at"):
        return  # never got going: nothing to remember
    start = datetime.fromisoformat(str(s["started_at"]).replace("Z", "+00:00"))
    end = datetime.fromisoformat(str(s["ended_at"]).replace("Z", "+00:00"))
    try:
        await store.insert(
            user,
            "lt_translation_history",
            {
                "session_id": s["id"],
                "video_title": s.get("source_title") or "",
                "source_type": s["source_type"],
                "original_lang": s["original_lang"],
                "target_lang": s["target_lang"],
                "duration_sec": max(0.0, (end - start).total_seconds()),
                "status": "failed" if s["status"] == "failed" else "completed" if _segments(s["id"]) else "stopped",
            },
        )
    except HTTPException as exc:
        if exc.status_code != status.HTTP_409_CONFLICT:
            raise


@router.patch("/api/translations/sessions/{session_id}", response_model=TranslationSession)
async def patch_session(session_id: UUID, body: TranslationSessionPatch, user: User = Depends(current_user), store: Store = Depends(get_store)):
    return await apply_patch(user, store, str(session_id), body)


@router.get("/api/translations/history", response_model=list[HistoryItem])
async def history(user: User = Depends(current_user), store: Store = Depends(get_store)):
    return await store.list(user, "lt_translation_history", order="created_at.desc", limit=200)


@router.delete("/api/translations/history/{item_id}", status_code=204)
async def delete_history(item_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    if not await store.delete(user, "lt_translation_history", str(item_id)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "History item not found")

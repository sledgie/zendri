from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status

from ..auth import User, current_user
from ..schemas import ServerVideo, Video, VideoRegister
from ..store import Store, get_store, now_iso

router = APIRouter(tags=["videos"])
T = "lt_videos"


@router.get("/api/videos", response_model=list[Video])
async def list_videos(user: User = Depends(current_user), store: Store = Depends(get_store)):
    """Videos this user has opened in Live Translate (local ones as opaque references only)."""
    return await store.list(user, T, order="last_opened_at.desc.nullslast", limit=200)


@router.get("/api/videos/server", response_model=list[ServerVideo])
async def server_videos(user: User = Depends(current_user), store: Store = Depends(get_store)):
    """Videos on the Family Cloud that this user may view (decided by the files table's RLS)."""
    return await store.server_videos(user)


@router.post("/api/videos/register", response_model=Video)
async def register(body: VideoRegister, user: User = Depends(current_user), store: Store = Depends(get_store)):
    """Record that a video was opened. Idempotent per (user, storage_ref): updates last_opened_at."""
    data = body.model_dump(mode="json")
    existing = await store.list(user, T, filters={"storage_ref": f"eq.{body.storage_ref}"}, limit=1)
    patch = {k: data[k] for k in ("file_name", "duration_sec", "size_bytes", "mime_type") if data[k] is not None}
    patch["last_opened_at"] = now_iso()
    if existing:
        row = await store.update(user, T, existing[0]["id"], patch)
        if row:
            return row
    return await store.insert(user, T, {**data, "last_opened_at": patch["last_opened_at"]})


@router.get("/api/videos/{video_id}", response_model=Video)
async def get_video(video_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    row = await store.get(user, T, str(video_id))
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Video not found")
    return row


@router.delete("/api/videos/{video_id}", status_code=204)
async def forget_video(video_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    """Removes only the record. The file itself is never touched."""
    if not await store.delete(user, T, str(video_id)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Video not found")
    return Response(status_code=204)

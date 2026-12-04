from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status

from ..auth import User, current_user
from ..hub import hub
from ..schemas import Bookmark, BookmarkCreate, BrowserSession, BrowserSessionCreate
from ..store import Store, get_store, now_iso

router = APIRouter(tags=["browser"])
T = "lt_browser_sessions"


@router.post("/api/browser/sessions", response_model=BrowserSession, status_code=201)
async def create_session(body: BrowserSessionCreate, user: User = Depends(current_user), store: Store = Depends(get_store)):
    row = await store.insert(user, T, body.model_dump())
    hub.touch_browser(str(row["id"]))
    return row


@router.get("/api/browser/sessions", response_model=list[BrowserSession])
async def list_sessions(user: User = Depends(current_user), store: Store = Depends(get_store)):
    return await store.list(user, T, filters={"status": "eq.active"}, order="last_activity_at.desc", limit=50)


@router.post("/api/browser/sessions/{session_id}/heartbeat", response_model=BrowserSession)
async def heartbeat(session_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    row = await store.update(user, T, str(session_id), {"last_activity_at": now_iso()})
    if not row or row["status"] != "active":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Browser session not found")
    hub.touch_browser(str(session_id))
    return row


@router.delete("/api/browser/sessions/{session_id}", status_code=204)
async def close_session(session_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    row = await store.update(user, T, str(session_id), {"status": "closed", "last_activity_at": now_iso()})
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Browser session not found")
    hub.forget_browser(str(session_id))
    return Response(status_code=204)


# Bookmarks belong to the user (shared by all their browser sessions).
@router.get("/api/browser/bookmarks", response_model=list[Bookmark])
async def list_bookmarks(user: User = Depends(current_user), store: Store = Depends(get_store)):
    return await store.list(user, "lt_bookmarks", order="created_at.desc", limit=500)


@router.post("/api/browser/bookmarks", response_model=Bookmark, status_code=201)
async def add_bookmark(body: BookmarkCreate, user: User = Depends(current_user), store: Store = Depends(get_store)):
    return await store.insert(user, "lt_bookmarks", body.model_dump())


@router.delete("/api/browser/bookmarks/{bookmark_id}", status_code=204)
async def remove_bookmark(bookmark_id: UUID, user: User = Depends(current_user), store: Store = Depends(get_store)):
    if not await store.delete(user, "lt_bookmarks", str(bookmark_id)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bookmark not found")
    return Response(status_code=204)

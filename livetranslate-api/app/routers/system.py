from __future__ import annotations

from fastapi import APIRouter, Depends

from .. import metrics
from ..auth import User, current_user
from ..config import settings
from ..hub import hub
from ..languages import speech_engine_installed
from ..schemas import DatabaseStatus, SpeechEngineStatus, SystemStatus
from ..store import Store, get_store

router = APIRouter(tags=["system"])


@router.get("/api/health")
async def health() -> dict:
    """Unauthenticated liveness check (reveals nothing about the machine)."""
    return {"ok": True, "service": "live-translate-api", "version": "0.2.0"}


@router.get("/api/system/status", response_model=SystemStatus)
async def system_status(user: User = Depends(current_user), store: Store = Depends(get_store)) -> SystemStatus:
    mem, used, total = metrics.memory()
    db_ok, db_note = await store.ping(user)
    installed = speech_engine_installed()
    return SystemStatus(
        host=settings.server_name or metrics.host_name(),
        cpu_percent=metrics.cpu_percent(),
        memory_percent=mem,
        memory_used_gb=used,
        memory_total_gb=total,
        gpu=metrics.gpu(),
        active_translation_sessions=hub.active_translation_sessions(),
        active_browser_sessions=hub.active_browser_sessions(),
        connected_clients=hub.connected_clients(),
        speech_engine=SpeechEngineStatus(
            installed=installed,
            note="Ready" if installed else "Speech recognition and translation models are not installed yet (Stage 3).",
        ),
        database=DatabaseStatus(ok=db_ok, note=db_note),
    )

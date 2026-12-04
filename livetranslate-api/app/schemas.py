"""Request/response models. Field rules mirror the database CHECK constraints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

SourceType = Literal["local", "server", "browser", "stream", "microphone"]
SessionStatus = Literal["created", "starting", "active", "paused", "ended", "failed"]
SubtitleMode = Literal["original", "translated", "dual", "side", "floating", "transcript"]
LangCode = str  # validated below

LANG_RE = r"^[a-z]{2,3}$"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# ───────────── Translation sessions ─────────────


class TranslationSessionCreate(Strict):
    source_type: SourceType
    source_id: str = Field(min_length=1, max_length=500)
    source_title: str = Field(default="", max_length=300)
    original_lang: str = Field(pattern=LANG_RE)
    target_lang: str = Field(pattern=LANG_RE)
    subtitle_mode: SubtitleMode = "dual"


class TranslationSessionPatch(Strict):
    status: Optional[SessionStatus] = None
    original_lang: Optional[str] = Field(default=None, pattern=LANG_RE)
    target_lang: Optional[str] = Field(default=None, pattern=LANG_RE)
    subtitle_mode: Optional[SubtitleMode] = None


class TranslationSession(BaseModel):
    id: UUID
    user_id: UUID
    source_type: SourceType
    source_id: str
    source_title: str
    original_lang: str
    target_lang: str
    subtitle_mode: str
    status: SessionStatus
    created_at: datetime
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None


# Which status changes are allowed.
TRANSITIONS: dict[str, set[str]] = {
    "created": {"starting", "active", "ended", "failed"},
    "starting": {"active", "ended", "failed"},
    "active": {"paused", "ended", "failed"},
    "paused": {"active", "ended", "failed"},
    "ended": set(),
    "failed": set(),
}

# ───────────── Browser sessions ─────────────


class BrowserSessionCreate(Strict):
    name: str = Field(default="Browser", min_length=1, max_length=120)
    device: Literal["desktop", "web"] = "web"


class BrowserSession(BaseModel):
    id: UUID
    user_id: UUID
    name: str
    device: str
    status: Literal["active", "closed"]
    created_at: datetime
    last_activity_at: datetime


# ───────────── Videos ─────────────


class VideoRegister(Strict):
    source: Literal["local", "server"]
    file_name: str = Field(min_length=1, max_length=255)
    storage_ref: str = Field(pattern=r"^(desktop-file|family-file):[A-Za-z0-9_-]{1,64}$")
    server_file_id: Optional[UUID] = None
    duration_sec: Optional[float] = Field(default=None, ge=0, le=7 * 24 * 3600)
    size_bytes: Optional[int] = Field(default=None, ge=0)
    mime_type: Optional[str] = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def _consistent(self) -> "VideoRegister":
        if self.source == "local":
            if self.server_file_id is not None or not self.storage_ref.startswith("desktop-file:"):
                raise ValueError("local videos use a desktop-file: reference and no server_file_id")
        else:
            if self.server_file_id is None:
                raise ValueError("server videos need server_file_id")
            if self.storage_ref != f"family-file:{self.server_file_id}":
                raise ValueError("storage_ref must match server_file_id")
        return self


class Video(BaseModel):
    id: UUID
    user_id: UUID
    source: str
    file_name: str
    storage_ref: str
    server_file_id: Optional[UUID] = None
    duration_sec: Optional[float] = None
    size_bytes: Optional[int] = None
    mime_type: Optional[str] = None
    created_at: datetime
    last_opened_at: Optional[datetime] = None


class ServerVideo(BaseModel):
    file_id: UUID
    name: str
    size_bytes: int
    folder: Optional[str] = None
    owner_name: Optional[str] = None
    created_at: datetime
    last_opened_at: Optional[datetime] = None


# ───────────── Bookmarks & history ─────────────


class BookmarkCreate(Strict):
    url: str = Field(pattern=r"^https?://", max_length=2048)
    title: str = Field(default="", max_length=300)


class Bookmark(BaseModel):
    id: UUID
    url: str
    title: str
    created_at: datetime


class HistoryItem(BaseModel):
    id: UUID
    session_id: Optional[UUID] = None
    video_title: str
    source_type: SourceType
    original_lang: str
    target_lang: str
    duration_sec: float
    status: Literal["completed", "stopped", "failed"]
    created_at: datetime


# ───────────── Languages & system ─────────────


class Language(BaseModel):
    code: str
    name: str
    native: str
    speech_model_installed: bool
    translation_model_installed: bool


class Metric(BaseModel):
    value: Optional[float] = None
    note: Optional[str] = None


class GpuStatus(BaseModel):
    available: bool
    name: Optional[str] = None
    utilization_percent: Metric
    memory_used_gb: Metric
    memory_total_gb: Metric


class SpeechEngineStatus(BaseModel):
    installed: bool
    state: str = "not_installed"
    device: Optional[str] = None
    note: str


class DatabaseStatus(BaseModel):
    ok: bool
    note: Optional[str] = None


class SystemStatus(BaseModel):
    host: str
    cpu_percent: Metric
    memory_percent: Metric
    memory_used_gb: float
    memory_total_gb: float
    gpu: GpuStatus
    active_translation_sessions: int
    active_browser_sessions: int
    connected_clients: int
    speech_engine: SpeechEngineStatus
    database: DatabaseStatus

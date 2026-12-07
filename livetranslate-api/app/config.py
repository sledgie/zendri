"""Settings, read from the environment (or livetranslate-api/.env)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _load_dotenv() -> None:
    env = Path(__file__).resolve().parent.parent / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()


def _list(name: str, default: str) -> list[str]:
    return [x.strip() for x in os.environ.get(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    supabase_url: str = field(default_factory=lambda: os.environ.get("SUPABASE_URL", "").rstrip("/"))
    # Publishable key only: the API always acts as the signed-in user, so row-level security applies.
    supabase_key: str = field(default_factory=lambda: os.environ.get("SUPABASE_PUBLISHABLE_KEY", ""))
    host: str = field(default_factory=lambda: os.environ.get("LT_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(os.environ.get("LT_PORT", "8788")))
    allowed_origins: list[str] = field(
        default_factory=lambda: _list(
            "LT_ALLOWED_ORIGINS",
            "lt-app://bundle,http://localhost:5173,http://localhost:5174,https://zendri.space,https://www.zendri.space,https://sledgie.github.io",
        )
    )
    models_dir: Path = field(default_factory=lambda: Path(os.environ.get("LT_MODELS_DIR", str(Path(__file__).resolve().parent.parent / "models"))))
    server_name: str = field(default_factory=lambda: os.environ.get("LT_SERVER_NAME", ""))
    # A session with no live connection for this long is ended by the server.
    orphan_grace_seconds: int = field(default_factory=lambda: int(os.environ.get("LT_ORPHAN_GRACE_SECONDS", "60")))
    # Load the speech models when the server starts (LT_WARMUP=0 to load on first session instead).
    warmup: bool = field(default_factory=lambda: os.environ.get("LT_WARMUP", "1") != "0")
    # Classroom mode (Lectera Classroom presenters, see app/classroom.py). Off unless the secret is set.
    classroom_secret: str = field(default_factory=lambda: os.environ.get("LT_CLASSROOM_SECRET", ""))
    classroom_origins: list[str] = field(
        default_factory=lambda: _list("LT_CLASSROOM_ORIGINS", "https://omniq.digital,http://localhost:5173")
    )


settings = Settings()

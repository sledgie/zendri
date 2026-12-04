"""Supported languages and whether their models are installed (Stage 2: none are)."""

from __future__ import annotations

from pathlib import Path

from .config import settings

# code, English name, native name. Mirrors the desktop app's language list.
LANGUAGES: list[tuple[str, str, str]] = [
    ("en", "English", "English"),
    ("ja", "Japanese", "日本語"),
    ("ko", "Korean", "한국어"),
    ("zh", "Chinese", "中文"),
    ("es", "Spanish", "Español"),
    ("fr", "French", "Français"),
    ("de", "German", "Deutsch"),
    ("it", "Italian", "Italiano"),
    ("pt", "Portuguese", "Português"),
    ("ru", "Russian", "Русский"),
    ("ar", "Arabic", "العربية"),
    ("hi", "Hindi", "हिन्दी"),
    ("id", "Indonesian", "Bahasa Indonesia"),
    ("th", "Thai", "ไทย"),
    ("vi", "Vietnamese", "Tiếng Việt"),
    ("tl", "Filipino", "Filipino"),
    ("tr", "Turkish", "Türkçe"),
    ("nl", "Dutch", "Nederlands"),
    ("pl", "Polish", "Polski"),
    ("uk", "Ukrainian", "Українська"),
]
CODES = {c for c, _, _ in LANGUAGES}


def _installed(kind: str, code: str) -> bool:
    """A model counts as installed only if its folder exists and isn't empty (Stage 3 fills these)."""
    d: Path = settings.models_dir / kind / code
    return d.is_dir() and any(d.iterdir())


def speech_engine_installed() -> bool:
    d = settings.models_dir / "speech"
    return d.is_dir() and any(d.iterdir())


def list_languages() -> list[dict]:
    return [
        {
            "code": c,
            "name": n,
            "native": native,
            "speech_model_installed": _installed("speech", c),
            "translation_model_installed": _installed("translation", c),
        }
        for c, n, native in LANGUAGES
    ]

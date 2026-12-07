"""Languages the app offers, and whether the speech/translation models that serve them are installed.

One multilingual Whisper model (speech) and one NLLB-200 model (translation) cover every language
here, so "installed" is the same for all of them.
"""

from __future__ import annotations

from .speech import LANGS, speech_model_present, translation_model_present

# Same codes as the app (src/livetranslate/types.ts LangCode).
LANGUAGES: list[tuple[str, str, str]] = [
    ("en", "English", "English"),
    ("ja", "Japanese", "日本語"),
    ("fil", "Filipino (Tagalog)", "Tagalog"),
    ("zh", "Mandarin Chinese", "普通话 (中文)"),
    ("ko", "Korean", "한국어"),
    ("fr", "French", "Français"),
    ("es", "Spanish", "Español"),
    ("de", "German", "Deutsch"),
    ("pt", "Portuguese", "Português"),
    ("it", "Italian", "Italiano"),
    ("vi", "Vietnamese", "Tiếng Việt"),
    ("ru", "Russian", "Русский"),
]
CODES = {c for c, _, _ in LANGUAGES}
# speech.LANGS may hold more (classroom-only languages such as Arabic); the app's list must be served by it.
assert CODES <= set(LANGS), "every language in languages.py must be in speech.LANGS"


def speech_engine_installed() -> bool:
    return speech_model_present()


def list_languages() -> list[dict]:
    speech, translation = speech_model_present(), translation_model_present()
    return [
        {"code": c, "name": n, "native": native, "speech_model_installed": speech, "translation_model_installed": translation}
        for c, n, native in LANGUAGES
    ]

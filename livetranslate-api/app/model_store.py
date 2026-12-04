"""Install / remove the speech and translation models (Language Library).

Downloads come from Hugging Face into livetranslate-api/models/<kind>/<name>. A download goes to a
".partial" folder first and is renamed when complete, so a half-finished model is never loaded.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import time
from dataclasses import dataclass, field
from pathlib import Path

from .config import settings
from .speech import engine, speech_model_present, translation_model_present

log = logging.getLogger("live-translate.models")


@dataclass(frozen=True)
class ModelSpec:
    id: str
    kind: str  # speech | translation
    name: str
    description: str
    repo: str
    folder: str
    size_bytes: int
    license: str

    @property
    def path(self) -> Path:
        return settings.models_dir / self.kind / self.folder

    def present(self) -> bool:
        return speech_model_present() if self.kind == "speech" else translation_model_present()


CATALOG: list[ModelSpec] = [
    ModelSpec(
        id="speech-large-v3-turbo",
        kind="speech",
        name="Whisper large-v3-turbo",
        description="Speech recognition for all languages (faster-whisper, CTranslate2). Includes Silero voice-activity detection.",
        repo="mobiuslabsgmbh/faster-whisper-large-v3-turbo",
        folder="large-v3-turbo",
        size_bytes=1_622_000_000,
        license="MIT",
    ),
    ModelSpec(
        id="translation-nllb-200-600m",
        kind="translation",
        name="NLLB-200 distilled 600M (int8)",
        description="Translation between all app languages directly (no English pivot).",
        repo="JustFrederik/nllb-200-distilled-600M-ct2-int8",
        folder="nllb-200-600m",
        size_bytes=647_000_000,
        license="CC-BY-NC-4.0 (non-commercial)",
    ),
]
BY_ID = {m.id: m for m in CATALOG}


@dataclass
class Job:
    state: str = "downloading"  # downloading | error
    started: float = field(default_factory=time.monotonic)
    error: str | None = None
    task: asyncio.Task | None = None


jobs: dict[str, Job] = {}


def _dir_size(p: Path) -> int:
    if not p.exists():
        return 0
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file())


def describe(spec: ModelSpec) -> dict:
    job = jobs.get(spec.id)
    present = spec.present()
    state = "installed" if present else job.state if job else "not_installed"
    progress = None
    if job and job.state == "downloading":
        partial = spec.path.with_name(spec.folder + ".partial")
        # Hugging Face keeps in-progress files in .cache/huggingface/download inside the folder.
        progress = min(0.99, _dir_size(partial) / spec.size_bytes)
    return {
        "id": spec.id,
        "kind": spec.kind,
        "name": spec.name,
        "description": spec.description,
        "size_bytes": _dir_size(spec.path) if present else spec.size_bytes,
        "license": spec.license,
        "source": f"https://huggingface.co/{spec.repo}",
        "state": state,
        "progress": progress,
        "error": job.error if job else None,
    }


def _download(spec: ModelSpec) -> None:
    from huggingface_hub import snapshot_download

    partial = spec.path.with_name(spec.folder + ".partial")
    partial.parent.mkdir(parents=True, exist_ok=True)
    snapshot_download(spec.repo, local_dir=str(partial))
    shutil.rmtree(partial / ".cache", ignore_errors=True)
    if spec.path.exists():
        shutil.rmtree(spec.path)
    partial.rename(spec.path)


async def install(spec: ModelSpec) -> dict:
    if spec.present():
        return describe(spec)
    job = jobs.get(spec.id)
    if job and job.state == "downloading":
        return describe(spec)
    job = Job()
    jobs[spec.id] = job

    async def run() -> None:
        try:
            await asyncio.get_running_loop().run_in_executor(None, _download, spec)
            jobs.pop(spec.id, None)
            engine.unload()  # load the new model on next use
            log.info("Installed %s", spec.id)
        except Exception as exc:  # noqa: BLE001
            log.exception("Model download failed")
            job.state, job.error = "error", f"Download failed: {exc}"[:300]

    job.task = asyncio.create_task(run())
    return describe(spec)


def remove(spec: ModelSpec) -> dict:
    job = jobs.get(spec.id)
    if job and job.state == "downloading":
        raise RuntimeError("This model is still downloading")
    engine.unload()
    for p in (spec.path, spec.path.with_name(spec.folder + ".partial")):
        if p.exists():
            shutil.rmtree(p)
    jobs.pop(spec.id, None)
    return describe(spec)

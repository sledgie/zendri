"""Stitch jobs: photos are uploaded one by one while the person shoots, then stitched on one worker thread.

The /360stitch/ page has no sign-in, so the job id (random, 128 bits) is the only key to a job,
and the server limits what anyone can make it do: a few open jobs at once, a cap on photos and
their size, one stitch at a time, and everything deleted after STITCH_TTL_MINUTES.
Photos and results live in a temporary folder on disk, never in the database.
"""

from __future__ import annotations

import logging
import os
import secrets
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .. import config as _config  # noqa: F401  (loads livetranslate-api/.env first)

log = logging.getLogger("stitch")


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class StitchSettings:
    enabled: bool = field(default_factory=lambda: os.environ.get("STITCH_ENABLED", "1") != "0")
    root: Path = field(default_factory=lambda: Path(os.environ.get("STITCH_DIR", str(Path(tempfile.gettempdir()) / "zendri-360stitch"))))
    max_jobs: int = field(default_factory=lambda: _int("STITCH_MAX_JOBS", 6))
    max_shots: int = field(default_factory=lambda: _int("STITCH_MAX_SHOTS", 60))
    max_shot_bytes: int = field(default_factory=lambda: _int("STITCH_MAX_SHOT_MB", 4) * 1024 * 1024)
    ttl_seconds: int = field(default_factory=lambda: _int("STITCH_TTL_MINUTES", 30) * 60)


settings = StitchSettings()
WIDTHS = (4096, 6144, 8192)


def opencv_available() -> bool:
    try:
        import cv2  # noqa: F401
    except ImportError:
        return False
    return True


class JobError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


@dataclass
class Job:
    id: str
    dir: Path
    fov_deg: float
    created: float = field(default_factory=time.time)
    touched: float = field(default_factory=time.time)
    state: str = "uploading"  # uploading → queued → running → done | failed
    progress: float = 0.0
    stage: str = ""
    error: str | None = None
    width: int = 4096
    rotations: dict[int, np.ndarray] = field(default_factory=dict)
    result: dict | None = None
    cancelled: bool = False

    def public(self) -> dict:
        return {
            "id": self.id,
            "state": self.state,
            "progress": round(self.progress, 3),
            "stage": self.stage,
            "error": self.error,
            "shots": sorted(self.rotations),
            "result": self.result,
        }


class Jobs:
    def __init__(self, cfg: StitchSettings = settings):
        self.cfg = cfg
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stitch")
        # Jobs live in a subfolder this code owns, so wiping leftovers never touches anything else in STITCH_DIR.
        self._dir = cfg.root / "jobs"
        self._wiped = False

    # ── lifecycle ──

    def _sweep(self) -> None:
        """Forget and delete expired jobs (called under the lock)."""
        if not self._wiped:
            # Leftovers from an earlier run of the server.
            shutil.rmtree(self._dir, ignore_errors=True)
            self._wiped = True
        now = time.time()
        for job in list(self._jobs.values()):
            if job.state not in ("queued", "running") and now - job.touched > self.cfg.ttl_seconds:
                self._drop(job)

    def _drop(self, job: Job) -> None:
        self._jobs.pop(job.id, None)
        shutil.rmtree(job.dir, ignore_errors=True)

    def create(self, fov_deg: float) -> Job:
        with self._lock:
            self._sweep()
            if len(self._jobs) >= self.cfg.max_jobs:
                raise JobError(429, "The stitching server is busy. Try again in a few minutes.")
            job_id = secrets.token_urlsafe(16)
            job = Job(id=job_id, dir=self._dir / job_id, fov_deg=fov_deg)
            (job.dir / "shots").mkdir(parents=True)
            self._jobs[job_id] = job
            return job

    def get(self, job_id: str) -> Job:
        with self._lock:
            self._sweep()
            job = self._jobs.get(job_id)
            if job is None:
                raise JobError(404, "This stitch has expired or doesn't exist.")
            job.touched = time.time()
            return job

    def delete(self, job_id: str) -> None:
        job = self.get(job_id)
        with self._lock:
            if job.state in ("queued", "running"):
                job.cancelled = True  # the worker deletes it when it gets there / finishes
                return
            self._drop(job)

    # ── photos ──

    def add_shot(self, job_id: str, index: int, rotation: np.ndarray, data: bytes) -> Job:
        job = self.get(job_id)
        with self._lock:
            if job.state != "uploading":
                raise JobError(409, "This stitch has already started.")
            if index not in job.rotations and len(job.rotations) >= self.cfg.max_shots:
                raise JobError(413, f"A panorama can have at most {self.cfg.max_shots} photos.")
            (job.dir / "shots" / f"{index}.jpg").write_bytes(data)
            job.rotations[index] = rotation
            return job

    def remove_shot(self, job_id: str, index: int) -> Job:
        job = self.get(job_id)
        with self._lock:
            if job.state != "uploading":
                raise JobError(409, "This stitch has already started.")
            job.rotations.pop(index, None)
            (job.dir / "shots" / f"{index}.jpg").unlink(missing_ok=True)
            return job

    # ── stitching ──

    def start(self, job_id: str, width: int) -> Job:
        job = self.get(job_id)
        with self._lock:
            if job.state != "uploading":
                raise JobError(409, "This stitch has already started.")
            if len(job.rotations) < 2:
                raise JobError(400, "Take at least two photos.")
            job.state, job.width, job.stage, job.progress = "queued", width, "Waiting for the server", 0.0
        self._pool.submit(self._run, job)
        return job

    def _run(self, job: Job) -> None:
        from .pipeline import Shot, StitchError, stitch  # OpenCV is only needed once a stitch runs

        if job.cancelled:
            with self._lock:
                self._drop(job)
            return
        job.state = "running"

        def progress(p: float, stage: str) -> None:
            job.progress, job.stage, job.touched = p, stage, time.time()

        shots = [Shot(i, r, job.dir / "shots" / f"{i}.jpg") for i, r in job.rotations.items()]
        started = time.time()
        try:
            res = stitch(shots, fov_deg=job.fov_deg, width=job.width, out_dir=job.dir, progress=progress)
            job.result = {**res.__dict__, "seconds": round(time.time() - started, 1)}
            job.state, job.stage, job.progress = "done", "Done", 1.0
            log.info("stitch %s: %d photos in %.1fs", job.id[:6], res.shots, time.time() - started)
        except StitchError as exc:
            job.state, job.error = "failed", str(exc)
        except Exception:  # noqa: BLE001 — never kill the worker thread
            log.exception("stitch %s failed", job.id[:6])
            job.state, job.error = "failed", "Stitching failed on the server. Try again, or retake the photos."
        finally:
            job.touched = time.time()
            shutil.rmtree(job.dir / "shots", ignore_errors=True)
            with self._lock:
                if job.cancelled:
                    self._drop(job)

    def result_path(self, job_id: str, preview: bool) -> Path:
        job = self.get(job_id)
        if job.state != "done":
            raise JobError(409, "The panorama isn't ready yet.")
        return job.dir / ("preview.jpg" if preview else "pano.jpg")


jobs = Jobs()

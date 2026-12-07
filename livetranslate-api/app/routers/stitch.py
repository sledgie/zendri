"""360° photo stitching for the /360stitch/ page. No sign-in: see app/stitch/jobs.py for the limits.

GET    /api/stitch/status                          {"enabled","ready","note","max_shots","max_shot_mb","widths"}
POST   /api/stitch/jobs                            {"fov_deg":65}  → job   (fov across the photo's long side)
GET    /api/stitch/jobs/{id}                       → job (poll while it runs)
POST   /api/stitch/jobs/{id}/shots/{index}?r=…     body: the photo (image/jpeg); r = the phone's rotation
                                                   (device → world, 9 numbers row by row)  → job
DELETE /api/stitch/jobs/{id}/shots/{index}         → job  (retake)
POST   /api/stitch/jobs/{id}/start                 {"width":4096|6144|8192}  → job
GET    /api/stitch/jobs/{id}/result[?preview=1]    → image/jpeg (full size with 360° metadata, or 2048 px preview)
DELETE /api/stitch/jobs/{id}

job = {"id","state":"uploading"|"queued"|"running"|"done"|"failed","progress":0..1,"stage","error","shots":[indexes],
       "result":null|{"width","height","shots","aligned","fov_deg","coverage","warnings":[…],"seconds"}}
"""

from __future__ import annotations

import math

import numpy as np
from fastapi import APIRouter, HTTPException, Path, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from ..stitch.geometry import orthonormalize
from ..stitch.jobs import WIDTHS, JobError, jobs, opencv_available, settings

router = APIRouter(prefix="/api/stitch", tags=["stitch"])

JobId = Path(pattern=r"^[A-Za-z0-9_-]{16,32}$")
ShotIndex = Path(ge=0, le=999)


class NewJob(BaseModel):
    fov_deg: float = Field(65.0, ge=30, le=120)


class StartJob(BaseModel):
    width: int = 4096


def _enabled() -> None:
    if not settings.enabled:
        raise HTTPException(503, "360° stitching is turned off on this server.")
    if not opencv_available():
        raise HTTPException(503, "The stitching server is missing OpenCV (pip install opencv-python-headless).")


def _call(fn, *args):
    _enabled()
    try:
        return fn(*args)
    except JobError as exc:
        raise HTTPException(exc.status, str(exc)) from None


def parse_rotation(raw: str) -> np.ndarray:
    try:
        vals = [float(x) for x in raw.split(",")]
    except ValueError:
        raise HTTPException(422, "r: expected 9 numbers") from None
    if len(vals) != 9 or not all(math.isfinite(v) for v in vals):
        raise HTTPException(422, "r: expected 9 numbers")
    r = np.array(vals, dtype=np.float64).reshape(3, 3)
    if np.abs(r.T @ r - np.eye(3)).max() > 0.05 or np.linalg.det(r) < 0.5:
        raise HTTPException(422, "r: not a rotation")
    return orthonormalize(r)


async def read_capped(request: Request, limit: int) -> bytes:
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise HTTPException(413, f"A photo can be at most {limit // (1024 * 1024)} MB.")
    buf = bytearray()
    async for chunk in request.stream():
        buf += chunk
        if len(buf) > limit:
            raise HTTPException(413, f"A photo can be at most {limit // (1024 * 1024)} MB.")
    return bytes(buf)


@router.get("/status")
async def status() -> dict:
    ready = settings.enabled and opencv_available()
    note = (
        "Ready"
        if ready
        else ("360° stitching is turned off on this server." if not settings.enabled else "The stitching server is missing OpenCV.")
    )
    return {
        "enabled": settings.enabled,
        "ready": ready,
        "note": note,
        "max_shots": settings.max_shots,
        "max_shot_mb": settings.max_shot_bytes // (1024 * 1024),
        "widths": list(WIDTHS),
    }


@router.post("/jobs", status_code=201)
async def create_job(body: NewJob) -> dict:
    return _call(jobs.create, body.fov_deg).public()


@router.get("/jobs/{job_id}")
async def get_job(job_id: str = JobId) -> dict:
    return _call(jobs.get, job_id).public()


@router.post("/jobs/{job_id}/shots/{index}")
async def add_shot(request: Request, job_id: str = JobId, index: int = ShotIndex, r: str = Query(..., max_length=400)) -> dict:
    _enabled()
    rotation = parse_rotation(r)
    _call(jobs.get, job_id)  # 404 before reading a body for nothing
    data = await read_capped(request, settings.max_shot_bytes)
    if data[:3] != b"\xff\xd8\xff":
        raise HTTPException(415, "Photos must be JPEG.")
    return _call(jobs.add_shot, job_id, index, rotation, data).public()


@router.delete("/jobs/{job_id}/shots/{index}")
async def remove_shot(job_id: str = JobId, index: int = ShotIndex) -> dict:
    return _call(jobs.remove_shot, job_id, index).public()


@router.post("/jobs/{job_id}/start")
async def start_job(body: StartJob, job_id: str = JobId) -> dict:
    if body.width not in WIDTHS:
        raise HTTPException(422, f"width: one of {', '.join(map(str, WIDTHS))}")
    return _call(jobs.start, job_id, body.width).public()


@router.get("/jobs/{job_id}/result")
async def result(job_id: str = JobId, preview: bool = False) -> FileResponse:
    path = _call(jobs.result_path, job_id, preview)
    return FileResponse(
        path,
        media_type="image/jpeg",
        filename=None if preview else "panorama-360.jpg",
        headers={"Cache-Control": "no-store"},
    )


@router.delete("/jobs/{job_id}", status_code=204)
async def delete_job(job_id: str = JobId) -> None:
    _call(jobs.delete, job_id)

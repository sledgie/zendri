"""Live Translate API. Run: python -m app  (or uvicorn app.main:app --port 8788)."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import auth
from .config import settings
import asyncio
import logging

from .routers import browser_sessions, classroom, models, stitch, system, translations, videos, ws
from .speech import engine, speech_model_present

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the speech models in the background so the first session starts quickly.
    warm = asyncio.create_task(engine.ensure_loaded()) if speech_model_present() and settings.warmup else None
    yield
    if warm:
        warm.cancel()
    if auth._client is not None:
        await auth._client.aclose()
        auth._client = None


app = FastAPI(title="Live Translate API", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    # Classroom pages (omniq.digital) only call the classroom routes, which check their own ticket.
    allow_origins=[*settings.allowed_origins, *settings.classroom_origins],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)


@app.exception_handler(RequestValidationError)
async def validation_error(_req: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(x) for x in first.get("loc", [])[1:])
    msg = first.get("msg", "Invalid request")
    return JSONResponse(status_code=422, content={"detail": f"{where}: {msg}" if where else msg})


for r in (system.router, browser_sessions.router, videos.router, translations.router, models.router, ws.router, classroom.router, stitch.router):
    app.include_router(r)

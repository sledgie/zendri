"""Live Translate API. Run: python -m app  (or uvicorn app.main:app --port 8788)."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import auth
from .config import settings
from .routers import browser_sessions, system, translations, videos, ws


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    if auth._client is not None:
        await auth._client.aclose()
        auth._client = None


app = FastAPI(title="Live Translate API", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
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


for r in (system.router, browser_sessions.router, videos.router, translations.router, ws.router):
    app.include_router(r)

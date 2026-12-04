"""Authentication: the Family Cloud's Supabase accounts (no separate login system).

A request's bearer token is checked with Supabase Auth (/auth/v1/user). Valid tokens are
cached briefly so a busy client doesn't hit Supabase on every call.
"""

from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass

import httpx
from fastapi import Depends, HTTPException, Request, status

from .config import settings


@dataclass(frozen=True)
class User:
    id: str
    email: str
    token: str


_cache: dict[str, tuple[float, User]] = {}
_CACHE_SECONDS = 60
_client: httpx.AsyncClient | None = None


def http() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0))
    return _client


async def verify_token(token: str) -> User:
    if not token or len(token) > 4096:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing or invalid access token")
    key = hashlib.sha256(token.encode()).hexdigest()
    hit = _cache.get(key)
    now = time.monotonic()
    if hit and hit[0] > now:
        return hit[1]
    if not settings.supabase_url or not settings.supabase_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The server has no Supabase settings (SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY)")
    try:
        res = await http().get(
            f"{settings.supabase_url}/auth/v1/user",
            headers={"apikey": settings.supabase_key, "Authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The account service can't be reached") from exc
    if res.status_code != 200:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
    data = res.json()
    user = User(id=str(data["id"]), email=str(data.get("email") or ""), token=token)
    if len(_cache) > 2000:
        _cache.clear()
    _cache[key] = (now + _CACHE_SECONDS, user)
    return user


def bearer(request: Request) -> str:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing access token", headers={"WWW-Authenticate": "Bearer"})
    return header[7:].strip()


async def current_user(token: str = Depends(bearer)) -> User:
    return await verify_token(token)

from __future__ import annotations

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import app.auth as auth
import app.routers.ws as ws_mod
import app.store as store_mod
from app.auth import User
from app.config import settings
from app.hub import Hub
import app.hub as hub_mod

ALICE = User(id="11111111-1111-1111-1111-111111111111", email="alice@example.com", token="token-alice")
BOB = User(id="22222222-2222-2222-2222-222222222222", email="bob@example.com", token="token-bob")
TOKENS = {u.token: u for u in (ALICE, BOB)}


async def fake_verify(token: str) -> User:
    user = TOKENS.get(token)
    if not user:
        raise HTTPException(401, "Invalid or expired session")
    return user


@pytest.fixture()
def mem(monkeypatch):
    m = store_mod.MemoryStore()
    monkeypatch.setattr(store_mod, "_store", m)
    monkeypatch.setattr(auth, "verify_token", fake_verify)
    monkeypatch.setattr(ws_mod, "verify_token", fake_verify)
    fresh = Hub()
    for mod in ("app.hub", "app.routers.ws", "app.routers.translations", "app.routers.system", "app.routers.browser_sessions"):
        import importlib

        monkeypatch.setattr(importlib.import_module(mod), "hub", fresh, raising=False)
    object.__setattr__(settings, "orphan_grace_seconds", 0)
    return m


@pytest.fixture()
def client(mem):
    from app.main import app

    with TestClient(app) as c:
        yield c


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {user.token}"}

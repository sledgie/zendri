"""Runs the REAL Live Translate API code for end-to-end tests, with two substitutions:
an in-memory store (instead of Supabase Postgres) and a fixed test token (instead of Supabase Auth).
Lives under tests/ only; nothing in the shipped API accepts these tokens.

Usage: python tests/e2e/fake_api.py <port>
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "livetranslate-api"))

import uvicorn  # noqa: E402
from fastapi import HTTPException  # noqa: E402

import app.auth as auth  # noqa: E402
import app.routers.ws as ws_mod  # noqa: E402
import app.store as store_mod  # noqa: E402
from app.auth import User  # noqa: E402

USER = User(id="11111111-1111-4111-8111-111111111111", email="e2e@example.test", token="e2e-test-token")


async def fake_verify(token: str) -> User:
    if token != USER.token:
        raise HTTPException(401, "Invalid or expired session")
    return USER


store_mod._store = store_mod.MemoryStore()
auth.verify_token = fake_verify
ws_mod.verify_token = fake_verify

from app.main import app  # noqa: E402


@app.get("/__test__/sessions")
async def all_sessions():  # lets the test inspect what the server recorded
    return list(store_mod._store.tables["lt_translation_sessions"].values())


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")

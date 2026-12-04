"""Data access.

PostgrestStore talks to the Family Cloud's Supabase Postgres through PostgREST *as the signed-in
user* (their access token + the publishable key). Row-level security in
supabase/migrations/20261204000000_live_translate.sql is therefore the authorisation layer:
one family member can never read or change another's rows, even if this API had a bug.

MemoryStore implements the same interface in memory, with the same per-user isolation, for tests.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Protocol

import httpx
from fastapi import HTTPException, status

from .auth import User, http
from .config import settings

Row = dict[str, Any]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Store(Protocol):
    async def list(self, user: User, table: str, *, filters: dict[str, str] | None = None, order: str | None = None, limit: int = 200) -> list[Row]: ...
    async def get(self, user: User, table: str, row_id: str) -> Row | None: ...
    async def insert(self, user: User, table: str, row: Row) -> Row: ...
    async def update(self, user: User, table: str, row_id: str, patch: Row) -> Row | None: ...
    async def delete(self, user: User, table: str, row_id: str) -> bool: ...
    async def delete_where(self, user: User, table: str, filters: dict[str, str]) -> int: ...
    async def server_videos(self, user: User) -> list[Row]: ...
    async def ping(self, user: User) -> tuple[bool, str | None]: ...


TABLES = {"lt_browser_sessions", "lt_translation_sessions", "lt_videos", "lt_bookmarks", "lt_translation_history"}


def _check_table(table: str) -> None:
    if table not in TABLES:
        raise ValueError(f"unknown table {table}")


def _translate_error(res: httpx.Response) -> HTTPException:
    try:
        body = res.json()
        msg = body.get("message") or body.get("hint") or res.text
        code = body.get("code")
    except ValueError:
        msg, code = res.text, None
    if code == "42P01" or "does not exist" in str(msg):
        return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The Live Translate tables are missing. Apply supabase/migrations/20261204000000_live_translate.sql.")
    if res.status_code in (401, 403) or code == "42501":
        return HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    if res.status_code == 409 or code == "23505":
        return HTTPException(status.HTTP_409_CONFLICT, "Already exists")
    if code in ("23514", "22P02", "23503"):
        return HTTPException(422, "The data was rejected by the database")
    return HTTPException(status.HTTP_502_BAD_GATEWAY, f"Database error: {msg}"[:300])


class PostgrestStore:
    def _headers(self, user: User, prefer: str | None = None) -> dict[str, str]:
        h = {"apikey": settings.supabase_key, "Authorization": f"Bearer {user.token}", "Accept": "application/json"}
        if prefer:
            h["Prefer"] = prefer
        return h

    def _url(self, table: str) -> str:
        return f"{settings.supabase_url}/rest/v1/{table}"

    async def _req(self, method: str, url: str, user: User, *, params: Any = None, json: Any = None, prefer: str | None = None) -> httpx.Response:
        try:
            res = await http().request(method, url, headers=self._headers(user, prefer), params=params, json=json)
        except httpx.HTTPError as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The database can't be reached") from exc
        if res.status_code >= 400:
            raise _translate_error(res)
        return res

    async def list(self, user, table, *, filters=None, order=None, limit=200):
        _check_table(table)
        params: list[tuple[str, str]] = [("select", "*"), ("limit", str(limit))]
        for k, v in (filters or {}).items():
            params.append((k, v))
        if order:
            params.append(("order", order))
        res = await self._req("GET", self._url(table), user, params=params)
        return res.json()

    async def get(self, user, table, row_id):
        _check_table(table)
        res = await self._req("GET", self._url(table), user, params={"select": "*", "id": f"eq.{row_id}", "limit": "1"})
        rows = res.json()
        return rows[0] if rows else None

    async def insert(self, user, table, row):
        _check_table(table)
        res = await self._req("POST", self._url(table), user, json=row, prefer="return=representation")
        return res.json()[0]

    async def update(self, user, table, row_id, patch):
        _check_table(table)
        res = await self._req("PATCH", self._url(table), user, params={"id": f"eq.{row_id}"}, json=patch, prefer="return=representation")
        rows = res.json()
        return rows[0] if rows else None

    async def delete(self, user, table, row_id):
        _check_table(table)
        res = await self._req("DELETE", self._url(table), user, params={"id": f"eq.{row_id}"}, prefer="return=representation")
        return bool(res.json())

    async def delete_where(self, user, table, filters):
        _check_table(table)
        res = await self._req("DELETE", self._url(table), user, params=filters, prefer="return=representation")
        return len(res.json())

    async def server_videos(self, user):
        # Family Cloud files the user may view (the files table's own RLS decides).
        res = await self._req(
            "GET",
            f"{settings.supabase_url}/rest/v1/files",
            user,
            params={
                "select": "id,name,size,parent_id,owner_id,created_at,last_opened_at",
                "kind": "eq.video",
                "deleted_at": "is.null",
                "order": "created_at.desc",
                "limit": "500",
            },
        )
        files = res.json()
        parents = sorted({f["parent_id"] for f in files if f.get("parent_id")})
        owners = sorted({f["owner_id"] for f in files if f.get("owner_id")})
        folder_names: dict[str, str] = {}
        owner_names: dict[str, str] = {}
        # Folder and owner names are extras: if RLS hides them, list the videos without them.
        if parents:
            try:
                r = await self._req("GET", f"{settings.supabase_url}/rest/v1/files", user, params={"select": "id,name", "id": f"in.({','.join(parents)})"})
                folder_names = {x["id"]: x["name"] for x in r.json()}
            except HTTPException:
                pass
        if owners:
            try:
                r = await self._req("GET", f"{settings.supabase_url}/rest/v1/profiles", user, params={"select": "id,full_name,display_name", "id": f"in.({','.join(owners)})"})
                owner_names = {x["id"]: (x.get("display_name") or x.get("full_name") or "") for x in r.json()}
            except HTTPException:
                pass
        return [
            {
                "file_id": f["id"],
                "name": f["name"],
                "size_bytes": f.get("size") or 0,
                "folder": folder_names.get(f.get("parent_id") or ""),
                "owner_name": owner_names.get(f.get("owner_id") or "") or None,
                "created_at": f["created_at"],
                "last_opened_at": f.get("last_opened_at"),
            }
            for f in files
        ]

    async def ping(self, user):
        try:
            await self._req("GET", self._url("lt_translation_sessions"), user, params={"select": "id", "limit": "1"})
            return True, None
        except HTTPException as exc:
            return False, str(exc.detail)


class MemoryStore:
    """Same contract as PostgrestStore, with row-level isolation by user id. For tests."""

    def __init__(self) -> None:
        self.tables: dict[str, dict[str, Row]] = {t: {} for t in TABLES}
        self.files: list[Row] = []  # fake Family Cloud files: {id, name, size, owner_id, viewers: set}

    async def list(self, user, table, *, filters=None, order=None, limit=200):
        _check_table(table)
        rows = [r for r in self.tables[table].values() if r["user_id"] == user.id]
        for k, v in (filters or {}).items():
            op, _, val = v.partition(".")
            if op == "eq":
                rows = [r for r in rows if str(r.get(k)) == val]
            elif op == "in":
                vals = set(val.strip("()").split(","))
                rows = [r for r in rows if str(r.get(k)) in vals]
        if order:
            col, _, direction = order.partition(".")
            rows.sort(key=lambda r: str(r.get(col) or ""), reverse=direction.startswith("desc"))
        return [dict(r) for r in rows[:limit]]

    async def get(self, user, table, row_id):
        _check_table(table)
        r = self.tables[table].get(str(row_id))
        return dict(r) if r and r["user_id"] == user.id else None

    async def insert(self, user, table, row):
        _check_table(table)
        if table == "lt_bookmarks" and any(r["user_id"] == user.id and r["url"] == row["url"] for r in self.tables[table].values()):
            raise HTTPException(status.HTTP_409_CONFLICT, "Already exists")
        r = {"id": str(uuid.uuid4()), "created_at": now_iso(), **row, "user_id": user.id}
        defaults = {
            "lt_browser_sessions": {"status": "active", "last_activity_at": r["created_at"]},
            "lt_translation_sessions": {"status": "created", "started_at": None, "ended_at": None, "source_title": ""},
            "lt_videos": {"last_opened_at": None},
        }.get(table, {})
        r = {**defaults, **r}
        self.tables[table][r["id"]] = r
        return dict(r)

    async def update(self, user, table, row_id, patch):
        _check_table(table)
        r = self.tables[table].get(str(row_id))
        if not r or r["user_id"] != user.id:
            return None
        r.update({k: v for k, v in patch.items() if k not in ("id", "user_id", "created_at")})
        return dict(r)

    async def delete(self, user, table, row_id):
        _check_table(table)
        r = self.tables[table].get(str(row_id))
        if not r or r["user_id"] != user.id:
            return False
        del self.tables[table][str(row_id)]
        return True

    async def delete_where(self, user, table, filters):
        rows = await self.list(user, table, filters=filters, limit=10_000)
        for r in rows:
            del self.tables[table][r["id"]]
        return len(rows)

    async def server_videos(self, user):
        return [
            {"file_id": f["id"], "name": f["name"], "size_bytes": f["size"], "folder": None, "owner_name": None, "created_at": f["created_at"], "last_opened_at": None}
            for f in self.files
            if user.id in f["viewers"]
        ]

    async def ping(self, user):
        return True, None


_store: Store = PostgrestStore()


def get_store() -> Store:
    return _store

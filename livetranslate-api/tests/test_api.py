from __future__ import annotations

import uuid

from app.hub import MeasuringPipeline
from app.schemas import VideoRegister

from .conftest import ALICE, BOB, h

SESSION = {"source_type": "local", "source_id": "file:abc", "source_title": "Clip", "original_lang": "ja", "target_lang": "en", "subtitle_mode": "dual"}


def test_health_is_public(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["ok"] is True


def test_auth_required(client):
    assert client.get("/api/system/status").status_code == 401
    assert client.get("/api/translations/sessions", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert client.post("/api/translations/sessions", json=SESSION).status_code == 401


def test_system_status_is_real(client):
    r = client.get("/api/system/status", headers=h(ALICE))
    assert r.status_code == 200
    s = r.json()
    assert 0 <= s["cpu_percent"]["value"] <= 100
    assert s["memory_total_gb"] > 0
    # GPU: either real numbers or null with a note, never a fabricated 0 without explanation.
    util = s["gpu"]["utilization_percent"]
    assert util["value"] is not None or util["note"]
    assert s["speech_engine"]["installed"] is False
    assert s["active_translation_sessions"] == 0


def test_languages(client):
    r = client.get("/api/languages")
    langs = r.json()
    assert {"en", "ja"} <= {l["code"] for l in langs}
    assert all(l["speech_model_installed"] is False for l in langs)


def test_session_lifecycle_and_history(client):
    r = client.post("/api/translations/sessions", json=SESSION, headers=h(ALICE))
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    assert r.json()["status"] == "created"
    for st in ("starting", "active", "paused", "active"):
        r = client.patch(f"/api/translations/sessions/{sid}", json={"status": st}, headers=h(ALICE))
        assert r.status_code == 200, r.text
        assert r.json()["status"] == st
    assert r.json()["started_at"]
    r = client.patch(f"/api/translations/sessions/{sid}", json={"target_lang": "es"}, headers=h(ALICE))
    assert r.json()["target_lang"] == "es"
    r = client.patch(f"/api/translations/sessions/{sid}", json={"status": "ended"}, headers=h(ALICE))
    assert r.json()["status"] == "ended" and r.json()["ended_at"]
    # Ended sessions can't be revived or changed.
    assert client.patch(f"/api/translations/sessions/{sid}", json={"status": "active"}, headers=h(ALICE)).status_code == 409
    assert client.patch(f"/api/translations/sessions/{sid}", json={"target_lang": "fr"}, headers=h(ALICE)).status_code == 409
    hist = client.get("/api/translations/history", headers=h(ALICE)).json()
    assert len(hist) == 1 and hist[0]["status"] == "stopped" and hist[0]["session_id"] == sid


def test_invalid_transitions_and_input(client):
    sid = client.post("/api/translations/sessions", json=SESSION, headers=h(ALICE)).json()["id"]
    assert client.patch(f"/api/translations/sessions/{sid}", json={"status": "paused"}, headers=h(ALICE)).status_code == 409
    assert client.patch(f"/api/translations/sessions/{sid}", json={"status": "bogus"}, headers=h(ALICE)).status_code == 422
    bad = dict(SESSION, original_lang="xx")
    assert client.post("/api/translations/sessions", json=bad, headers=h(ALICE)).status_code == 422
    bad = dict(SESSION, source_type="satellite")
    assert client.post("/api/translations/sessions", json=bad, headers=h(ALICE)).status_code == 422
    extra = dict(SESSION, user_id=BOB.id)  # can't set someone else's user id
    assert client.post("/api/translations/sessions", json=extra, headers=h(ALICE)).status_code == 422
    assert client.get(f"/api/translations/sessions/{uuid.uuid4()}", headers=h(ALICE)).status_code == 404
    assert client.get("/api/translations/sessions/not-a-uuid", headers=h(ALICE)).status_code == 422


def test_users_are_isolated(client):
    sid = client.post("/api/translations/sessions", json=SESSION, headers=h(ALICE)).json()["id"]
    assert client.get(f"/api/translations/sessions/{sid}", headers=h(BOB)).status_code == 404
    assert client.patch(f"/api/translations/sessions/{sid}", json={"status": "ended"}, headers=h(BOB)).status_code == 404
    assert client.get("/api/translations/sessions", headers=h(BOB)).json() == []
    bid = client.post("/api/browser/sessions", json={"name": "Laptop", "device": "web"}, headers=h(ALICE)).json()["id"]
    assert client.delete(f"/api/browser/sessions/{bid}", headers=h(BOB)).status_code == 404
    assert client.get("/api/browser/sessions", headers=h(BOB)).json() == []


def test_browser_sessions_and_bookmarks(client):
    r = client.post("/api/browser/sessions", json={"name": "Desktop", "device": "desktop"}, headers=h(ALICE))
    bid = r.json()["id"]
    assert client.post(f"/api/browser/sessions/{bid}/heartbeat", headers=h(ALICE)).status_code == 200
    assert client.get("/api/system/status", headers=h(ALICE)).json()["active_browser_sessions"] == 1
    assert client.delete(f"/api/browser/sessions/{bid}", headers=h(ALICE)).status_code == 204
    assert client.get("/api/browser/sessions", headers=h(ALICE)).json() == []
    assert client.post(f"/api/browser/sessions/{bid}/heartbeat", headers=h(ALICE)).status_code == 404

    r = client.post("/api/browser/bookmarks", json={"url": "https://example.com/", "title": "Ex"}, headers=h(ALICE))
    assert r.status_code == 201
    assert client.post("/api/browser/bookmarks", json={"url": "https://example.com/"}, headers=h(ALICE)).status_code == 409
    assert client.post("/api/browser/bookmarks", json={"url": "javascript:alert(1)"}, headers=h(ALICE)).status_code == 422
    assert client.get("/api/browser/bookmarks", headers=h(BOB)).json() == []


def test_video_register_is_idempotent_and_never_takes_paths(client):
    body = {"source": "local", "file_name": "clip.mp4", "storage_ref": "desktop-file:abc123", "size_bytes": 10, "mime_type": "video/mp4"}
    a = client.post("/api/videos/register", json=body, headers=h(ALICE)).json()
    b = client.post("/api/videos/register", json=dict(body, duration_sec=12.5), headers=h(ALICE)).json()
    assert a["id"] == b["id"] and b["duration_sec"] == 12.5 and b["last_opened_at"]
    assert len(client.get("/api/videos", headers=h(ALICE)).json()) == 1
    for ref in ("C:\\Users\\me\\clip.mp4", "desktop-file:../../etc", "/home/me/clip.mp4"):
        r = client.post("/api/videos/register", json=dict(body, storage_ref=ref), headers=h(ALICE))
        assert r.status_code == 422, ref
    fid = str(uuid.uuid4())
    srv = {"source": "server", "file_name": "x.mp4", "storage_ref": f"family-file:{fid}", "server_file_id": fid}
    assert client.post("/api/videos/register", json=srv, headers=h(ALICE)).status_code == 200
    mismatch = dict(srv, storage_ref=f"family-file:{uuid.uuid4()}")
    assert client.post("/api/videos/register", json=mismatch, headers=h(ALICE)).status_code == 422
    assert client.get("/api/videos", headers=h(BOB)).json() == []


def test_server_videos_follow_permissions(client, mem):
    fid = str(uuid.uuid4())
    mem.files.append({"id": fid, "name": "trip.mp4", "size": 99, "created_at": "2026-12-01T00:00:00+00:00", "viewers": {ALICE.id}})
    assert [v["file_id"] for v in client.get("/api/videos/server", headers=h(ALICE)).json()] == [fid]
    assert client.get("/api/videos/server", headers=h(BOB)).json() == []


def test_video_model_validation():
    VideoRegister(source="local", file_name="a.mp4", storage_ref="desktop-file:x")
    try:
        VideoRegister(source="server", file_name="a.mp4", storage_ref="family-file:x")
    except ValueError:
        pass
    else:
        raise AssertionError("server video without id accepted")


def test_measuring_pipeline_keeps_nothing():
    import asyncio

    p = MeasuringPipeline()
    asyncio.run(p.feed(b"\x00\x01" * 100))
    assert p.frames == 1 and p.bytes == 200
    asyncio.run(p.close())
    assert p.bytes == 0

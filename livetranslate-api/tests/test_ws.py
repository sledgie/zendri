from __future__ import annotations

import pytest
from starlette.websockets import WebSocketDisconnect

from .conftest import ALICE, BOB, h
from .test_api import SESSION


def _session(client, user=ALICE) -> str:
    return client.post("/api/translations/sessions", json=SESSION, headers=h(user)).json()["id"]


def test_ws_streams_audio_and_reports_progress(client):
    sid = _session(client)
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": ALICE.token})
        ready = ws.receive_json()
        assert ready["type"] == "ready" and ready["speech_engine"] == "not_installed"
        assert ready["session"]["id"] == sid
        # Exactly what the desktop/web client sends (src/livetranslate/state/realSession.ts).
        ws.send_json({"type": "audio_format", "format": "pcm_s16le", "sample_rate": 16000, "channels": 1, "frame_ms": 100, "source_kind": "tab"})
        ws.send_json({"type": "source_status", "state": "running", "message": None})
        ws.send_bytes(b"\x00\x00" * 1600)  # 100 ms
        msg = ws.receive_json()
        assert msg["type"] == "processing" and msg["received_seconds"] == 0.1 and msg["frames"] == 1
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}
        assert client.get("/api/system/status", headers=h(ALICE)).json()["active_translation_sessions"] == 1
        # A status change over REST reaches connected clients.
        client.patch(f"/api/translations/sessions/{sid}", json={"status": "starting"}, headers=h(ALICE))
        assert ws.receive_json()["session"]["status"] == "starting"


def test_ws_rejects_bad_audio_and_messages(client):
    sid = _session(client)
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": ALICE.token})
        ws.receive_json()
        ws.send_bytes(b"\x00" * 3)  # odd length: not PCM16
        assert ws.receive_json()["type"] == "error"
        ws.send_bytes(b"\x00" * (64 * 1024 + 2))
        assert ws.receive_json()["type"] == "error"
        ws.send_text("not json")
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "audio_format", "sample_rate": 44100, "channels": 2, "encoding": "f32"})
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "launch_missiles"})
        assert ws.receive_json()["type"] == "error"


@pytest.mark.parametrize(
    "first,code",
    [({"type": "auth", "token": "wrong"}, 4401), ({"type": "hello"}, 4401)],
)
def test_ws_auth_failures(client, first, code):
    sid = _session(client)
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json(first)
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
        assert e.value.code == code


def test_ws_other_users_session_is_unknown(client):
    sid = _session(client, ALICE)
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": BOB.token})
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
        assert e.value.code == 4404


def test_ws_bad_origin_rejected(client):
    sid = _session(client)
    with pytest.raises(WebSocketDisconnect) as e:
        with client.websocket_connect(f"/ws/translations/{sid}", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    assert e.value.code == 4403


def test_ending_session_closes_socket(client):
    sid = _session(client)
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": ALICE.token})
        ws.receive_json()
        client.patch(f"/api/translations/sessions/{sid}", json={"status": "ended"}, headers=h(ALICE))
        assert ws.receive_json()["session"]["status"] == "ended"
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
    # Reconnecting to an ended session is refused.
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": ALICE.token})
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
        assert e.value.code == 4404


def test_orphaned_session_is_ended(client):
    """If the client disappears (crash, network loss) the server ends the session after the grace period."""
    import time

    sid = _session(client)
    client.patch(f"/api/translations/sessions/{sid}", json={"status": "active"}, headers=h(ALICE))
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": ALICE.token})
        ws.receive_json()
    deadline = time.time() + 3
    while time.time() < deadline:
        if client.get(f"/api/translations/sessions/{sid}", headers=h(ALICE)).json()["status"] == "ended":
            break
        time.sleep(0.05)
    assert client.get(f"/api/translations/sessions/{sid}", headers=h(ALICE)).json()["status"] == "ended"
    assert client.get("/api/system/status", headers=h(ALICE)).json()["active_translation_sessions"] == 0


def test_ws_streams_subtitles_when_engine_installed(client, monkeypatch):
    import app.routers.ws as ws_mod
    import app.speech as speech_mod

    from .fake_engine import FakeEngine, frames, silence, tone

    fake = FakeEngine()
    monkeypatch.setattr(ws_mod, "engine", fake)
    real_init = speech_mod.StreamingPipeline.__init__

    def init(self, emit, src, tgt, eng=None):
        real_init(self, emit, src, tgt, fake)

    monkeypatch.setattr(speech_mod.StreamingPipeline, "__init__", init)
    sid = _session(client)
    with client.websocket_connect(f"/ws/translations/{sid}") as ws:
        ws.send_json({"type": "auth", "token": ALICE.token})
        ready = ws.receive_json()
        assert ready["speech_engine"] == "ready"
        import numpy as np

        for f in frames(np.concatenate([tone(1.5), silence(1.0)])):
            ws.send_bytes(f)
        seen = []
        while not any(m.get("type") == "segment" for m in seen):
            seen.append(ws.receive_json())
        seg = [m for m in seen if m["type"] == "segment"][0]
        assert seg["source_lang"] == "ja" and seg["target_lang"] == "en" and seg["translation"].startswith("[en]")
        # Changing the target language reaches the running pipeline.
        client.patch(f"/api/translations/sessions/{sid}", json={"target_lang": "es"}, headers=h(ALICE))
        for f in frames(np.concatenate([tone(1.0), silence(1.0)])):
            ws.send_bytes(f)
        segs = []
        while len(segs) < 1:
            m = ws.receive_json()
            if m.get("type") == "segment":
                segs.append(m)
        assert segs[0]["target_lang"] == "es"

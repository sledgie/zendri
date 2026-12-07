"""Classroom mode: signed tickets, the captions WebSocket and chat translation."""

from __future__ import annotations

import numpy as np
import pytest
from starlette.websockets import WebSocketDisconnect

import app.routers.classroom as cls_mod
from app.classroom import guess_language, sign_ticket, verify_ticket, TicketError
from app.config import settings

from .fake_engine import FakeEngine, frames, silence, tone

SECRET = "s" * 40
ORIGIN = {"origin": "https://omniq.digital"}


@pytest.fixture()
def classroom(client, monkeypatch):
    object.__setattr__(settings, "classroom_secret", SECRET)  # Settings is frozen
    fake = FakeEngine()
    fake.translator = object()
    monkeypatch.setattr(cls_mod, "engine", fake)
    cls_mod._cache.clear()
    yield fake
    object.__setattr__(settings, "classroom_secret", "")


def test_ticket_round_trip_and_rejections(classroom):
    t = sign_ticket("sess-1", "captions")
    assert verify_ticket(t, "captions").session_id == "sess-1"
    with pytest.raises(TicketError):
        verify_ticket(t, "chat")  # wrong purpose
    with pytest.raises(TicketError):
        verify_ticket(sign_ticket("sess-1", "captions", secret="x" * 40), "captions")  # other secret
    with pytest.raises(TicketError):
        verify_ticket(sign_ticket("sess-1", "captions", lifetime=-5), "captions")  # expired
    with pytest.raises(TicketError):
        verify_ticket(t[:-2] + "AA", "captions")  # tampered
    with pytest.raises(TicketError):
        verify_ticket("v1.e30.", "captions")


def test_classroom_mode_off_without_secret(client):
    object.__setattr__(settings, "classroom_secret", "")
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws/classroom", headers=ORIGIN) as ws:
            ws.receive_json()
    assert exc.value.code == 4403
    r = client.post("/api/classroom/translate", json={"texts": ["hi"], "target": "ja"}, headers=ORIGIN)
    assert r.status_code == 403


def test_captions_socket_rejects_bad_origin_and_ticket(client, classroom):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws/classroom", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    assert exc.value.code == 4403
    with client.websocket_connect("/ws/classroom", headers=ORIGIN) as ws:
        ws.send_json({"type": "auth", "ticket": sign_ticket("s", "chat")})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
    assert exc.value.code == 4401


def test_captions_stream_segments_and_change_language(client, classroom):
    with client.websocket_connect("/ws/classroom", headers=ORIGIN) as ws:
        ws.send_json({"type": "auth", "ticket": sign_ticket("sess-1", "captions"), "spoken": "en", "target": "ja"})
        ready = ws.receive_json()
        assert ready["type"] == "ready" and ready["speech_engine"] == "ready"
        for f in frames(np.concatenate([tone(1.5), silence(1.0)])):
            ws.send_bytes(f)
        seg = _next_segment(ws)
        assert seg["source_lang"] == "en" and seg["target_lang"] == "ja" and seg["translation"].startswith("[ja]")
        ws.send_json({"type": "options", "target": "es"})
        for f in frames(np.concatenate([tone(1.0), silence(1.0)])):
            ws.send_bytes(f)
        assert _next_segment(ws)["target_lang"] == "es"
        # Muted: audio is ignored.
        ws.send_json({"type": "source_status", "state": "paused"})
        for f in frames(tone(1.0)):
            ws.send_bytes(f)
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


def test_newer_captions_connection_replaces_older(client, classroom):
    ticket = sign_ticket("sess-2", "captions")
    with client.websocket_connect("/ws/classroom", headers=ORIGIN) as old:
        old.send_json({"type": "auth", "ticket": ticket})
        old.receive_json()
        with client.websocket_connect("/ws/classroom", headers=ORIGIN) as new:
            new.send_json({"type": "auth", "ticket": ticket})
            assert new.receive_json()["type"] == "ready"
            with pytest.raises(WebSocketDisconnect) as exc:
                old.receive_json()
            assert exc.value.code == 4409


def test_chat_translate(client, classroom):
    headers = {**ORIGIN, "Authorization": f"Bearer {sign_ticket('sess-1', 'chat')}"}
    r = client.post("/api/classroom/translate", json={"texts": ["Hello class", "こんにちは", "👍", "Hello class"], "target": "ja", "hint": "en"}, headers=headers)
    assert r.status_code == 200
    out = r.json()["translations"]
    assert out[0] == {"text": "[ja] Hello class", "source_lang": "en"}
    assert out[1] == {"text": "こんにちは", "source_lang": "ja"}  # already in the target language
    assert out[2] == {"text": "👍", "source_lang": None}
    # The repeated text was translated once.
    assert [c for c in classroom.calls if c[0] == "mt"] == [("mt", "en", "ja")]
    # A captions ticket can't be used for chat; nor no ticket.
    bad = {**ORIGIN, "Authorization": f"Bearer {sign_ticket('sess-1', 'captions')}"}
    assert client.post("/api/classroom/translate", json={"texts": ["x"], "target": "ja"}, headers=bad).status_code == 401
    assert client.post("/api/classroom/translate", json={"texts": ["x"], "target": "ja"}, headers=ORIGIN).status_code == 401
    assert client.post("/api/classroom/translate", json={"texts": ["x"], "target": "xx"}, headers=headers).status_code == 422


def test_guess_language():
    assert guess_language("今日はいい天気", None) == "ja"
    assert guess_language("안녕하세요", None) == "ko"
    assert guess_language("你好", None) == "zh"
    assert guess_language("Привет всем", None) == "ru"
    assert guess_language("مرحبا بالجميع", None) == "ar"
    assert guess_language("Bonjour à tous", "fr") == "fr"
    assert guess_language("Magandang umaga po sa inyong lahat.", None) == "fil"
    assert guess_language("Salamat po, sir!", None) == "fil"
    assert guess_language("Hola, buenos días a todos", None) == "es"
    assert guess_language("Xin chào các bạn, hôm nay học bài mới", None) == "vi"
    assert guess_language("Thank you, see you tomorrow", None) == "en"
    assert guess_language("Hello", None) == "en"
    assert guess_language("123 !!", "en") is None


def _next_segment(ws):
    while True:
        m = ws.receive_json()
        if m.get("type") == "segment":
            return m

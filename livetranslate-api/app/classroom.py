"""Classroom mode: Lectera Classroom presenters use this translator without a Family Cloud account.

The classroom server signs a short-lived ticket with a secret shared with this API
(LT_CLASSROOM_SECRET). A ticket names one classroom session and one purpose:

  "captions"  open /ws/classroom and stream the presenter's speech
  "chat"      call POST /api/classroom/translate

Format: "v1.<base64url(JSON payload)>.<base64url(HMAC-SHA256(secret, "v1." + payload part))>"
Payload: {"sid": "<classroom session id>", "purpose": "captions"|"chat", "exp": <unix seconds>}

Nothing from classroom mode is written to the database or to disk.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass

from .config import settings

PURPOSES = ("captions", "chat")
MAX_TICKET = 2048
# Tickets are only checked when a connection or request starts; refuse very long-lived ones.
MAX_LIFETIME = 6 * 3600


@dataclass(frozen=True)
class Ticket:
    session_id: str
    purpose: str
    expires_at: int


class TicketError(Exception):
    pass


def _b64decode(part: str) -> bytes:
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def _b64encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def classroom_enabled() -> bool:
    return len(settings.classroom_secret) >= 32


def sign_ticket(session_id: str, purpose: str, lifetime: int = 3600, secret: str | None = None) -> str:
    """Used by tests (the classroom server signs its own, the same way)."""
    payload = _b64encode(json.dumps({"sid": session_id, "purpose": purpose, "exp": int(time.time()) + lifetime}, separators=(",", ":")).encode())
    mac = hmac.new((secret or settings.classroom_secret).encode(), f"v1.{payload}".encode(), hashlib.sha256).digest()
    return f"v1.{payload}.{_b64encode(mac)}"


def verify_ticket(ticket: object, purpose: str) -> Ticket:
    if not classroom_enabled():
        raise TicketError("Classroom mode is off on this translator (LT_CLASSROOM_SECRET is not set)")
    if not isinstance(ticket, str) or not ticket or len(ticket) > MAX_TICKET:
        raise TicketError("Missing ticket")
    parts = ticket.split(".")
    if len(parts) != 3 or parts[0] != "v1":
        raise TicketError("Invalid ticket")
    expected = hmac.new(settings.classroom_secret.encode(), f"v1.{parts[1]}".encode(), hashlib.sha256).digest()
    try:
        given = _b64decode(parts[2])
        payload = json.loads(_b64decode(parts[1]))
    except (ValueError, TypeError):
        raise TicketError("Invalid ticket") from None
    if not hmac.compare_digest(expected, given):
        raise TicketError("Invalid ticket")
    if not isinstance(payload, dict):
        raise TicketError("Invalid ticket")
    sid, kind, exp = payload.get("sid"), payload.get("purpose"), payload.get("exp")
    if not isinstance(sid, str) or not sid or len(sid) > 100 or kind not in PURPOSES or not isinstance(exp, int):
        raise TicketError("Invalid ticket")
    now = int(time.time())
    if exp <= now or exp > now + MAX_LIFETIME:
        raise TicketError("Expired ticket")
    if kind != purpose:
        raise TicketError("This ticket is for something else")
    return Ticket(session_id=sid, purpose=kind, expires_at=exp)


def classroom_origin_ok(origin: str | None) -> bool:
    """Browsers must come from the classroom's site; native clients (tests) send no Origin."""
    return origin is None or origin in settings.classroom_origins


# ---------- source language of a chat message (NLLB needs one) ----------


def guess_language(text: str, hint: str | None) -> str | None:
    """By script: Japanese kana, Korean Hangul, Chinese Han, Arabic, Cyrillic. Latin text uses the hint
    (the session's spoken language), else English. Returns an app language code."""
    kana = hangul = han = cyrillic = arabic = latin = 0
    for ch in text:
        o = ord(ch)
        if 0x3040 <= o <= 0x30FF:
            kana += 1
        elif 0xAC00 <= o <= 0xD7AF or 0x1100 <= o <= 0x11FF:
            hangul += 1
        elif 0x4E00 <= o <= 0x9FFF:
            han += 1
        elif 0x0400 <= o <= 0x04FF:
            cyrillic += 1
        elif 0x0600 <= o <= 0x06FF or 0x0750 <= o <= 0x077F:
            arabic += 1
        elif ch.isalpha() and o < 0x0250 or 0x1E00 <= o <= 0x1EFF:
            latin += 1
    if kana:
        return "ja"
    if hangul:
        return "ko"
    if han:
        return "zh"
    if arabic > latin:
        return "ar"
    if cyrillic > latin:
        return "ru"
    if latin:
        return _latin_language(text) or (hint if hint and hint not in ("ja", "ko", "zh", "ru", "ar") else "en")
    return None  # emoji, numbers, punctuation: nothing to translate


# Very common short words per Latin-script language: enough to tell a chat line's language apart.
_WORDS: dict[str, set[str]] = {
    "en": set("the and is are you to of in it that this for with have was not what please thank thanks hello good morning".split()),
    "fil": set("ang ng mga sa po ako ikaw ka siya kami tayo kayo sila hindi oo opo na ay ito iyan salamat magandang umaga po naman lang din rin ba pala natin namin ninyo kung".split()),
    "es": set("el la los las es son y que de en un una por para con no gracias hola buenos días usted está".split()),
    "fr": set("le la les est sont et que de en un une pour avec pas merci bonjour vous je nous c'est".split()),
    "de": set("der die das ist sind und nicht ich du wir sie mit für danke hallo guten ein eine".split()),
    "pt": set("o os as é são e que de em um uma por para com não obrigado obrigada olá bom dia você".split()),
    "it": set("il lo gli è sono e che di in un una per con non grazie ciao buongiorno sei".split()),
}


def _latin_language(text: str) -> str | None:
    lowered = text.lower()
    # Vietnamese: letters no other app language uses.
    if any(ch in lowered for ch in "đơưăạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ"):
        return "vi"
    words = [w.strip(".,!?;:\"'()[]…") for w in lowered.split()]
    scores = {lang: sum(1 for w in words if w in vocab) for lang, vocab in _WORDS.items()}
    best = max(scores, key=lambda lang: scores[lang])
    if scores[best] == 0:
        return None
    # A tie with English (shared words such as "a"): keep English unless another language clearly wins.
    return best if best == "en" or scores[best] > scores["en"] else "en"

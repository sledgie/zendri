# Live Translate — Stage 2

Three parts, all on the Family Cloud server PC:

| Part | Where | Runs as |
|---|---|---|
| Desktop app (Electron) | `electron/`, UI in `src/livetranslate/` | `Live Translate Setup 0.2.0.exe` |
| API (FastAPI) | `livetranslate-api/` | `python -m app` on `127.0.0.1:8788` |
| Database | `supabase/migrations/20261204000000_live_translate.sql` | the existing Supabase project |

Family devices open `/livetranslate/` in a browser; the agent forwards `/lt/api/*` and `/lt/ws/*` to the API, so no new port is opened.

## 1. Database (once)

Apply `supabase/migrations/20261204000000_live_translate.sql` to the Supabase project (SQL editor or `supabase db push`).
It adds `lt_browser_sessions`, `lt_translation_sessions`, `lt_videos`, `lt_bookmarks` and `lt_translation_history`, each with row-level security `user_id = auth.uid()`.
The API talks to the database **as the signed-in user** (publishable key + their token), so RLS is the authorisation layer. No service key is used, and no audio is ever stored.

Until it is applied, the API answers `503 "The Live Translate tables are missing…"` and the app shows that message.

## 2. API

```powershell
cd livetranslate-api
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example .env      # set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY
.venv\Scripts\python -m app # http://127.0.0.1:8788  (docs at /docs)
.venv\Scripts\python -m pytest
```

Auth: `Authorization: Bearer <Supabase access token>` — the same Family Cloud accounts; checked with Supabase Auth and cached for 60 s.

| Method | Path | |
|---|---|---|
| GET | `/api/health` | public liveness |
| GET | `/api/system/status` | real CPU / RAM (psutil), NVIDIA GPU (nvidia-smi; `null` + note when unavailable), active sessions, speech-engine and DB status |
| GET | `/api/languages` | languages + whether models are installed (none yet) |
| POST / GET | `/api/translations/sessions` | create / list (`?active=true`) |
| GET / PATCH | `/api/translations/sessions/{id}` | status `created→starting→active⇄paused→ended/failed` (other changes → 409), languages, subtitle mode |
| GET / DELETE | `/api/translations/history[/{id}]` | written when a started session ends |
| POST / GET / DELETE | `/api/browser/sessions[/{id}]`, `POST …/{id}/heartbeat` | one per open app window |
| GET / POST / DELETE | `/api/browser/bookmarks[/{id}]` | synced with the app |
| GET | `/api/videos/server` | Family Cloud files with `kind = video` the user may view |
| POST | `/api/videos/register` | records an opened video; local files only as `desktop-file:<opaque id>` (paths rejected) |
| GET / DELETE | `/api/videos[/{id}]` | the user's records (never deletes files) |

### WebSocket `/ws/translations/{session_id}`

1. client → `{"type":"auth","token":"…"}` (first message, within 10 s; the token is never in the URL)
2. server → `{"type":"ready","session":{…},"speech_engine":"not_installed"}`
3. client → `{"type":"audio_format","format":"pcm_s16le","sample_rate":16000,"channels":1,"frame_ms":100,…}`
4. client → binary frames: 16 kHz mono PCM16 LE, ≤ 64 KB
5. server → `{"type":"processing","received_seconds":…,"frames":…}` about once a second; `{"type":"session",…}` after status changes; `{"type":"error",…}`

Close codes: 4401 auth, 4403 origin, 4404 unknown/ended/another user's session, 4408 auth timeout.
If every client disconnects for `LT_ORPHAN_GRACE_SECONDS` (60), the server ends the session.
Stage 2's pipeline only measures the audio. Stage 3 plugs VAD + faster-whisper + translation into `app/hub.py` (`SpeechPipeline`).

## 3. Agent proxy (remote devices)

`agent/ltproxy.ts` (imported by `agent/server.ts`) forwards `/lt/api/*` and WebSocket `/lt/ws/*` to `LT_API_URL` (default `http://127.0.0.1:8788`). The agent restarts itself when its `.ts` files change.

The web app finds the API at `VITE_LT_API_URL`, else `VITE_HOMEROOM_AGENT_URL + /lt`.
For server-video playback in the **desktop** app, add `lt-app://bundle` to the agent's `ALLOWED_ORIGINS` (video links are signed by the agent).

## 4. Desktop app

```powershell
npm run desktop:dev      # Vite + Electron with hot reload (port 5174)
npm run desktop:dist     # release\Live Translate Setup 0.2.0.exe (unsigned)
```

Environment: `LT_API_URL` (default `http://127.0.0.1:8788`), `LT_DEV_SERVER`, `LT_BUNDLE=1` (serve built files unpackaged), `LT_USER_DATA` (profile folder).

## Tests

```powershell
npm test                 # unit (Vitest): IPC validators, lt-media protocol, SRT→VTT, address bar
npm run test:e2e         # builds, then drives the real Electron app (Playwright) — 8 scenarios
cd livetranslate-api; .venv\Scripts\python -m pytest   # API + WebSocket (20)
```

The e2e run starts the real API code with an in-memory store and one test token (`tests/e2e/fake_api.py`), a local website, and generates its test video inside the app.

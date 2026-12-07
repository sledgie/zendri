# Live Translate — Stages 2 and 3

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
.venv\Scripts\python -m app # http://127.0.0.1:8788  (docs at /docs) — or double-click start-api.cmd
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

6. server → `{"type":"partial","text":…}` live words while someone speaks; `{"type":"segment","start","end","original","translation","source_lang","detected_lang","target_lang"}` per finished phrase (times are seconds of session audio; the app maps them to the video's clock)
7. client → `{"type":"options","auto_detect":true}` lets Whisper detect the spoken language (also accepted in `audio_format`)

Close codes: 4401 auth, 4403 origin, 4404 unknown/ended/another user's session, 4408 auth timeout.
If every client disconnects for `LT_ORPHAN_GRACE_SECONDS` (60), the server ends the session.

## Speech and translation (Stage 3)

`app/speech.py`: Silero VAD (bundled with faster-whisper) finds phrases → **Whisper large-v3-turbo** (faster-whisper, int8 on the GPU) transcribes → **NLLB-200 distilled 600M** (CTranslate2, int8) translates directly between the 12 app languages. One worker thread owns the GPU. Audio is processed in memory and never stored.

Measured here (Quadro RTX 3000, 6 GB): ~0.45 s to recognise 9 s of speech, ~0.3 s per live partial, ~0.4 s per translation, ~1.2 GB GPU memory. Without a working GPU it falls back to the CPU (works, but lags: ~12 s per 9 s of speech).

Models live in `livetranslate-api/models/` (not in git). Install/remove them in the app's **Language Library** or with the API:

| Method | Path | |
|---|---|---|
| GET | `/api/models` | models, install state/progress, engine state (`ready`/`loading`/`not_installed`/`error`) and device |
| POST | `/api/models/{id}/install` | download from Hugging Face (`speech-large-v3-turbo` 1.6 GB MIT; `translation-nllb-200-600m` 0.65 GB CC-BY-NC) |
| DELETE | `/api/models/{id}` | remove (refused while sessions run) |
| POST | `/api/models/warmup` | load now (the server also loads them at startup; `LT_WARMUP=0` to skip) |

NLLB-200 is licensed CC-BY-NC 4.0: fine for family use, not for commercial use.

## 3. Agent proxy (remote devices)

`agent/ltproxy.ts` (imported by `agent/server.ts`) forwards `/lt/api/*` and WebSocket `/lt/ws/*` to `LT_API_URL` (default `http://127.0.0.1:8788`). The agent restarts itself when its `.ts` files change.

The web app finds the API at `VITE_LT_API_URL`, else `VITE_HOMEROOM_AGENT_URL + /lt`.
For server-video playback in the **desktop** app, add `lt-app://bundle` to the agent's `ALLOWED_ORIGINS` (video links are signed by the agent).

## 360° photo stitching (`/360stitch/` page)

The `/360stitch/` page guides a phone through ~30 photos using its motion sensors, uploads each photo with the phone's rotation while the person shoots, and this API stitches them into an equirectangular JPEG with Photo Sphere (GPano) metadata. Code: `app/stitch/` (`geometry.py` and `align.py` are NumPy only, `pipeline.py` uses OpenCV), routes in `app/routers/stitch.py`.

Needs OpenCV in the venv (an existing venv doesn't pick it up by itself):

```powershell
.venv\Scripts\pip install -r requirements.txt   # adds opencv-python-headless
# then restart the API (start-api.cmd)
```

| Method | Path | |
|---|---|---|
| GET | `/api/stitch/status` | `ready` is false until OpenCV is installed |
| POST | `/api/stitch/jobs` | `{"fov_deg":65}` → job (id is the only key) |
| POST / DELETE | `/api/stitch/jobs/{id}/shots/{n}?r=<9 numbers>` | raw JPEG body; `r` = device→world rotation, row by row |
| POST | `/api/stitch/jobs/{id}/start` | `{"width":4096\|6144\|8192}` |
| GET | `/api/stitch/jobs/{id}` | state, progress, stage, result (photos matched, measured FOV, coverage, warnings) |
| GET | `/api/stitch/jobs/{id}/result[?preview=1]` | the panorama (or a 2048 px preview) |
| DELETE | `/api/stitch/jobs/{id}` | |

**No sign-in**, so the server caps it: `STITCH_MAX_JOBS` (6) open jobs, `STITCH_MAX_SHOTS` (60) photos of at most `STITCH_MAX_SHOT_MB` (4) MB, one stitch at a time, everything deleted after `STITCH_TTL_MINUTES` (30). Files live under `STITCH_DIR` (default `%TEMP%\zendri-360stitch`) in a `jobs` subfolder. `STITCH_ENABLED=0` turns it off.

Stitching: SIFT matches between photos the sensors say overlap → robust least squares over all rotations and the focal length (weak priors keep unmatched photos where the sensors put them and the horizon level) → per-photo exposure gains → two-band blending into the panorama, in strips → gaps inpainted.

## 4. Desktop app

```powershell
npm run desktop:dev      # Vite + Electron with hot reload (port 5174)
npm run desktop:dist     # release\Live Translate Setup 0.2.0.exe (unsigned)
```

Environment: `LT_API_URL` (default `http://127.0.0.1:8788`), `LT_DEV_SERVER`, `LT_BUNDLE=1` (serve built files unpackaged), `LT_USER_DATA` (profile folder).

## Tests

```powershell
npm test                 # unit (Vitest): IPC validators, lt-media protocol, SRT→VTT, address bar
npm run test:e2e         # builds, then drives the real Electron app (Playwright) — 10 scenarios, incl. real speech → subtitles
cd livetranslate-api; .venv\Scripts\python -m pytest   # API, WebSocket and speech pipeline (30; one uses the real models when installed)
```

The e2e run starts the real API code with an in-memory store and one test token (`tests/e2e/fake_api.py`), a local website, and generates its test video inside the app.

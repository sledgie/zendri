# HOMEROOM agent

Runs on the PC that stores the family files (`F:\Homeroom`). The web app calls it with the
signed-in user's Supabase token; the agent verifies that token with Supabase and only ever
acts on the caller's own family.

```bash
cd agent
npm install
cp .env.example .env   # then fill in the values
npm start              # http://localhost:8787
```

| Endpoint | What it does |
| --- | --- |
| `GET /health` | `{ "ok": true }` |
| `GET /storage` | `{ total, free }` bytes of the drive holding `HOMEROOM_ROOT` |
| `POST /files?name=…&parentId=…` | Raw file as the body. Streamed to a hidden `.part` file, then recorded in Supabase and renamed into place; returns the new `files` row. Refuses if it would leave under 1 GB free |
| `POST /folders` | `{ name, parentId }` → creates the folder in Supabase and on disk; returns the new `files` row |
| `POST /family/ensure` | Creates the caller's family folder if it doesn't exist yet; returns `{ folder, created }` |
| `POST /files/:id/link` | Signed links (valid 1 hour) to view, download and thumbnail a file: `{ url, downloadUrl, thumbUrl }` |
| `POST /files/links` | `{ ids }` → the same links for up to 60 files at once (grid thumbnails) |
| `GET /content/:token/:name` | The file itself (supports Range for video seeking; `?download=1` saves it) |
| `GET /thumb/:token/:name` | A 400px WebP thumbnail of an image, cached in `agent/.thumbs` |
| `POST /files/:id/rename` | `{ name }` → renames in Supabase and on disk (adds " (2)" if the name is taken) |
| `POST /files/:id/trash` | Moves to the Recycle Bin: the item goes to `<Family>\.recycle\<id>` on disk |
| `POST /files/:id/restore` | Puts it back where it was (or at the top of the owner's files if that folder is gone) |
| `POST /files/:id/purge` | Deletes permanently, from Supabase and disk (Recycle Bin items only, owner only) |
| `POST /google/sessions` | `{ googleToken }` → starts a Google Photos Picker session: `{ id, pickerUri, pollMs, timeoutMs }` |
| `POST /google/sessions/:id/status` | `{ googleToken }` → `{ mediaItemsSet }` (has the user finished picking?) |
| `POST /google/import` | `{ googleToken, sessionId, parentId }` → copies the picked items into the folder in the background: `{ jobId, total }`. Same name and size already in the folder = skipped |
| `GET /google/import/:jobId` | Progress of an import (only for the person who started it; each check also refreshes the sign-in used to store files) |

Disk layout: `<HOMEROOM_ROOT>\<Family>\<Member>\<folders…>`.

Each family folder contains `.homeroom-family.json`, recording the family id it belongs to.
That file, not the folder name, is how the agent finds a family's folder, so renaming the family
or two families sharing a name is safe. Don't delete it.

## Always on

- **Start with Windows:** from an Administrator PowerShell, run
  `powershell -ExecutionPolicy Bypass -File agent\install-startup.ps1`.
  This registers the "HOMEROOM Agent" scheduled task: it runs as SYSTEM at boot (no login needed),
  `run.cmd` restarts the agent if it exits, and output goes to `agent/agent.log`.
  The agent exits when one of its `.ts` files changes and `run.cmd` restarts it, so code changes
  apply automatically. After changing `.env` or `run.cmd`, run `agent\restart.ps1` as Administrator.
- **Public HTTPS:** Tailscale Funnel proxies `https://asus-tuf.tail9e1a49.ts.net` to `localhost:8787`
  (`tailscale funnel --bg 8787`; check with `tailscale funnel status`). The web app finds it via the
  `VITE_HOMEROOM_AGENT_URL` GitHub variable.

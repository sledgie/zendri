import { app, dialog, type BrowserWindow } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { LocalVideo, RecentVideo, SubtitleFile } from "../src/livetranslate/platform/desktop-api";

/**
 * Local video access.
 *
 * The renderer never sees or sends raw file paths for reading. A file becomes readable only
 * after the user picks it (or its folder) in a native dialog; it then gets a random token and
 * is served at lt-media://file/<token>. Recently Opened keeps paths in the main process only,
 * addressed by an opaque id.
 */

export const MEDIA_SCHEME = "lt-media";

const VIDEO_EXT: Record<string, { mime: string; playable: boolean }> = {
  ".mp4": { mime: "video/mp4", playable: true },
  ".m4v": { mime: "video/mp4", playable: true },
  ".webm": { mime: "video/webm", playable: true },
  ".ogv": { mime: "video/ogg", playable: true },
  ".mov": { mime: "video/quicktime", playable: true }, // plays when the codec is H.264/AAC
  ".mkv": { mime: "video/x-matroska", playable: true }, // plays when the codecs are H.264/VP9/AV1 + AAC/Opus
  ".avi": { mime: "video/x-msvideo", playable: false },
  ".wmv": { mime: "video/x-ms-wmv", playable: false },
  ".flv": { mime: "video/x-flv", playable: false },
  ".mpg": { mime: "video/mpeg", playable: false },
  ".mpeg": { mime: "video/mpeg", playable: false },
  ".ts": { mime: "video/mp2t", playable: false },
  ".3gp": { mime: "video/3gpp", playable: false },
};
const SUB_EXT = new Set([".srt", ".vtt"]);
const MAX_FOLDER_FILES = 500;
const MAX_FOLDER_DEPTH = 3;
const MAX_RECENT = 30;

interface Grant {
  path: string;
  kind: "video" | "subtitle";
  mime: string;
}

const grants = new Map<string, Grant>();
const tokenByPath = new Map<string, string>();

function grant(p: string, kind: Grant["kind"], mime: string): string {
  const existing = tokenByPath.get(p);
  if (existing && grants.has(existing)) return existing;
  const token = crypto.randomBytes(18).toString("base64url");
  grants.set(token, { path: p, kind, mime });
  tokenByPath.set(p, token);
  return token;
}

const idForPath = (p: string) => crypto.createHash("sha256").update(p.toLowerCase()).digest("base64url").slice(0, 22);

/* ───────────── Recently opened (kept in userData, never sent as paths) ───────────── */

interface RecentEntry {
  id: string;
  path: string;
  lastOpenedAt: string;
}

const recentFile = () => path.join(app.getPath("userData"), "recent-videos.json");

function readRecent(): RecentEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(recentFile(), "utf8"));
    return Array.isArray(raw) ? raw.filter((r) => typeof r?.id === "string" && typeof r?.path === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: RecentEntry[]) {
  fs.mkdirSync(path.dirname(recentFile()), { recursive: true });
  fs.writeFileSync(recentFile(), JSON.stringify(list.slice(0, MAX_RECENT), null, 1));
}

/* ───────────── Describing files ───────────── */

function guessLang(subName: string, videoBase: string): string | null {
  // movie.ja.srt, movie.en-US.vtt, movie_ja.srt
  const rest = subName.slice(videoBase.length).replace(/\.(srt|vtt)$/i, "");
  const m = rest.match(/^[._ -]([a-z]{2,3})(?:[-_][A-Za-z]{2,4})?$/i);
  return m ? m[1].toLowerCase() : null;
}

async function sidecarSubtitles(videoPath: string): Promise<SubtitleFile[]> {
  const dir = path.dirname(videoPath);
  const base = path.basename(videoPath, path.extname(videoPath));
  let names: string[] = [];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  return names
    .filter((n) => SUB_EXT.has(path.extname(n).toLowerCase()) && n.toLowerCase().startsWith(base.toLowerCase()))
    .slice(0, 20)
    .map((n) => {
      const ext = path.extname(n).toLowerCase();
      const token = grant(path.join(dir, n), "subtitle", "text/vtt");
      return { token, name: n, lang: guessLang(n, base), format: ext === ".srt" ? "srt" : "vtt", url: `${MEDIA_SCHEME}://file/${token}` };
    });
}

async function describe(p: string, lastOpenedAt: string | null = null): Promise<LocalVideo> {
  const ext = path.extname(p).toLowerCase();
  const info = VIDEO_EXT[ext];
  if (!info) throw new Error(`"${path.basename(p)}" is not a video file Live Translate recognises.`);
  let st: fs.Stats;
  try {
    st = await fsp.stat(p);
  } catch {
    throw new Error(`"${path.basename(p)}" could not be found. It may have been moved, renamed or deleted.`);
  }
  if (!st.isFile()) throw new Error(`"${path.basename(p)}" is not a file.`);
  const token = grant(p, "video", info.mime);
  return {
    token,
    id: idForPath(p),
    name: path.basename(p),
    path: p,
    folder: path.dirname(p),
    sizeBytes: st.size,
    modifiedAt: st.mtime.toISOString(),
    mime: info.mime,
    likelyPlayable: info.playable,
    url: `${MEDIA_SCHEME}://file/${token}`,
    subtitles: await sidecarSubtitles(p),
    lastOpenedAt,
  };
}

async function scanFolder(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, depth: number) => {
    if (out.length >= MAX_FOLDER_FILES || depth > MAX_FOLDER_DEPTH) return;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return; // no permission: skip, respecting the user's file permissions
    }
    for (const e of entries) {
      if (out.length >= MAX_FOLDER_FILES) return;
      if (e.name.startsWith(".") || e.name.startsWith("$")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, depth + 1);
      else if (e.isFile() && VIDEO_EXT[path.extname(e.name).toLowerCase()]) out.push(full);
    }
  };
  await walk(root, 0);
  return out;
}

/* ───────────── Public API (called from IPC handlers) ───────────── */

export async function openVideo(win: BrowserWindow): Promise<LocalVideo[]> {
  const res = await dialog.showOpenDialog(win, {
    title: "Open video",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Videos", extensions: Object.keys(VIDEO_EXT).map((e) => e.slice(1)) },
      { name: "All files", extensions: ["*"] },
    ],
  });
  if (res.canceled) return [];
  const out: LocalVideo[] = [];
  for (const p of res.filePaths.slice(0, 50)) out.push(await describe(p));
  return out;
}

export async function selectFolder(win: BrowserWindow): Promise<{ folder: string; videos: LocalVideo[] } | null> {
  const res = await dialog.showOpenDialog(win, { title: "Select a video folder", properties: ["openDirectory"] });
  if (res.canceled || !res.filePaths[0]) return null;
  const folder = res.filePaths[0];
  const files = await scanFolder(folder);
  const videos: LocalVideo[] = [];
  for (const f of files) {
    try {
      videos.push(await describe(f));
    } catch {
      /* unreadable file: skip */
    }
  }
  return { folder, videos };
}

export async function listRecent(): Promise<RecentVideo[]> {
  return Promise.all(
    readRecent().map(async (r) => {
      try {
        const st = await fsp.stat(r.path);
        return { id: r.id, name: path.basename(r.path), folder: path.dirname(r.path), sizeBytes: st.size, lastOpenedAt: r.lastOpenedAt, exists: true };
      } catch {
        return { id: r.id, name: path.basename(r.path), folder: path.dirname(r.path), sizeBytes: 0, lastOpenedAt: r.lastOpenedAt, exists: false };
      }
    }),
  );
}

export async function openRecent(id: string): Promise<LocalVideo> {
  const r = readRecent().find((x) => x.id === id);
  if (!r) throw new Error("That video is no longer in Recently Opened.");
  return describe(r.path, r.lastOpenedAt);
}

export function forgetRecent(id: string) {
  writeRecent(readRecent().filter((r) => r.id !== id));
}

export function markOpened(token: string) {
  const g = grants.get(token);
  if (!g || g.kind !== "video") throw new Error("Unknown video.");
  const id = idForPath(g.path);
  writeRecent([{ id, path: g.path, lastOpenedAt: new Date().toISOString() }, ...readRecent().filter((r) => r.id !== id)]);
}

export async function statToken(token: string) {
  const g = grants.get(token);
  if (!g) return { exists: false, sizeBytes: 0, modifiedAt: null };
  try {
    const st = await fsp.stat(g.path);
    return { exists: true, sizeBytes: st.size, modifiedAt: st.mtime.toISOString() };
  } catch {
    return { exists: false, sizeBytes: 0, modifiedAt: null };
  }
}

/* ───────────── lt-media:// protocol ───────────── */

export function srtToVtt(srt: string): string {
  const body = srt
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")
    .replace(/^\d+\n(?=\d{2}:\d{2}:\d{2}\.\d{3} -->)/gm, "");
  return `WEBVTT\n\n${body.trim()}\n`;
}

const notFound = (msg: string) => new Response(msg, { status: 404, headers: { "content-type": "text/plain" } });

export async function handleMediaRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.pathname.replace(/^\/+/, "");
  if (url.host !== "file" || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return notFound("Unknown media");
  const g = grants.get(token);
  if (!g) return notFound("This file has not been opened in Live Translate");

  let st: fs.Stats;
  try {
    st = await fsp.stat(g.path);
  } catch {
    return notFound("The file is missing");
  }

  if (g.kind === "subtitle") {
    const text = await fsp.readFile(g.path, "utf8");
    const vtt = g.path.toLowerCase().endsWith(".srt") ? srtToVtt(text) : text;
    return new Response(vtt, { headers: { "content-type": "text/vtt; charset=utf-8", "access-control-allow-origin": "*" } });
  }

  const size = st.size;
  const range = request.headers.get("range");
  const headers: Record<string, string> = {
    "content-type": g.mime,
    "accept-ranges": "bytes",
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
  };
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (m) {
      if (m[1] === "" && m[2] !== "") {
        start = Math.max(0, size - Number(m[2]));
      } else {
        start = Number(m[1] || 0);
        if (m[2]) end = Math.min(size - 1, Number(m[2]));
      }
      if (start >= size || start > end) {
        return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
      }
      status = 206;
      headers["content-range"] = `bytes ${start}-${end}/${size}`;
    }
  }
  headers["content-length"] = String(end - start + 1);
  if (request.method === "HEAD" || size === 0) return new Response(null, { status, headers });
  const stream = Readable.toWeb(fs.createReadStream(g.path, { start, end })) as ReadableStream;
  return new Response(stream, { status, headers });
}

/** Exported for tests: grants and describes one video file. */
export { describe as describeVideoFile };

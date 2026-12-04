import { useSyncExternalStore } from "react";
import type { MediaItem } from "../types";
import type { LocalVideo, RecentVideo } from "../platform/desktop-api";
import type { ApiServerVideo } from "../platform/api";
import { desktop } from "../platform/desktop";

/**
 * Real videos: files picked on this computer (desktop app), Recently Opened, and videos stored
 * on the Family Cloud Server. Local files are never uploaded; only their metadata is registered
 * with the server (name, size, duration and an opaque reference), never the full path.
 */

export interface Probe {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  thumbnail: string | null;
  playable: boolean;
  error: string | null;
}

interface State {
  local: LocalVideo[];
  folder: string | null;
  recent: RecentVideo[];
  server: ApiServerVideo[];
  serverStatus: "idle" | "loading" | "ready" | "error";
  serverError: string | null;
  probes: Record<string, Probe>;
}

let state: State = { local: [], folder: null, recent: [], server: [], serverStatus: "idle", serverError: null, probes: {} };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export function useVideoLibrary(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/* ───────────── Thumbnails & metadata (read from the video itself) ───────────── */

const THUMB_KEY = "lt.thumbs.v1";
const thumbCache: Record<string, { t: string; d: number | null; w: number | null; h: number | null }> = (() => {
  try {
    return JSON.parse(localStorage.getItem(THUMB_KEY) ?? "{}");
  } catch {
    return {};
  }
})();
const saveThumbs = () => {
  const keys = Object.keys(thumbCache);
  for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete thumbCache[k];
  try {
    localStorage.setItem(THUMB_KEY, JSON.stringify(thumbCache));
  } catch {
    /* full: thumbnails are only a cache */
  }
};

const probing = new Set<string>();

/** Loads metadata, then grabs a frame at 10 % as the thumbnail. Also tells us if Chromium can decode it. */
export function probeVideo(key: string, url: string, crossOrigin = true): void {
  if (state.probes[key] || probing.has(key)) return;
  const cached = thumbCache[key];
  if (cached) {
    set({ probes: { ...state.probes, [key]: { durationSec: cached.d, width: cached.w, height: cached.h, thumbnail: cached.t, playable: true, error: null } } });
    return;
  }
  probing.add(key);
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "metadata";
  if (crossOrigin) v.crossOrigin = "anonymous";
  const finish = (p: Probe) => {
    probing.delete(key);
    v.removeAttribute("src");
    v.load();
    set({ probes: { ...state.probes, [key]: p } });
    if (p.thumbnail) {
      thumbCache[key] = { t: p.thumbnail, d: p.durationSec, w: p.width, h: p.height };
      saveThumbs();
    }
  };
  const timeout = window.setTimeout(() => finish({ durationSec: null, width: null, height: null, thumbnail: null, playable: true, error: null }), 15000);
  v.onerror = () => {
    window.clearTimeout(timeout);
    const code = v.error?.code;
    finish({
      durationSec: null,
      width: null,
      height: null,
      thumbnail: null,
      playable: false,
      error: code === 4 ? "Format or codec not supported" : code === 2 ? "Couldn't be read" : "Couldn't be opened",
    });
  };
  v.onloadedmetadata = () => {
    const d = Number.isFinite(v.duration) ? v.duration : null;
    v.currentTime = d ? Math.min(d * 0.1, 30) : 0;
  };
  v.onseeked = () => {
    window.clearTimeout(timeout);
    let thumb: string | null = null;
    try {
      const c = document.createElement("canvas");
      const w = 320;
      c.width = w;
      c.height = Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16));
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
      thumb = c.toDataURL("image/jpeg", 0.7);
    } catch {
      /* cross-origin without CORS: no thumbnail */
    }
    finish({
      durationSec: Number.isFinite(v.duration) ? v.duration : null,
      width: v.videoWidth || null,
      height: v.videoHeight || null,
      thumbnail: thumb,
      playable: true,
      error: null,
    });
  };
  v.src = url;
}

/* ───────────── Desktop actions ───────────── */

const merge = (videos: LocalVideo[]) => {
  const byId = new Map(state.local.map((v) => [v.id, v]));
  videos.forEach((v) => byId.set(v.id, v));
  return [...byId.values()];
};

export async function openVideoFiles(): Promise<LocalVideo[]> {
  if (!desktop) throw new Error("Opening files from this computer needs the Live Translate desktop app.");
  const picked = await desktop.media.openVideo();
  if (picked.length) set({ local: merge(picked) });
  return picked;
}

export async function selectVideoFolder(): Promise<number | null> {
  if (!desktop) throw new Error("Selecting folders needs the Live Translate desktop app.");
  const res = await desktop.media.selectFolder();
  if (!res) return null;
  set({ local: res.videos, folder: res.folder });
  return res.videos.length;
}

export async function refreshRecent(): Promise<void> {
  if (!desktop) return;
  set({ recent: await desktop.media.recent() });
}

export async function openRecent(id: string): Promise<LocalVideo> {
  if (!desktop) throw new Error("Needs the desktop app.");
  const v = await desktop.media.openRecent(id);
  set({ local: merge([v]) });
  return v;
}

export async function forgetRecent(id: string) {
  await desktop?.media.forgetRecent(id);
  await refreshRecent();
}

/* ───────────── Server videos ───────────── */

type Request = <T>(path: string, opts?: { method?: string; body?: unknown }) => Promise<T>;

export async function loadServerVideos(request: Request) {
  set({ serverStatus: "loading", serverError: null });
  try {
    const list = await request<ApiServerVideo[]>("/api/videos/server");
    set({ server: list, serverStatus: "ready" });
  } catch (err) {
    set({ serverStatus: "error", serverError: err instanceof Error ? err.message : "Couldn't load server videos" });
  }
}

/** A signed, time-limited link from the HOMEROOM agent that stores the family's files. */
export async function serverVideoLink(fileId: string, token: string): Promise<string> {
  const agent = (import.meta.env.VITE_HOMEROOM_AGENT_URL as string | undefined)?.replace(/\/+$/, "");
  if (!agent) throw new Error("This build doesn't know the Family Cloud file server address (VITE_HOMEROOM_AGENT_URL).");
  let res: Response;
  try {
    res = await fetch(`${agent}/files/${encodeURIComponent(fileId)}/link`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error("The Family Cloud file server can't be reached.");
  }
  const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !data?.url) throw new Error(data?.error ?? `The file server refused the request (${res.status}).`);
  return /^https?:/.test(data.url) ? data.url : `${agent}${data.url}`;
}

/* ───────────── As MediaItems for the player/session ───────────── */

const mimeRes = (h: number | null): MediaItem["resolution"] => (h && h >= 2000 ? "4K" : h && h >= 1000 ? "1080p" : "720p");

export function localToMedia(v: LocalVideo, probe?: Probe): MediaItem {
  return {
    id: `file:${v.id}`,
    title: v.name.replace(/\.[^.]+$/, ""),
    fileName: v.name,
    folder: v.folder,
    channel: "This computer",
    sourceLang: "ja",
    durationSec: probe?.durationSec ?? 0,
    sizeBytes: v.sizeBytes,
    resolution: mimeRes(probe?.height ?? null),
    uploadedAt: v.modifiedAt,
    thumbnail: probe?.thumbnail ?? "",
    clip: "",
    description: v.path,
    tags: [],
    tracks: v.subtitles.map((s, i) => ({
      id: `${v.id}-sub-${i}`,
      lang: (s.lang ?? "en") as MediaItem["sourceLang"],
      kind: "external" as const,
      label: s.name,
      isDefault: false,
      cueCount: 0,
    })),
    cues: [],
    real: {
      kind: "file",
      src: v.url,
      token: v.token,
      mime: v.mime,
      path: v.path,
      unsupportedHint: !v.likelyPlayable,
      lastOpenedAt: v.lastOpenedAt,
      subtitles: v.subtitles.map((s) => ({ url: s.url, lang: s.lang, label: s.lang ? `${s.lang.toUpperCase()} · ${s.name}` : s.name })),
    },
  };
}

export function serverToMedia(v: ApiServerVideo, src: string, probe?: Probe): MediaItem {
  return {
    id: `server:${v.file_id}`,
    title: v.name.replace(/\.[^.]+$/, ""),
    fileName: v.name,
    folder: v.folder ?? "Family Cloud",
    channel: v.owner_name ?? "Family Cloud",
    sourceLang: "ja",
    durationSec: probe?.durationSec ?? 0,
    sizeBytes: v.size_bytes,
    resolution: mimeRes(probe?.height ?? null),
    uploadedAt: v.created_at,
    thumbnail: probe?.thumbnail ?? "",
    clip: "",
    description: "",
    tags: [],
    tracks: [],
    cues: [],
    real: { kind: "server", src, serverFileId: v.file_id, lastOpenedAt: v.last_opened_at },
  };
}

export function streamMedia(): MediaItem {
  return {
    id: `stream:${Date.now().toString(36)}`,
    title: "Shared browser tab",
    fileName: "",
    folder: "",
    channel: "Your browser",
    sourceLang: "ja",
    durationSec: 0,
    sizeBytes: 0,
    resolution: "1080p",
    uploadedAt: new Date().toISOString(),
    thumbnail: "",
    clip: "",
    description: "",
    tags: [],
    tracks: [],
    cues: [],
    real: { kind: "stream" },
  };
}

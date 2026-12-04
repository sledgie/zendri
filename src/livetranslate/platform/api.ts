import { desktop } from "./desktop";

/**
 * Client for the Live Translate API (FastAPI, livetranslate-api/).
 *
 *  - Desktop app: talks to the API on the same computer (default http://127.0.0.1:8788).
 *  - Remote family devices: VITE_LT_API_URL, or the HOMEROOM agent's public URL + "/lt"
 *    (the agent forwards /lt/* and the WebSocket to the API on the server).
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let basePromise: Promise<string> | null = null;

export function apiBase(): Promise<string> {
  if (!basePromise) {
    basePromise = (async () => {
      if (desktop) return (await desktop.config.apiUrl()).replace(/\/+$/, "");
      const explicit = import.meta.env.VITE_LT_API_URL as string | undefined;
      if (explicit) return explicit.replace(/\/+$/, "");
      const agent = import.meta.env.VITE_HOMEROOM_AGENT_URL as string | undefined;
      if (agent && !/localhost|127\.0\.0\.1/.test(agent)) return `${agent.replace(/\/+$/, "")}/lt`;
      return "http://127.0.0.1:8788";
    })();
  }
  return basePromise;
}

export async function wsUrl(path: string): Promise<string> {
  return (await apiBase()).replace(/^http/, "ws") + path;
}

export async function apiRequest<T>(path: string, opts: { method?: string; body?: unknown; token?: string | null; signal?: AbortSignal; timeoutMs?: number; keepalive?: boolean } = {}): Promise<T> {
  const base = await apiBase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 12_000);
  opts.signal?.addEventListener("abort", () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(base + path, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
      keepalive: opts.keepalive,
    });
  } catch {
    throw new ApiError(0, "The Live Translate server can't be reached.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data && typeof data === "object" && "detail" in data ? (data as { detail: unknown }).detail : null;
    const msg = typeof detail === "string" ? detail : Array.isArray(detail) ? "The request was not valid." : `Server error (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

/* ───────────── API shapes (mirror livetranslate-api/app/schemas.py) ───────────── */

export type ApiSourceType = "local" | "server" | "browser" | "stream" | "microphone";
export type ApiSessionStatus = "created" | "starting" | "active" | "paused" | "ended" | "failed";

export interface ApiTranslationSession {
  id: string;
  user_id: string;
  source_type: ApiSourceType;
  source_id: string;
  source_title: string;
  original_lang: string;
  target_lang: string;
  subtitle_mode: string;
  status: ApiSessionStatus;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface ApiMetric {
  value: number | null;
  note?: string | null;
}

export interface ApiSystemStatus {
  host: string;
  cpu_percent: ApiMetric;
  memory_percent: ApiMetric;
  memory_used_gb: number;
  memory_total_gb: number;
  gpu: { available: boolean; name: string | null; utilization_percent: ApiMetric; memory_used_gb: ApiMetric; memory_total_gb: ApiMetric };
  active_translation_sessions: number;
  active_browser_sessions: number;
  connected_clients: number;
  speech_engine: { installed: boolean; note: string };
  database: { ok: boolean; note?: string | null };
}

export interface ApiVideo {
  id: string;
  user_id: string;
  source: "local" | "server";
  file_name: string;
  storage_ref: string;
  server_file_id: string | null;
  duration_sec: number | null;
  size_bytes: number | null;
  mime_type: string | null;
  created_at: string;
  last_opened_at: string | null;
}

export interface ApiServerVideo {
  file_id: string;
  name: string;
  size_bytes: number;
  folder: string | null;
  owner_name: string | null;
  created_at: string;
  last_opened_at: string | null;
}

export interface ApiLanguage {
  code: string;
  name: string;
  native: string;
  speech_model_installed: boolean;
  translation_model_installed: boolean;
}

export interface ApiBookmark {
  id: string;
  url: string;
  title: string;
  created_at: string;
}

export interface ApiHistoryItem {
  id: string;
  session_id: string | null;
  video_title: string;
  source_type: ApiSourceType;
  original_lang: string;
  target_lang: string;
  duration_sec: number;
  status: "completed" | "stopped" | "failed";
  created_at: string;
}

export interface ApiBrowserSession {
  id: string;
  user_id: string;
  name: string;
  device: string;
  status: "active" | "closed";
  created_at: string;
  last_activity_at: string;
}

import type { Mat3 } from "./math";

/**
 * Client for the stitching routes of the Live Translate API on the home PC (livetranslate-api, /api/stitch/*).
 * Reached the same way as Live Translate: VITE_LT_API_URL, else the HOMEROOM agent's public URL + "/lt"
 * (the agent forwards /lt/api/* to the API), else the API on this computer.
 */

function apiBase(): string {
  const explicit = import.meta.env.VITE_LT_API_URL as string | undefined;
  if (explicit) return explicit.replace(/\/+$/, "");
  const agent = import.meta.env.VITE_HOMEROOM_AGENT_URL as string | undefined;
  if (agent && !/localhost|127\.0\.0\.1/.test(agent)) return `${agent.replace(/\/+$/, "")}/lt`;
  return "http://127.0.0.1:8788";
}

const BASE = apiBase();

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, signal: ctrl.signal });
  } catch {
    throw new ApiError(0, "Can't reach the stitching server. The home PC needs to be on and connected.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = `The server answered ${res.status}.`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail);
  }
  return res;
}

const json = async <T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> => (await call(path, init, timeoutMs)).json() as Promise<T>;

const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export interface ServerStatus {
  enabled: boolean;
  ready: boolean;
  note: string;
  max_shots: number;
  max_shot_mb: number;
  widths: number[];
}

export interface StitchResult {
  width: number;
  height: number;
  shots: number;
  aligned: number;
  fov_deg: number;
  coverage: number;
  warnings: string[];
  seconds: number;
}

export interface Job {
  id: string;
  state: "uploading" | "queued" | "running" | "done" | "failed";
  progress: number;
  stage: string;
  error: string | null;
  shots: number[];
  result: StitchResult | null;
}

export const stitchApi = {
  status: () => json<ServerStatus>("/api/stitch/status", undefined, 8_000),
  create: (fovDeg: number) => json<Job>("/api/stitch/jobs", post({ fov_deg: fovDeg })),
  job: (id: string) => json<Job>(`/api/stitch/jobs/${id}`),
  upload: (id: string, index: number, rotation: Mat3, photo: Blob) =>
    json<Job>(
      `/api/stitch/jobs/${id}/shots/${index}?r=${rotation.map((x) => x.toFixed(6)).join(",")}`,
      { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: photo },
      60_000,
    ),
  removeShot: (id: string, index: number) => json<Job>(`/api/stitch/jobs/${id}/shots/${index}`, { method: "DELETE" }),
  start: (id: string, width: number) => json<Job>(`/api/stitch/jobs/${id}/start`, post({ width })),
  result: async (id: string, preview: boolean) => (await call(`/api/stitch/jobs/${id}/result${preview ? "?preview=1" : ""}`, {}, 120_000)).blob(),
  remove: (id: string) => call(`/api/stitch/jobs/${id}`, { method: "DELETE" }).then(() => undefined),
};

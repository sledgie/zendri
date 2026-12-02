/**
 * Google Photos Picker API (https://developers.google.com/photos/picker).
 * The browser signs the user in to Google (scope photospicker.mediaitems.readonly) and
 * passes the short-lived Google access token here; the agent talks to Google directly.
 */
const PICKER = "https://photospicker.googleapis.com/v1";

export class GoogleError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function google<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${PICKER}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
  if (res.status === 401) throw new GoogleError(401, "Your Google sign-in expired. Connect Google Photos again.");
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`Google Photos ${init.method ?? "GET"} ${path} -> ${res.status} ${detail.slice(0, 300)}`);
    throw new GoogleError(res.status === 404 ? 404 : 502, res.status === 404 ? "That Google Photos session has ended" : "Google Photos didn't respond as expected");
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export interface PickingSession {
  id: string;
  pickerUri: string;
  mediaItemsSet?: boolean;
  pollingConfig?: { pollInterval?: string; timeoutIn?: string };
  expireTime?: string;
}

export interface PickedItem {
  id: string;
  createTime?: string;
  type?: "PHOTO" | "VIDEO" | "TYPE_UNSPECIFIED";
  mediaFile: { baseUrl: string; mimeType?: string; filename?: string };
}

/** Session ids are opaque; keep them to a safe character set before putting them in a URL. */
export function validSessionId(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(id);
}

export const createSession = (token: string) =>
  google<PickingSession>(token, "/sessions", { method: "POST", body: JSON.stringify({ pickingConfig: { maxItemCount: "2000" } }) });

export const getSession = (token: string, id: string) => google<PickingSession>(token, `/sessions/${id}`);

export const deleteSession = (token: string, id: string) => google<void>(token, `/sessions/${id}`, { method: "DELETE" }).catch(() => {});

/** Everything the user picked in a session. */
export async function listPicked(token: string, sessionId: string): Promise<PickedItem[]> {
  const out: PickedItem[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ sessionId, pageSize: "100" });
    if (pageToken) q.set("pageToken", pageToken);
    const page = await google<{ mediaItems?: PickedItem[]; nextPageToken?: string }>(token, `/mediaItems?${q}`);
    out.push(...(page.mediaItems ?? []));
    pageToken = page.nextPageToken ?? "";
  } while (pageToken && out.length < 5000);
  return out;
}

/** Only ever download from Google's media servers. */
function isGoogleMedia(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname.endsWith(".googleusercontent.com") || u.hostname.endsWith(".google.com"));
  } catch {
    return false;
  }
}

/** Start downloading the original file (photos with metadata, videos as the full video). */
export async function downloadPicked(token: string, item: PickedItem): Promise<Response> {
  const base = item.mediaFile?.baseUrl;
  if (!base || !isGoogleMedia(base)) throw new Error("Unexpected download address from Google");
  const res = await fetch(`${base}=${item.type === "VIDEO" ? "dv" : "d"}`, { headers: { Authorization: `Bearer ${token}` } });
  // Base URLs and the Google token both last about an hour: either way, stop the import.
  if (res.status === 401 || res.status === 403) throw new GoogleError(401, "Google access expired");
  if (!res.ok || !res.body) throw new Error(item.type === "VIDEO" ? "Google couldn't provide this video (it may still be processing)" : `Google returned ${res.status}`);
  return res;
}

/** "5s" / "1.5s" → milliseconds. */
export function durationMs(d: string | undefined, fallback: number): number {
  const m = d?.match(/^([\d.]+)s$/);
  return m ? Math.max(1000, Math.round(parseFloat(m[1]) * 1000)) : fallback;
}

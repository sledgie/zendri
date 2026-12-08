/** Talks to the Zendri Space agent: the helper on the PC that stores the family files. */
import type { DbFile } from "./files";

const AGENT_URL = import.meta.env.VITE_HOMEROOM_AGENT_URL?.replace(/\/+$/, "");

/** True when this build knows where the agent is. */
export const agentConfigured = Boolean(AGENT_URL);

async function call<T>(path: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  if (!AGENT_URL) throw new Error("VITE_HOMEROOM_AGENT_URL is not set");
  const res = await fetch(`${AGENT_URL}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Agent returned ${res.status}`);
  return body as T;
}

/** Create a folder (database row + real folder on the drive). Returns the new row. */
export function createFolder(accessToken: string, name: string, parentId: string | null) {
  return call<DbFile>("/folders", accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, parentId }),
  });
}

export interface DriveStorage {
  /** bytes */
  total: number;
  /** bytes */
  free: number;
}

/** Capacity and free space of the drive holding the family files. */
export function getStorage(accessToken: string) {
  return call<DriveStorage>("/storage", accessToken);
}

/** Make sure the signed-in user's family has its folder on the drive (idempotent). */
export function ensureFamilyFolder(accessToken: string) {
  return call<{ folder: string; created: boolean }>("/family/ensure", accessToken, { method: "POST" });
}

/**
 * Upload one file into `parentId` (null = top of My Files). Reports progress 0–1 and can be
 * cancelled with `signal`. Resolves to the new `files` row (the name may get " (2)" added).
 */
export function uploadFile(
  accessToken: string,
  file: File,
  parentId: string | null,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal
): Promise<DbFile> {
  return new Promise((resolve, reject) => {
    if (!AGENT_URL) return reject(new Error("VITE_HOMEROOM_AGENT_URL is not set"));
    const q = new URLSearchParams({ name: file.name });
    if (parentId) q.set("parentId", parentId);
    // XMLHttpRequest rather than fetch: it reports upload progress.
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${AGENT_URL}/files?${q}`);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: { error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as DbFile);
      else reject(new Error(body.error ?? `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Couldn't reach the home drive"));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/**
 * Write new contents over an existing file (the PDF editor's Save). The file keeps its id,
 * name and shares; the previous contents go to the Recycle Bin. Resolves to the updated row.
 */
export function replaceFileContents(accessToken: string, fileId: string, contents: Blob, onProgress: (fraction: number) => void = () => {}): Promise<DbFile> {
  return new Promise((resolve, reject) => {
    if (!AGENT_URL) return reject(new Error("VITE_HOMEROOM_AGENT_URL is not set"));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${AGENT_URL}/files/${fileId}/replace`);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: { error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as DbFile);
      else reject(new Error(body.error ?? `Saving failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Couldn't reach the home drive"));
    xhr.send(contents);
  });
}

export interface FileLinks {
  /** absolute URL to show the file inline (img/video/iframe src) */
  url: string;
  /** absolute URL that makes the browser save the file */
  downloadUrl: string;
}

/** Short-lived (1 hour) links for reading a file from the home drive. */
export async function getFileLinks(accessToken: string, fileId: string): Promise<FileLinks> {
  const r = await call<{ url: string; downloadUrl: string }>(`/files/${fileId}/link`, accessToken, { method: "POST" });
  return { url: `${AGENT_URL}${r.url}`, downloadUrl: `${AGENT_URL}${r.downloadUrl}` };
}

/** Links for many files at once; `thumbUrl` is set for images the agent can thumbnail. */
export async function getFileLinksBatch(accessToken: string, ids: string[]): Promise<Record<string, FileLinks & { thumbUrl: string | null }>> {
  const r = await call<{ links: Record<string, { url: string; downloadUrl: string; thumbUrl: string | null }> }>("/files/links", accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  const out: Record<string, FileLinks & { thumbUrl: string | null }> = {};
  for (const [id, l] of Object.entries(r.links)) {
    out[id] = { url: `${AGENT_URL}${l.url}`, downloadUrl: `${AGENT_URL}${l.downloadUrl}`, thumbUrl: l.thumbUrl ? `${AGENT_URL}${l.thumbUrl}` : null };
  }
  return out;
}

const post = <T>(path: string, accessToken: string, body?: unknown) =>
  call<T>(path, accessToken, {
    method: "POST",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

/** Rename a file or folder (database + drive). Returns the updated row; the name may get " (2)". */
export const renameItem = (accessToken: string, id: string, name: string) => post<DbFile>(`/files/${id}/rename`, accessToken, { name });
/** Move to the Recycle Bin (with everything inside, for folders). */
export const trashItem = (accessToken: string, id: string) => post<{ ok: true }>(`/files/${id}/trash`, accessToken);
/** Bring back from the Recycle Bin. */
export const restoreItem = (accessToken: string, id: string) => post<{ ok: true; name: string; parentId: string | null }>(`/files/${id}/restore`, accessToken);
/** Delete permanently (only for items already in the Recycle Bin). */
export const purgeItem = (accessToken: string, id: string) => post<{ ok: true }>(`/files/${id}/purge`, accessToken);

/* ─────────────── Google Photos import ─────────────── */

export interface GoogleSession {
  id: string;
  pickerUri: string;
  pollMs: number;
  timeoutMs: number;
}
export interface ImportProgress {
  id: string;
  total: number;
  imported: number;
  skipped: number;
  failed: { name: string; reason: string }[];
  current: string[];
  finished: boolean;
  error: string | null;
}

/** Start a Google Photos Picker session (the agent talks to Google). */
export const createGoogleSession = (accessToken: string, googleToken: string) => post<GoogleSession>("/google/sessions", accessToken, { googleToken });
/** Has the user finished picking? */
export const googleSessionStatus = (accessToken: string, googleToken: string, sessionId: string) =>
  post<{ mediaItemsSet: boolean }>(`/google/sessions/${encodeURIComponent(sessionId)}/status`, accessToken, { googleToken });
/** Start copying the picked items into a folder; returns a job to watch. */
export const startGoogleImport = (accessToken: string, googleToken: string, sessionId: string, parentId: string | null) =>
  post<{ jobId: string; total: number }>("/google/import", accessToken, { googleToken, sessionId, parentId });
export const googleImportProgress = (accessToken: string, jobId: string) => call<ImportProgress>(`/google/import/${jobId}`, accessToken);

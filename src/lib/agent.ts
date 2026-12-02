/** Talks to the HOMEROOM agent: the helper on the PC that stores the family files. */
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

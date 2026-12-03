import { useSyncExternalStore } from "react";
import type { ImportProgress } from "./agent";

/**
 * Google Photos imports running on the home PC. The app keeps checking their progress for
 * as long as Zendri Space is open (not just while the dialog is), because each check also hands
 * the PC a fresh sign-in token for storing the files. Job ids survive a page reload.
 */
const KEY = "homeroom.imports";

const progress = new Map<string, ImportProgress>();
const listeners = new Set<() => void>();
let ids: string[] = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
})();

const save = () => localStorage.setItem(KEY, JSON.stringify(ids));
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function trackImport(jobId: string, initial: ImportProgress) {
  if (!ids.includes(jobId)) ids = [...ids, jobId];
  progress.set(jobId, initial);
  save();
  notify();
}

/** Jobs still being watched. */
export const activeImports = () => ids;

export function updateImport(jobId: string, p: ImportProgress) {
  progress.set(jobId, p);
  if (p.finished) untrackImport(jobId);
  else notify();
}

export function untrackImport(jobId: string) {
  ids = ids.filter((x) => x !== jobId);
  save();
  notify();
}

export function useImportProgress(jobId: string | null): ImportProgress | null {
  return useSyncExternalStore(subscribe, () => (jobId ? progress.get(jobId) ?? null : null));
}

export function useActiveImportCount(): number {
  return useSyncExternalStore(subscribe, () => ids.length);
}

import { useEffect, useSyncExternalStore } from "react";
import type { FileItem } from "../types";
import { supabase } from "./supabase";
import { agentConfigured, getFileLinksBatch } from "./agent";

/**
 * Photo thumbnails for file cards. Cards ask for their thumbnail; requests made in the
 * same moment are batched into one call to the agent. Links last an hour on the agent,
 * so cached entries are refreshed a little before that.
 */
const TTL_MS = 50 * 60 * 1000;
const BATCH = 50;

interface Entry {
  url: string | null; // null = no thumbnail for this file
  expires: number;
}

const cache = new Map<string, Entry>();
const inFlight = new Set<string>();
const queued = new Map<string, string>(); // cache key -> file id
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

async function flush() {
  timer = undefined;
  const batch = [...queued.entries()];
  queued.clear();
  if (!batch.length) return;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  for (let i = 0; i < batch.length; i += BATCH) {
    const chunk = batch.slice(i, i + BATCH);
    try {
      const links = token ? await getFileLinksBatch(token, chunk.map(([, id]) => id)) : {};
      for (const [key, id] of chunk) cache.set(key, { url: links[id]?.thumbUrl ?? null, expires: Date.now() + TTL_MS });
    } catch (e) {
      console.warn("Thumbnails unavailable", e);
      // Try again in a minute rather than hammering an unreachable drive.
      for (const [key] of chunk) cache.set(key, { url: null, expires: Date.now() + 60_000 });
    } finally {
      chunk.forEach(([key]) => inFlight.delete(key));
    }
    notify();
  }
}

function request(key: string, id: string) {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  queued.set(key, id);
  timer ??= setTimeout(() => void flush(), 60);
}

/** URL of a small preview image for `file`, or undefined while loading / when there is none. */
export function useThumbUrl(file: FileItem | undefined): string | undefined {
  const eligible = agentConfigured && !!file && file.kind === "image" && !file.image;
  // Renames change the file's path on disk, so include `modified` in the key.
  const key = eligible ? `${file.id}|${file.modified}` : null;
  const entry = useSyncExternalStore(subscribe, () => (key ? cache.get(key) : undefined));
  const stale = !!key && (!entry || entry.expires < Date.now());
  useEffect(() => {
    if (key && stale && file) request(key, file.id);
  }, [key, stale, file]);
  return entry?.url ?? undefined;
}

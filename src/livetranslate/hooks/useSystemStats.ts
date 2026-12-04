import { useEffect, useSyncExternalStore } from "react";
import { desktop } from "../platform/desktop";
import type { ApiSystemStatus } from "../platform/api";
import { useBackend } from "../state/BackendContext";

/**
 * Real system metrics, never simulated.
 *  - Signed in and the server is reachable: the Family Cloud Server's own numbers (/api/system/status).
 *  - Otherwise, in the desktop app: this computer's numbers (the desktop app runs on the server PC).
 *  - Otherwise: nothing is available, and the UI says so.
 * A metric the OS or driver doesn't expose is null ("not available"), which is not the same as 0.
 */

export interface SystemSnapshot {
  source: "server" | "desktop" | "none";
  host: string | null;
  cpu: number | null;
  memory: number | null;
  memUsedGb: number | null;
  memTotalGb: number | null;
  gpuAvailable: boolean;
  gpuName: string | null;
  gpu: number | null;
  gpuNote: string | null;
  gpuMemUsedGb: number | null;
  gpuMemTotalGb: number | null;
  /** Active translation sessions on the server (null when unknown). */
  sessions: number | null;
  browserSessions: number | null;
  speechEngineInstalled: boolean | null;
  gpuHistory: number[];
  cpuHistory: number[];
  updatedAt: number | null;
}

const EMPTY: SystemSnapshot = {
  source: "none",
  host: null,
  cpu: null,
  memory: null,
  memUsedGb: null,
  memTotalGb: null,
  gpuAvailable: false,
  gpuName: null,
  gpu: null,
  gpuNote: null,
  gpuMemUsedGb: null,
  gpuMemTotalGb: null,
  sessions: null,
  browserSessions: null,
  speechEngineInstalled: null,
  gpuHistory: [],
  cpuHistory: [],
  updatedAt: null,
};

let snapshot: SystemSnapshot = EMPTY;
const listeners = new Set<() => void>();
const publish = (next: Omit<SystemSnapshot, "gpuHistory" | "cpuHistory">) => {
  const push = (hist: number[], v: number | null) => (v === null ? hist : [...hist.slice(-39), v]);
  snapshot = { ...next, gpuHistory: push(snapshot.gpuHistory, next.gpu), cpuHistory: push(snapshot.cpuHistory, next.cpu) };
  listeners.forEach((l) => l());
};

export function useSystemStats(): SystemSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

/** Mounted once (AppShell): polls the best available source every 3 s. */
export function useSystemStatsDriver() {
  const backend = useBackend();
  const connected = backend.status === "connected";
  const request = backend.request;
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (connected) {
        try {
          const s = await request<ApiSystemStatus>("/api/system/status");
          if (!alive) return;
          publish({
            source: "server",
            host: s.host,
            cpu: s.cpu_percent.value,
            memory: s.memory_percent.value,
            memUsedGb: s.memory_used_gb,
            memTotalGb: s.memory_total_gb,
            gpuAvailable: s.gpu.available,
            gpuName: s.gpu.name,
            gpu: s.gpu.utilization_percent.value,
            gpuNote: s.gpu.utilization_percent.note ?? null,
            gpuMemUsedGb: s.gpu.memory_used_gb.value,
            gpuMemTotalGb: s.gpu.memory_total_gb.value,
            sessions: s.active_translation_sessions,
            browserSessions: s.active_browser_sessions,
            speechEngineInstalled: s.speech_engine.installed,
            updatedAt: Date.now(),
          });
          return;
        } catch {
          /* fall through to local metrics */
        }
      }
      if (desktop) {
        try {
          const m = await desktop.system.metrics();
          if (!alive) return;
          publish({
            source: "desktop",
            host: "This computer",
            cpu: m.cpuPercent.value,
            memory: m.memoryPercent.value,
            memUsedGb: m.memoryUsedGb,
            memTotalGb: m.memoryTotalGb,
            gpuAvailable: m.gpu.available,
            gpuName: m.gpu.name,
            gpu: m.gpu.utilizationPercent.value,
            gpuNote: m.gpu.utilizationPercent.note ?? null,
            gpuMemUsedGb: m.gpu.memoryUsedGb.value,
            gpuMemTotalGb: m.gpu.memoryTotalGb.value,
            sessions: null,
            browserSessions: m.browserTabs > 0 ? 1 : 0,
            speechEngineInstalled: null,
            updatedAt: Date.now(),
          });
          return;
        } catch {
          /* fall through */
        }
      }
      if (alive) publish({ ...EMPTY, updatedAt: Date.now() });
    };
    void poll();
    const id = window.setInterval(poll, 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [connected, request]);
}

/** "42%" or "—" (not available). */
export const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v)}%`);
export const gb = (used: number | null, total: number | null) => (used === null || total === null ? "—" : `${used.toFixed(1)} / ${total.toFixed(0)} GB`);

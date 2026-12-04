import { execFile } from "node:child_process";
import os from "node:os";
import type { LocalMetrics, Metric } from "../src/livetranslate/platform/desktop-api";

/**
 * Real metrics for this computer. GPU numbers come from nvidia-smi when an NVIDIA driver
 * is installed; otherwise they are reported as unavailable (null), never as 0.
 */

let lastCpu = os.cpus().map((c) => c.times);

function cpuPercent(): Metric {
  const now = os.cpus().map((c) => c.times);
  let idle = 0;
  let total = 0;
  now.forEach((t, i) => {
    const p = lastCpu[i] ?? t;
    const d = (k: keyof typeof t) => t[k] - p[k];
    const tot = d("user") + d("nice") + d("sys") + d("idle") + d("irq");
    idle += d("idle");
    total += tot;
  });
  lastCpu = now;
  if (total <= 0) return { value: null, note: "Measuring…" };
  return { value: Math.round((1 - idle / total) * 1000) / 10 };
}

interface GpuReading {
  name: string;
  util: number | null;
  memUsedMb: number | null;
  memTotalMb: number | null;
}

let gpuCache: { at: number; reading: GpuReading | null; error: string | null } = { at: 0, reading: null, error: null };

function queryNvidiaSmi(): Promise<GpuReading | null> {
  return new Promise((resolve) => {
    execFile(
      "nvidia-smi",
      ["--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
      { timeout: 4000, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve(null);
        const line = stdout.split(/\r?\n/).find((l) => l.trim());
        if (!line) return resolve(null);
        const [name, util, used, total] = line.split(",").map((s) => s.trim());
        const num = (s: string) => (/^\d+(\.\d+)?$/.test(s) ? Number(s) : null); // "[N/A]" → null
        resolve({ name, util: num(util), memUsedMb: num(used), memTotalMb: num(total) });
      },
    );
  });
}

async function gpu() {
  if (Date.now() - gpuCache.at > 2500) {
    const reading = await queryNvidiaSmi();
    gpuCache = { at: Date.now(), reading, error: reading ? null : "No NVIDIA driver tools found" };
  }
  return gpuCache;
}

export async function localMetrics(browserTabs: number): Promise<LocalMetrics> {
  const total = os.totalmem();
  const free = os.freemem();
  const g = await gpu();
  const r = g.reading;
  const unavailable = (note: string): Metric => ({ value: null, note });
  return {
    cpuPercent: cpuPercent(),
    memoryPercent: { value: Math.round(((total - free) / total) * 1000) / 10 },
    memoryUsedGb: Math.round(((total - free) / 1024 ** 3) * 10) / 10,
    memoryTotalGb: Math.round((total / 1024 ** 3) * 10) / 10,
    gpu: {
      available: !!r,
      name: r?.name ?? null,
      utilizationPercent: r && r.util !== null ? { value: r.util } : unavailable(r ? "Driver does not report utilisation" : "Not available on this computer"),
      memoryUsedGb: r && r.memUsedMb !== null ? { value: Math.round((r.memUsedMb / 1024) * 10) / 10 } : unavailable("Not reported"),
      memoryTotalGb: r && r.memTotalMb !== null ? { value: Math.round((r.memTotalMb / 1024) * 10) / 10 } : unavailable("Not reported"),
    },
    browserTabs,
  };
}

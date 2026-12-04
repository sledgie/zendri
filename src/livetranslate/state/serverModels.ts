import { useCallback, useEffect, useState } from "react";
import { useBackend } from "./BackendContext";

export interface ServerModel {
  id: string;
  kind: "speech" | "translation";
  name: string;
  description: string;
  size_bytes: number;
  license: string;
  source: string;
  state: "installed" | "not_installed" | "downloading" | "error";
  progress: number | null;
  error: string | null;
}
export interface ServerModels {
  engine: { state: string; device: string | null; message: string | null };
  models: ServerModel[];
}

/** The speech/translation models on the Family Cloud server (null until the server answers). */
export function useServerModels() {
  const backend = useBackend();
  const online = backend.status === "connected";
  const [data, setData] = useState<ServerModels | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await backend.request<ServerModels>("/api/models"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the server's models");
    }
  }, [backend]);

  const downloading = !!data?.models.some((m) => m.state === "downloading");
  useEffect(() => {
    if (!online) {
      setData(null);
      return;
    }
    void refresh();
    const id = window.setInterval(() => void refresh(), downloading ? 1500 : 15_000);
    return () => window.clearInterval(id);
  }, [online, refresh, downloading]);

  const act = useCallback(
    async (id: string, action: "install" | "remove") => {
      await backend.request(action === "install" ? `/api/models/${id}/install` : `/api/models/${id}`, { method: action === "install" ? "POST" : "DELETE" });
      await refresh();
    },
    [backend, refresh],
  );

  const warmup = useCallback(async () => {
    await backend.request("/api/models/warmup", { method: "POST" });
    await refresh();
  }, [backend, refresh]);

  return { online, data, error, refresh, act, warmup };
}

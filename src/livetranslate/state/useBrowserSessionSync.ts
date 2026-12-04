import { useEffect } from "react";
import { isDesktop } from "../platform/desktop";
import type { ApiBrowserSession } from "../platform/api";
import { useBackend } from "./BackendContext";

/**
 * While signed in and connected, this window is registered as one browser session on the
 * server (shown as "Active browser sessions"), kept alive with a heartbeat and closed on exit.
 */
export function useBrowserSessionSync() {
  const backend = useBackend();
  const online = backend.status === "connected";
  const request = backend.request;
  useEffect(() => {
    if (!online) return;
    let id: string | null = null;
    let alive = true;
    const name = isDesktop ? "Live Translate desktop" : `Browser · ${navigator.userAgent.includes("Mobile") ? "phone or tablet" : "computer"}`;
    void request<ApiBrowserSession>("/api/browser/sessions", { method: "POST", body: { name, device: isDesktop ? "desktop" : "web" } })
      .then((s) => {
        if (alive) id = s.id;
        else void request(`/api/browser/sessions/${s.id}`, { method: "DELETE" }).catch(() => {});
      })
      .catch(() => {});
    const beat = window.setInterval(() => {
      if (id) void request(`/api/browser/sessions/${id}/heartbeat`, { method: "POST" }).catch(() => {});
    }, 60_000);
    const close = () => {
      if (id) void request(`/api/browser/sessions/${id}`, { method: "DELETE", keepalive: true }).catch(() => {});
      id = null;
    };
    window.addEventListener("pagehide", close);
    return () => {
      alive = false;
      window.clearInterval(beat);
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [online, request]);
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, apiBase, apiRequest } from "../platform/api";
import { useAuth } from "./AuthContext";

export type BackendStatus = "connecting" | "connected" | "signed-out" | "offline" | "error";

interface BackendValue {
  status: BackendStatus;
  message: string | null;
  base: string | null;
  lastChecked: number | null;
  /** Authenticated request; throws ApiError. */
  request: <T>(path: string, opts?: { method?: string; body?: unknown; keepalive?: boolean }) => Promise<T>;
  retry: () => void;
}

const Ctx = createContext<BackendValue | null>(null);

export function useBackend(): BackendValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useBackend must be used inside BackendProvider");
  return c;
}

const CHECK_MS = 15_000;

/** Keeps track of whether the Live Translate API is reachable and the user is signed in. */
export function BackendProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [status, setStatus] = useState<BackendStatus>("connecting");
  const [message, setMessage] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const authRef = useRef(auth);
  authRef.current = auth;

  useEffect(() => {
    void apiBase().then(setBase);
  }, []);

  useEffect(() => {
    if (!auth.ready) return;
    let alive = true;
    const check = async () => {
      try {
        await apiRequest<{ ok: boolean }>("/api/health", { timeoutMs: 5000 });
        if (!alive) return;
        if (!authRef.current.user) {
          setStatus("signed-out");
          setMessage(authRef.current.available ? "Sign in to use server videos, sessions and history." : "Sign-in isn't configured in this build.");
        } else {
          const token = await authRef.current.getToken();
          await apiRequest("/api/system/status", { token, timeoutMs: 8000 });
          if (!alive) return;
          setStatus("connected");
          setMessage(null);
        }
      } catch (err) {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) {
          setStatus("signed-out");
          setMessage("Your sign-in has expired. Sign in again.");
        } else if (err instanceof ApiError && err.status > 0) {
          setStatus("error");
          setMessage(err.message);
        } else {
          setStatus("offline");
          setMessage("The Live Translate server isn't reachable. Local videos and the browser still work.");
        }
      } finally {
        if (alive) setLastChecked(Date.now());
      }
    };
    void check();
    const id = window.setInterval(check, CHECK_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [auth.ready, auth.user?.id, tick]);

  const request = useCallback(async <T,>(path: string, opts: { method?: string; body?: unknown; keepalive?: boolean } = {}) => {
    const token = await authRef.current.getToken();
    if (!token) throw new ApiError(401, "Sign in to the Family Cloud first.");
    try {
      return await apiRequest<T>(path, { ...opts, token });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) setStatus("offline");
      throw err;
    }
  }, []);

  const retry = useCallback(() => {
    setStatus("connecting");
    setTick((t) => t + 1);
  }, []);

  const value = useMemo(() => ({ status, message, base, lastChecked, request, retry }), [status, message, base, lastChecked, request, retry]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

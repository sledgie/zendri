import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../platform/supabase";

export interface LtUser {
  id: string;
  email: string;
  name: string;
  initials: string;
}

interface AuthValue {
  /** false until the stored session has been read. */
  ready: boolean;
  available: boolean;
  user: LtUser | null;
  accessToken: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Returns a fresh access token (refreshing it when close to expiry). */
  getToken: () => Promise<string | null>;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}

function toUser(s: Session | null): LtUser | null {
  if (!s) return null;
  const meta = (s.user.user_metadata ?? {}) as Record<string, unknown>;
  const name = String(meta.full_name || meta.name || s.user.email?.split("@")[0] || "Family member");
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return { id: s.user.id, email: s.user.email ?? "", name, initials };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error("Sign-in is not configured for this build.");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "That email and password don't match a family account." : error.message);
  }, []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
  }, []);

  const getToken = useCallback(async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession(); // refreshes when expired
    return data.session?.access_token ?? null;
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ ready, available: !!supabase, user: toUser(session), accessToken: session?.access_token ?? null, signIn, signOut, getToken }),
    [ready, session, signIn, signOut, getToken],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

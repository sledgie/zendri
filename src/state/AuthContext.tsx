import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { errorMessage } from "../utils/errorMessage";

export interface Profile {
  id: string;
  family_id: string | null;
  full_name: string;
  display_name: string;
  role_title: string;
  avatar_from: string;
  avatar_to: string;
}

interface AuthCtx {
  /** true until the stored session (and its profile) have been checked */
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  /** set when the profile couldn't be loaded */
  profileError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  /** Resolves to true when the account still needs its email confirmed. */
  signUp: (email: string, password: string, fullName: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  createFamily: (name: string) => Promise<void>;
  /** Save changes to your own name/role; the new profile is used everywhere at once. */
  updateProfile: (patch: Partial<Pick<Profile, "full_name" | "display_name" | "role_title">>) => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, family_id, full_name, display_name, role_title, avatar_from, avatar_to")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const userId = session?.user.id ?? null;

  // Track the session (restored from storage on load, then on every sign-in/out).
  useEffect(() => {
    let first = true;
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (first && !s) setLoading(false);
      first = false;
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Load the profile whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setProfileError(null);
    fetchProfile(userId)
      .then((p) => !cancelled && setProfile(p))
      .catch((e) => {
        console.error("Failed to load profile", e);
        if (!cancelled) setProfileError(errorMessage(e));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, display_name: fullName.split(" ")[0] || undefined },
        // Back to this page (works on the GitHub Pages subpath too).
        emailRedirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) throw error;
    return !data.session;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const createFamily = useCallback(async (name: string) => {
    if (!userId) throw new Error("Not signed in");
    const { error } = await supabase.rpc("create_family", { family_name: name });
    if (error) throw error;
    setProfile(await fetchProfile(userId));
  }, [userId]);

  const updateProfile = useCallback<AuthCtx["updateProfile"]>(async (patch) => {
    if (!userId) throw new Error("Not signed in");
    const { data, error } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", userId)
      .select("id, family_id, full_name, display_name, role_title, avatar_from, avatar_to")
      .single();
    if (error) throw error;
    setProfile(data);
  }, [userId]);

  const value = useMemo(
    () => ({ loading, session, profile, profileError, signIn, signUp, signOut, createFamily, updateProfile }),
    [loading, session, profile, profileError, signIn, signUp, signOut, createFamily, updateProfile]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}

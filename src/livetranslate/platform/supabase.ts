import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase is the Family Cloud Server's account system. Live Translate signs in with the same
 * accounts. In a browser on the Zendri site the session is shared with the main app (same origin);
 * the desktop app keeps its own signed-in session.
 *
 * Returns null when the build has no Supabase settings: local features still work, server
 * features show "sign-in unavailable".
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

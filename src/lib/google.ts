/**
 * Google sign-in for the Google Photos Picker, using Google Identity Services (token model).
 * The access token is read-only for photos the user picks, lasts about an hour, and is
 * only kept in memory.
 */
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";

export const googleConfigured = !!CLIENT_ID;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken: (o?: { prompt?: string }) => void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }) => TokenClient;
        };
      };
    };
  }
}

let scriptLoading: Promise<void> | null = null;

/** Load Google's sign-in script. Call this early (e.g. when the dialog opens), so the
 *  sign-in popup can open straight from the button click without being blocked. */
export function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  scriptLoading ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = "https://accounts.google.com/gsi/client";
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      scriptLoading = null;
      reject(new Error("Couldn't load Google sign-in. Check your connection."));
    };
    document.head.appendChild(el);
  });
  return scriptLoading;
}

let cached: { token: string; expires: number } | null = null;

/** A valid token if we already have one (with a few minutes to spare). */
export function currentGoogleToken(): string | null {
  return cached && cached.expires - Date.now() > 5 * 60_000 ? cached.token : null;
}

/**
 * Ask the user to sign in to Google. Must be called directly from a click handler,
 * after loadGoogleScript() has finished.
 */
export function requestGoogleToken(): Promise<string> {
  const oauth2 = window.google?.accounts?.oauth2;
  if (!CLIENT_ID) return Promise.reject(new Error("Google Photos import isn't set up yet."));
  if (!oauth2) return Promise.reject(new Error("Google sign-in is still loading. Try again in a moment."));
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error_description || r.error || "Google sign-in failed"));
        cached = { token: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e) =>
        reject(new Error(e.type === "popup_closed" ? "Google sign-in was closed before finishing." : e.type === "popup_failed_to_open" ? "Your browser blocked the Google sign-in window. Allow pop-ups for this site." : e.message || "Google sign-in failed")),
    });
    client.requestAccessToken();
  });
}

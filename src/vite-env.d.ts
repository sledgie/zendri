/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  /** Where the Zendri Space agent (the PC holding the files) is reachable. Optional. */
  readonly VITE_HOMEROOM_AGENT_URL?: string;
  /** Google OAuth Web client ID (public) for the Google Photos import. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

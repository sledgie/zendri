/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  /** Where the HOMEROOM agent (the PC holding the files) is reachable. Optional. */
  readonly VITE_HOMEROOM_AGENT_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

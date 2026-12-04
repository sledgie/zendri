/**
 * The contract between the Electron preload script and the React app.
 * Types only: imported by both `electron/` (main + preload) and `src/livetranslate/`.
 *
 * Every call goes through one validated IPC channel in the main process
 * (see electron/ipc.ts). Nothing here exposes Node.js or Electron objects.
 */

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  platform: string;
  arch: string;
  packaged: boolean;
}

export interface WindowState {
  maximized: boolean;
  focused: boolean;
}

/* ───────────── Browser Manager ───────────── */

export interface TabState {
  id: string;
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Page is playing sound right now. */
  audible: boolean;
  /** The page asked for fullscreen (contained inside the browser column). */
  fullscreen: boolean;
  /** How many <video> elements the page has (checked after each load). */
  videoCount: number;
  error: { code: number; description: string; url: string } | null;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BrowserPermission = "audio" | "camera" | "notifications" | "autoplay";
export type PermissionDecision = "ask" | "allow" | "block";

export interface PermissionPrompt {
  requestId: string;
  tabId: string;
  origin: string;
  permission: BrowserPermission;
}

export interface DownloadState {
  id: string;
  fileName: string;
  url: string;
  receivedBytes: number;
  totalBytes: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
  savePath: string | null;
}

export type BrowserEvent =
  | { type: "tab-updated"; tab: TabState }
  | { type: "tab-closed"; tabId: string }
  | { type: "tab-open-request"; url: string; fromTabId: string }
  | { type: "permission-prompt"; prompt: PermissionPrompt }
  | { type: "download"; download: DownloadState }
  | { type: "fullscreen"; tabId: string; fullscreen: boolean };

/* ───────────── Local media ───────────── */

export interface SubtitleFile {
  token: string;
  name: string;
  /** Language guessed from the file name, e.g. "movie.ja.srt" → "ja". */
  lang: string | null;
  format: "srt" | "vtt";
  /** WebVTT url on the lt-media:// protocol (SRT is converted on the fly). */
  url: string;
}

export interface LocalVideo {
  token: string;
  /** Stable id for the Recently Opened list (hash of the path). */
  id: string;
  name: string;
  path: string;
  folder: string;
  sizeBytes: number;
  modifiedAt: string;
  mime: string;
  /** Chromium can usually play it (by container); the <video> element has the final word. */
  likelyPlayable: boolean;
  url: string;
  subtitles: SubtitleFile[];
  lastOpenedAt: string | null;
}

export interface RecentVideo {
  id: string;
  name: string;
  folder: string;
  sizeBytes: number;
  lastOpenedAt: string;
  exists: boolean;
}

/* ───────────── System metrics (this computer) ───────────── */

export interface Metric {
  /** null = the OS or driver does not expose it (not the same as 0). */
  value: number | null;
  note?: string;
}

export interface LocalMetrics {
  cpuPercent: Metric;
  memoryPercent: Metric;
  memoryUsedGb: number;
  memoryTotalGb: number;
  gpu: {
    available: boolean;
    name: string | null;
    utilizationPercent: Metric;
    memoryUsedGb: Metric;
    memoryTotalGb: Metric;
  };
  browserTabs: number;
}

/* ───────────── The API exposed as window.liveTranslate ───────────── */

export interface DesktopApi {
  readonly isDesktop: true;
  app: {
    info(): Promise<AppInfo>;
  };
  window: {
    minimize(): Promise<void>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
    state(): Promise<WindowState>;
    onState(cb: (s: WindowState) => void): () => void;
  };
  browser: {
    /** Switches the browser profile (cookies, storage) to this signed-in user. Closes the other profile's tabs. */
    setProfile(userId: string | null): Promise<void>;
    create(url: string, opts?: { activate?: boolean }): Promise<TabState>;
    close(tabId: string): Promise<void>;
    activate(tabId: string | null): Promise<void>;
    navigate(tabId: string, url: string): Promise<void>;
    back(tabId: string): Promise<void>;
    forward(tabId: string): Promise<void>;
    reload(tabId: string): Promise<void>;
    stop(tabId: string): Promise<void>;
    list(): Promise<TabState[]>;
    /** Where the active tab is drawn, in CSS px of the app window. hidden=true detaches it (e.g. a menu is open). */
    setBounds(bounds: Bounds, hidden: boolean): Promise<void>;
    /** PNG data URL of the tab, used as a stand-in while a menu covers the browser. */
    capture(tabId: string): Promise<string | null>;
    setPermissionDefaults(defaults: Record<BrowserPermission, PermissionDecision>, sites: Record<string, Partial<Record<BrowserPermission, PermissionDecision>>>): Promise<void>;
    answerPermission(requestId: string, allow: boolean): Promise<void>;
    /** Asks the page to put its main video in (contained) fullscreen, or leave it. */
    setVideoFullscreen(tabId: string, on: boolean): Promise<boolean>;
    /** Subtitle text drawn above the page in a transparent overlay. */
    setOverlay(state: { visible: boolean; original?: string; translated?: string; status?: string }): Promise<void>;
    clearData(kind: "cache" | "cookies" | "all"): Promise<void>;
    onEvent(cb: (e: BrowserEvent) => void): () => void;
  };
  media: {
    openVideo(): Promise<LocalVideo[]>;
    selectFolder(): Promise<{ folder: string; videos: LocalVideo[] } | null>;
    recent(): Promise<RecentVideo[]>;
    openRecent(id: string): Promise<LocalVideo>;
    forgetRecent(id: string): Promise<void>;
    stat(token: string): Promise<{ exists: boolean; sizeBytes: number; modifiedAt: string | null }>;
    markOpened(token: string): Promise<void>;
  };
  audio: {
    /** Authorises the next getDisplayMedia() call from the app to capture ONLY this tab's audio (expires in 10 s). */
    prepareTabCapture(tabId: string): Promise<void>;
  };
  system: {
    metrics(): Promise<LocalMetrics>;
  };
  config: {
    /** Backend URL the desktop app talks to (default http://127.0.0.1:8788). */
    apiUrl(): Promise<string>;
  };
}

declare global {
  interface Window {
    liveTranslate?: DesktopApi;
  }
}

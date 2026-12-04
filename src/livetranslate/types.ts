// Shared domain types for Live Translate.

export type PageId =
  | "overview"
  | "translator"
  | "browser"
  | "library"
  | "languages"
  | "editor"
  | "history"
  | "settings";

export type LangCode = "en" | "ja" | "fil" | "zh" | "ko" | "fr" | "es" | "de" | "pt" | "it" | "vi" | "ru";

export type ModelStatus = "installed" | "available";
export type SpeechSupport = "full" | "limited" | "none";

export interface Language {
  code: LangCode;
  name: string;
  native: string;
  model: ModelStatus;
  speech: SpeechSupport;
  availability: "ready" | "preview";
  modelSize: string;
  quality: 1 | 2 | 3 | 4 | 5;
  note: string;
}

export type SourceType = "local" | "browser" | "online";

export type TranslationMode = "original" | "translated" | "dual" | "side" | "floating" | "transcript";

export type ExportFormat = "srt" | "vtt" | "ass";

export interface SubtitleTrack {
  id: string;
  lang: LangCode;
  kind: "embedded" | "external" | "translated";
  label: string;
  isDefault: boolean;
  cueCount: number;
}

export interface Cue {
  id: string;
  start: number;
  end: number;
  original: string;
  /** Translations keyed by language code. `en` is always present and acts as the pivot fallback. */
  translations: Record<string, string> & { en: string };
}

export interface MediaItem {
  id: string;
  title: string;
  fileName: string;
  folder: string;
  channel: string;
  sourceLang: LangCode;
  durationSec: number;
  sizeBytes: number;
  resolution: "4K" | "1080p" | "720p";
  uploadedAt: string;
  thumbnail: string;
  clip: string;
  description: string;
  tags: string[];
  tracks: SubtitleTrack[];
  cues: Cue[];
  /**
   * Present on real media (Stage 2+). Absent on the Stage 1 sample library items, which still
   * play on the simulated clock.
   */
  real?: RealMediaRef;
}

export interface RealMediaRef {
  kind: "file" | "server" | "browser" | "stream";
  /** Playable URL (lt-media:// on the desktop, a signed agent link for server files). */
  src?: string;
  /** Desktop file grant token (see electron/media.ts). */
  token?: string;
  /** Family Cloud file id for server videos. */
  serverFileId?: string;
  /** Browser tab for "browser" media. */
  tabId?: string;
  mime?: string;
  path?: string;
  /** Sidecar or server subtitle files, as WebVTT URLs. */
  subtitles?: { url: string; lang: string | null; label: string }[];
  /** Chromium probably can't decode this container (shown before trying). */
  unsupportedHint?: boolean;
  lastOpenedAt?: string | null;
}

export interface MediaSource {
  type: SourceType;
  /** Human readable origin, e.g. "Family Videos" or "KoiStream · Tab 2". */
  origin: string;
  tabId?: string;
  host?: string;
}

export type SessionStatus = "idle" | "starting" | "active" | "paused";

export interface SessionConfig {
  originalLang: LangCode;
  targetLang: LangCode;
  autoDetect: boolean;
  mode: TranslationMode;
  showOriginal: boolean;
  showTranslated: boolean;
  subtitlesOn: boolean;
}

export interface TranslationRecord {
  id: string;
  mediaId: string;
  title: string;
  thumbnail: string;
  sourceType: SourceType;
  origin: string;
  sourceLang: LangCode;
  targetLang: LangCode;
  startedAt: string;
  activeSeconds: number;
  mediaDurationSec: number;
  status: "completed" | "stopped" | "failed";
  cueCount: number;
  exports: ExportFormat[];
}

export interface ExportRecord {
  id: string;
  title: string;
  format: ExportFormat;
  lang: LangCode;
  at: string;
  sizeKb: number;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  tone: "info" | "success" | "warning";
  page?: PageId;
}

export type Tone = "info" | "success" | "warning" | "danger";

export interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}

export type PermissionKey = "audio" | "camera" | "autoplay" | "notifications";
export type PermissionValue = "ask" | "allow" | "block";
export type SitePermissions = Partial<Record<PermissionKey, PermissionValue>>;

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  /** Set once the bookmark is saved to the signed-in account on the server. */
  serverId?: string;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  at: string;
}

export interface BrowserTab {
  id: string;
  url: string;
  /** Web (remote) mode keeps its own history; the desktop browser reports canGoBack/canGoForward. */
  history: string[];
  index: number;
  loading: boolean;
  /** Address being loaded (shown while loading). */
  pendingUrl?: string;
  /** Desktop: true when a real browser view backs this tab (false for the internal New Tab page). */
  native?: boolean;
  title?: string;
  favicon?: string | null;
  canGoBack?: boolean;
  canGoForward?: boolean;
  audible?: boolean;
  fullscreen?: boolean;
  videoCount?: number;
  error?: { code: number; description: string; url: string } | null;
}

export interface DownloadItem {
  id: string;
  fileName: string;
  receivedBytes: number;
  totalBytes: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
  savePath: string | null;
}

export type LayoutPreset = "browser-focus" | "split" | "transcript" | "custom";

export interface WorkspaceLayout {
  preset: LayoutPreset;
  translationWidth: number;
  translationCollapsed: boolean;
  transcriptVisible: boolean;
  controlsRatio: number;
}

export interface SubtitleStyle {
  font: "system" | "serif" | "rounded" | "mono";
  fontSize: number;
  textColor: string;
  translatedColor: string;
  bgOpacity: number;
  position: "top" | "middle" | "bottom";
  outline: "none" | "shadow" | "outline";
  maxLines: 1 | 2 | 3;
}

export interface Preferences {
  general: {
    theme: "dark" | "light" | "system";
    accent: "teal" | "gold" | "indigo";
    defaultLayout: LayoutPreset;
    defaultMode: TranslationMode;
    defaultTarget: LangCode;
    startup: "overview" | "last" | "translator";
    reduceMotion: boolean;
    sidebarExpanded: boolean;
  };
  browser: {
    homepage: string;
    searchEngine: "duckduckgo" | "google" | "bing";
    openLinksInNewTab: boolean;
    restoreTabs: boolean;
    defaultAudio: PermissionValue;
    defaultCamera: PermissionValue;
    defaultAutoplay: PermissionValue;
    defaultNotifications: PermissionValue;
    saveHistory: boolean;
    showBookmarksBar: boolean;
  };
  subtitles: SubtitleStyle;
  translation: {
    autoDetect: boolean;
    preferredLangs: LangCode[];
    translationRetention: "7d" | "30d" | "forever";
    transcriptRetention: "24h" | "7d" | "30d" | "never";
    qualityProfile: "fast" | "balanced" | "accurate";
  };
  privacy: {
    capturePolicy: "ask" | "trusted" | "never";
    showCaptureIndicator: boolean;
    audioRetention: "none" | "24h" | "7d";
    keepHistory: boolean;
  };
  server: {
    address: string;
    autoConnect: boolean;
  };
}

export interface SystemSnapshot {
  cpu: number;
  gpu: number;
  memory: number;
  gpuMemory: number;
  sessions: number;
  queue: number;
  delayMs: number;
  gpuHistory: number[];
  cpuHistory: number[];
}

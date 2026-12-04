import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  AppNotification,
  Bookmark,
  BrowserHistoryEntry,
  BrowserTab,
  Cue,
  DownloadItem,
  ExportFormat,
  ExportRecord,
  LangCode,
  LayoutPreset,
  PageId,
  PermissionKey,
  PermissionValue,
  Preferences,
  SitePermissions,
  SourceType,
  Tone,
  ToastItem,
  TranslationRecord,
  WorkspaceLayout,
} from "../types";
import { LANGUAGES } from "../data/languages";
import { SEED_EXPORTS, SEED_NOTIFICATIONS, SEED_RECORDS } from "../data/seed";
import { NEW_TAB, SEARCH_ENGINES } from "../data/web";
import { readStored, usePersistentState } from "../hooks/usePersistentState";
import { useBrowserTabs } from "./browserTabs";
import { useAuth } from "./AuthContext";
import { useBackend } from "./BackendContext";
import type { ApiBookmark } from "../platform/api";

/* ─────────────────────────── Defaults ─────────────────────────── */

export const PREFS_KEY = "lt.prefs.v1";
const LAST_PAGE_KEY = "lt.lastPage.v1";

export const DEFAULT_PREFS: Preferences = {
  general: {
    theme: "dark",
    accent: "teal",
    defaultLayout: "split",
    defaultMode: "dual",
    defaultTarget: "en",
    startup: "overview",
    reduceMotion: false,
    sidebarExpanded: true,
  },
  browser: {
    homepage: NEW_TAB,
    searchEngine: "duckduckgo",
    openLinksInNewTab: false,
    restoreTabs: true,
    defaultAudio: "ask",
    defaultCamera: "block",
    defaultAutoplay: "allow",
    defaultNotifications: "block",
    saveHistory: true,
    showBookmarksBar: true,
  },
  subtitles: {
    font: "system",
    fontSize: 26,
    textColor: "#f6f0e3",
    translatedColor: "#9af2e2",
    bgOpacity: 55,
    position: "bottom",
    outline: "shadow",
    maxLines: 2,
  },
  translation: {
    autoDetect: true,
    preferredLangs: ["en", "ja", "fil", "ko", "fr"],
    translationRetention: "30d",
    transcriptRetention: "7d",
    qualityProfile: "balanced",
  },
  privacy: {
    capturePolicy: "ask",
    showCaptureIndicator: true,
    audioRetention: "none",
    keepHistory: true,
  },
  server: {
    address: "",
    autoConnect: true,
  },
};

export function mergePrefs(stored: Preferences | null): Preferences {
  if (!stored) return DEFAULT_PREFS;
  const out = {} as Record<string, unknown>;
  (Object.keys(DEFAULT_PREFS) as (keyof Preferences)[]).forEach((k) => {
    const base = DEFAULT_PREFS[k] as unknown as Record<string, unknown>;
    const saved = (stored[k] ?? {}) as Record<string, unknown>;
    out[k] = { ...base, ...saved };
  });
  const prefs = out as unknown as Preferences;
  // Stage 1 used simulated search engines and sites; move saved settings to real ones.
  if (!(prefs.browser.searchEngine in SEARCH_ENGINES)) prefs.browser.searchEngine = DEFAULT_PREFS.browser.searchEngine;
  if (/koistream\.tv/.test(prefs.browser.homepage)) prefs.browser.homepage = NEW_TAB;
  return prefs;
}

export const LAYOUT_PRESETS: Record<Exclude<LayoutPreset, "custom">, WorkspaceLayout> = {
  "browser-focus": { preset: "browser-focus", translationWidth: 300, translationCollapsed: false, transcriptVisible: false, controlsRatio: 0.55 },
  split: { preset: "split", translationWidth: 400, translationCollapsed: false, transcriptVisible: false, controlsRatio: 0.55 },
  transcript: { preset: "transcript", translationWidth: 430, translationCollapsed: false, transcriptVisible: true, controlsRatio: 0.5 },
};

let seq = 0;
export const newId = (prefix = "id") => `${prefix}-${Date.now().toString(36)}${(seq += 1)}`;

const DEFAULT_LANGS_INSTALLED = LANGUAGES.filter((l) => l.model === "installed").map((l) => l.code);

export const PERMISSION_DEFAULT_KEY: Record<PermissionKey, keyof Preferences["browser"]> = {
  audio: "defaultAudio",
  camera: "defaultCamera",
  autoplay: "defaultAutoplay",
  notifications: "defaultNotifications",
};

/* ─────────────────────────── Types ─────────────────────────── */

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface DialogState extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

export interface AppContextValue {
  page: PageId;
  navigate: (page: PageId) => void;

  prefs: Preferences;
  updatePrefs: <K extends keyof Preferences>(section: K, patch: Partial<Preferences[K]>) => void;
  resetPrefs: () => void;

  layout: WorkspaceLayout;
  patchLayout: (patch: Partial<WorkspaceLayout>) => void;
  applyPreset: (preset: Exclude<LayoutPreset, "custom">) => void;
  resetLayout: () => void;

  tabs: BrowserTab[];
  activeTab: BrowserTab;
  selectTab: (id: string) => void;
  newTab: (input?: string) => string;
  closeTab: (id: string) => void;
  navigateTab: (tabId: string, input: string) => void;
  traverseTab: (tabId: string, delta: number) => void;
  reloadTab: (tabId: string) => void;
  /** Web mode: the tab's iframe finished loading. */
  markFrameLoaded: (tabId: string) => void;
  browserDownloads: DownloadItem[];
  videoExpanded: boolean;
  setVideoExpanded: (v: boolean) => void;
  expandedPanelHidden: boolean;
  setExpandedPanelHidden: (v: boolean) => void;
  configOpen: boolean;
  setConfigOpen: (v: boolean) => void;

  bookmarks: Bookmark[];
  addBookmark: (title: string, url: string) => void;
  removeBookmark: (id: string) => void;
  isBookmarked: (url: string) => boolean;
  browserHistory: BrowserHistoryEntry[];
  clearBrowserHistory: () => void;
  permissions: Record<string, SitePermissions>;
  getPermission: (host: string, key: PermissionKey) => PermissionValue;
  setPermission: (host: string, key: PermissionKey, value: PermissionValue) => void;
  resetPermissions: () => void;

  records: TranslationRecord[];
  addRecord: (record: TranslationRecord) => void;
  deleteRecord: (id: string) => void;
  clearRecords: () => void;
  addRecordExport: (recordId: string, format: ExportFormat) => void;
  exportsLog: ExportRecord[];
  logExport: (entry: Omit<ExportRecord, "id" | "at">) => void;

  drafts: Record<string, Cue[]>;
  setDraft: (mediaId: string, cues: Cue[]) => void;
  resetDraft: (mediaId: string) => void;
  editorMediaId: string | null;
  setEditorMediaId: (id: string | null) => void;

  translatorSource: SourceType;
  setTranslatorSource: (s: SourceType) => void;

  installedModels: LangCode[];
  downloads: Record<string, number>;
  installModel: (lang: LangCode) => void;
  favoriteLangs: LangCode[];
  toggleFavoriteLang: (lang: LangCode) => void;

  notifications: AppNotification[];
  markNotificationRead: (id: string) => void;
  markAllRead: () => void;

  toasts: ToastItem[];
  toast: (message: string, tone?: Tone) => void;
  dismissToast: (id: number) => void;

  dialog: DialogState | null;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  resolveDialog: (ok: boolean) => void;

  windowState: "normal" | "maximized" | "minimized" | "closed";
  setWindowState: (s: "normal" | "maximized" | "minimized" | "closed") => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

/* ─────────────────────────── Provider ─────────────────────────── */

export function AppProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = usePersistentState<Preferences>(PREFS_KEY, DEFAULT_PREFS, mergePrefs);
  const [, setLastPage] = usePersistentState<PageId>(LAST_PAGE_KEY, "overview");
  const [page, setPage] = useState<PageId>(() => {
    const startup = mergePrefs(readStored<Preferences | null>(PREFS_KEY, null)).general.startup;
    if (startup === "translator") return "translator";
    if (startup === "last") return readStored<PageId>(LAST_PAGE_KEY, "overview");
    return "overview";
  });

  const [layout, setLayout] = usePersistentState<WorkspaceLayout>("lt.layout.v1", LAYOUT_PRESETS.split);
  const auth = useAuth();

  const [bookmarks, setBookmarks] = usePersistentState<Bookmark[]>("lt.bookmarks.v2", []);
  const [browserHistory, setBrowserHistory] = usePersistentState<BrowserHistoryEntry[]>("lt.browserHistory.v2", []);
  const [permissions, setPermissions] = usePersistentState<Record<string, SitePermissions>>("lt.permissions.v1", {});
  const [videoExpanded, setVideoExpandedState] = useState(false);
  const [expandedPanelHidden, setExpandedPanelHidden] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);

  const [records, setRecords] = usePersistentState<TranslationRecord[]>("lt.records.v1", SEED_RECORDS);
  const [exportsLog, setExportsLog] = usePersistentState<ExportRecord[]>("lt.exports.v1", SEED_EXPORTS);
  const [drafts, setDrafts] = usePersistentState<Record<string, Cue[]>>("lt.drafts.v1", {});
  const [editorMediaId, setEditorMediaId] = useState<string | null>(null);
  const [translatorSource, setTranslatorSource] = usePersistentState<SourceType>("lt.translatorSource.v1", "local");

  const [installedModels, setInstalledModels] = usePersistentState<LangCode[]>("lt.models.v1", DEFAULT_LANGS_INSTALLED);
  const [downloads, setDownloads] = useState<Record<string, number>>({});
  const [favoriteLangs, setFavoriteLangs] = usePersistentState<LangCode[]>("lt.favLangs.v1", ["en", "ja", "ko"]);

  const [notifications, setNotifications] = usePersistentState<AppNotification[]>("lt.notifications.v1", SEED_NOTIFICATIONS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [windowState, setWindowState] = useState<AppContextValue["windowState"]>("normal");
  const [searchOpen, setSearchOpen] = useState(false);

  // Refs keep async callbacks (timers, intervals) reading the latest values.
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const downloadsRef = useRef(downloads);
  downloadsRef.current = downloads;
  const installedRef = useRef(installedModels);
  installedRef.current = installedModels;

  /* ── Navigation ── */
  const navigate = useCallback(
    (next: PageId) => {
      setPage(next);
      setLastPage(next);
    },
    [setLastPage],
  );

  /* ── Preferences ── */
  const updatePrefs = useCallback(
    <K extends keyof Preferences>(section: K, patch: Partial<Preferences[K]>) => {
      setPrefs((p) => ({ ...p, [section]: { ...p[section], ...patch } }));
    },
    [setPrefs],
  );
  const resetPrefs = useCallback(() => setPrefs(DEFAULT_PREFS), [setPrefs]);

  /* ── Toasts & dialogs ── */
  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (message: string, tone: Tone = "info") => {
      const id = Date.now() + Math.random();
      setToasts((ts) => [...ts.slice(-3), { id, message, tone }]);
      window.setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 3200);
    },
    [],
  );

  const resolveDialog = useCallback((ok: boolean) => {
    setDialog((d) => {
      d?.resolve(ok);
      return null;
    });
  }, []);
  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setDialog({ ...opts, resolve });
      }),
    [],
  );

  /* ── Layout ── */
  const patchLayout = useCallback(
    (patch: Partial<WorkspaceLayout>) => setLayout((l) => ({ ...l, ...patch, preset: patch.preset ?? "custom" })),
    [setLayout],
  );
  const applyPreset = useCallback((preset: Exclude<LayoutPreset, "custom">) => setLayout(LAYOUT_PRESETS[preset]), [setLayout]);
  const resetLayout = useCallback(() => {
    const preset = prefsRef.current.general.defaultLayout;
    setLayout(LAYOUT_PRESETS[preset === "custom" ? "split" : preset]);
  }, [setLayout]);

  /* ── Browser tabs (real Chromium tabs on the desktop; iframe tabs on remote devices) ── */
  const addHistory = useCallback(
    (entry: Omit<BrowserHistoryEntry, "id" | "at">) =>
      setBrowserHistory((h) => (h[0]?.url === entry.url ? h : [{ ...entry, id: newId("h"), at: new Date().toISOString() }, ...h].slice(0, 300))),
    [setBrowserHistory],
  );
  const activeTabRef = useRef<string | null>(null);
  const browser = useBrowserTabs({
    prefs,
    userId: auth.user?.id ?? null,
    permissions,
    addHistory,
    toast,
    confirm,
    onFullscreen: (tabId, on) => {
      if (tabId !== activeTabRef.current) return;
      setVideoExpandedState(on);
      if (!on) setExpandedPanelHidden(false);
    },
  });
  const { tabs, activeTab, selectTab, newTab, closeTab, navigateTab, traverseTab, reloadTab, markFrameLoaded, downloads: browserDownloads } = browser;
  activeTabRef.current = activeTab.id;

  const setVideoExpanded = useCallback((v: boolean) => {
    setVideoExpandedState(v);
    if (!v) setExpandedPanelHidden(false);
  }, []);

  /* ── Bookmarks, history & permissions ── */
  // Bookmarks live on this device and, when signed in, in the account (synced both ways).
  const backend = useBackend();
  const online = backend.status === "connected";
  const bookmarksRef = useRef(bookmarks);
  bookmarksRef.current = bookmarks;
  const pushBookmark = useCallback(
    (b: Bookmark) => {
      if (!/^https?:\/\//.test(b.url)) return;
      void backend
        .request<ApiBookmark>("/api/browser/bookmarks", { method: "POST", body: { url: b.url, title: b.title.slice(0, 300) } })
        .then((saved) => setBookmarks((bs) => bs.map((x) => (x.id === b.id ? { ...x, serverId: saved.id } : x))))
        .catch(() => {});
    },
    [backend, setBookmarks],
  );
  useEffect(() => {
    if (!online) return;
    let alive = true;
    void backend
      .request<ApiBookmark[]>("/api/browser/bookmarks")
      .then((remote) => {
        if (!alive) return;
        const local = bookmarksRef.current;
        const byUrl = new Map(local.map((b) => [b.url, b]));
        const merged = local.map((b) => {
          const r = remote.find((x) => x.url === b.url);
          return r ? { ...b, serverId: r.id } : b;
        });
        for (const r of remote) if (!byUrl.has(r.url)) merged.push({ id: newId("b"), title: r.title || r.url, url: r.url, serverId: r.id });
        setBookmarks(merged);
        for (const b of merged) if (!b.serverId) pushBookmark(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, auth.user?.id]);
  const addBookmark = useCallback(
    (title: string, url: string) => {
      if (bookmarksRef.current.some((b) => b.url === url)) return;
      const b = { id: newId("b"), title, url };
      setBookmarks((bs) => (bs.some((x) => x.url === url) ? bs : [...bs, b]));
      if (online) pushBookmark(b);
    },
    [setBookmarks, online, pushBookmark],
  );
  const removeBookmark = useCallback(
    (id: string) => {
      const b = bookmarksRef.current.find((x) => x.id === id);
      setBookmarks((bs) => bs.filter((x) => x.id !== id));
      if (b?.serverId && online) void backend.request(`/api/browser/bookmarks/${b.serverId}`, { method: "DELETE" }).catch(() => {});
    },
    [setBookmarks, online, backend],
  );
  const isBookmarked = useCallback((url: string) => bookmarks.some((b) => b.url === url), [bookmarks]);
  const clearBrowserHistory = useCallback(() => setBrowserHistory([]), [setBrowserHistory]);

  const getPermission = useCallback(
    (host: string, key: PermissionKey): PermissionValue => {
      const override = permissions[host]?.[key];
      if (override) return override;
      return prefs.browser[PERMISSION_DEFAULT_KEY[key]] as PermissionValue;
    },
    [permissions, prefs.browser],
  );
  const setPermission = useCallback(
    (host: string, key: PermissionKey, value: PermissionValue) =>
      setPermissions((p) => ({ ...p, [host]: { ...(p[host] ?? {}), [key]: value } })),
    [setPermissions],
  );
  const resetPermissions = useCallback(() => setPermissions({}), [setPermissions]);

  /* ── Translation records & exports ── */
  const addRecord = useCallback((r: TranslationRecord) => setRecords((rs) => [r, ...rs]), [setRecords]);
  const deleteRecord = useCallback((id: string) => setRecords((rs) => rs.filter((r) => r.id !== id)), [setRecords]);
  const clearRecords = useCallback(() => setRecords([]), [setRecords]);
  const addRecordExport = useCallback(
    (recordId: string, format: ExportFormat) =>
      setRecords((rs) => rs.map((r) => (r.id === recordId && !r.exports.includes(format) ? { ...r, exports: [...r.exports, format] } : r))),
    [setRecords],
  );
  const logExport = useCallback(
    (entry: Omit<ExportRecord, "id" | "at">) => setExportsLog((xs) => [{ ...entry, id: newId("e"), at: new Date().toISOString() }, ...xs].slice(0, 50)),
    [setExportsLog],
  );

  /* ── Subtitle drafts ── */
  const setDraft = useCallback((mediaId: string, cues: Cue[]) => setDrafts((d) => ({ ...d, [mediaId]: cues })), [setDrafts]);
  const resetDraft = useCallback(
    (mediaId: string) =>
      setDrafts((d) => {
        const next = { ...d };
        delete next[mediaId];
        return next;
      }),
    [setDrafts],
  );

  /* ── Language models ── */
  const installModel = useCallback(
    (lang: LangCode) => {
      if (downloadsRef.current[lang] !== undefined || installedRef.current.includes(lang)) return;
      setDownloads((d) => ({ ...d, [lang]: 0 }));
      let progress = 0;
      const id = window.setInterval(() => {
        progress += 4 + Math.random() * 7;
        if (progress >= 100) {
          window.clearInterval(id);
          setDownloads((d) => {
            const next = { ...d };
            delete next[lang];
            return next;
          });
          setInstalledModels((list) => (list.includes(lang) ? list : [...list, lang]));
          toast(`${LANGUAGES.find((l) => l.code === lang)?.name ?? lang} model installed`, "success");
          return;
        }
        setDownloads((d) => ({ ...d, [lang]: Math.round(progress) }));
      }, 220);
    },
    [setInstalledModels, toast],
  );
  const toggleFavoriteLang = useCallback(
    (lang: LangCode) => setFavoriteLangs((fs) => (fs.includes(lang) ? fs.filter((f) => f !== lang) : [...fs, lang])),
    [setFavoriteLangs],
  );

  /* ── Notifications ── */
  const markNotificationRead = useCallback(
    (id: string) => setNotifications((ns) => ns.map((n) => (n.id === id ? { ...n, read: true } : n))),
    [setNotifications],
  );
  const markAllRead = useCallback(() => setNotifications((ns) => ns.map((n) => ({ ...n, read: true }))), [setNotifications]);

  const value = useMemo<AppContextValue>(
    () => ({
      page,
      navigate,
      prefs,
      updatePrefs,
      resetPrefs,
      layout,
      patchLayout,
      applyPreset,
      resetLayout,
      tabs,
      activeTab,
      selectTab,
      newTab,
      closeTab,
      navigateTab,
      traverseTab,
      reloadTab,
      markFrameLoaded,
      browserDownloads,
      videoExpanded,
      setVideoExpanded,
      expandedPanelHidden,
      setExpandedPanelHidden,
      configOpen,
      setConfigOpen,
      bookmarks,
      addBookmark,
      removeBookmark,
      isBookmarked,
      browserHistory,
      clearBrowserHistory,
      permissions,
      getPermission,
      setPermission,
      resetPermissions,
      records,
      addRecord,
      deleteRecord,
      clearRecords,
      addRecordExport,
      exportsLog,
      logExport,
      drafts,
      setDraft,
      resetDraft,
      editorMediaId,
      setEditorMediaId,
      translatorSource,
      setTranslatorSource,
      installedModels,
      downloads,
      installModel,
      favoriteLangs,
      toggleFavoriteLang,
      notifications,
      markNotificationRead,
      markAllRead,
      toasts,
      toast,
      dismissToast,
      dialog,
      confirm,
      resolveDialog,
      windowState,
      setWindowState,
      searchOpen,
      setSearchOpen,
    }),
    [
      page, navigate, prefs, updatePrefs, resetPrefs, layout, patchLayout, applyPreset, resetLayout,
      tabs, activeTab, selectTab, newTab, closeTab, navigateTab, traverseTab, reloadTab, markFrameLoaded, browserDownloads,
      videoExpanded, setVideoExpanded, expandedPanelHidden, configOpen,
      bookmarks, addBookmark, removeBookmark, isBookmarked, browserHistory, clearBrowserHistory,
      permissions, getPermission, setPermission, resetPermissions,
      records, addRecord, deleteRecord, clearRecords, addRecordExport, exportsLog, logExport,
      drafts, setDraft, resetDraft, editorMediaId, translatorSource, setTranslatorSource,
      installedModels, downloads, installModel, favoriteLangs, toggleFavoriteLang,
      notifications, markNotificationRead, markAllRead, toasts, toast, dismissToast,
      dialog, confirm, resolveDialog, windowState, searchOpen,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowserHistoryEntry, BrowserTab, DownloadItem, PermissionKey, PermissionValue, Preferences, SitePermissions, Tone } from "../types";
import type { BrowserPermission, TabState } from "../platform/desktop-api";
import { desktop } from "../platform/desktop";
import { NEW_TAB, hostOf, normalizeInput, type SearchEngineId } from "../data/web";
import { readStored } from "../hooks/usePersistentState";

/**
 * Browser tabs for both runtimes.
 *
 * Desktop (Electron): every web tab is a real Chromium view owned by the Browser Manager in the
 * main process. This hook mirrors its TabState events and sends commands over the preload API.
 * The New Tab page is internal (React) and gets a real view as soon as you navigate from it.
 *
 * Web (remote family device): there is no browser engine to embed, so a tab shows the site in a
 * sandboxed iframe. That only works for sites that allow embedding; the UI says so and offers
 * "Open in a new browser tab". History is tracked here because cross-origin frames can't be read.
 */

const NEWTAB_TAB = (id: string): BrowserTab => ({ id, url: NEW_TAB, history: [NEW_TAB], index: 0, loading: false, native: false, title: "New tab" });

let seq = 0;
const localId = () => `n${Date.now().toString(36)}${(seq += 1)}`;

const fromNative = (t: TabState): BrowserTab => ({
  id: t.id,
  url: t.url,
  history: [t.url],
  index: 0,
  loading: t.loading,
  native: true,
  title: t.title,
  favicon: t.favicon,
  canGoBack: t.canGoBack,
  canGoForward: t.canGoForward,
  audible: t.audible,
  fullscreen: t.fullscreen,
  videoCount: t.videoCount,
  error: t.error,
});

const tabsKey = (profile: string) => `lt.tabs.v2.${profile}`;

interface Deps {
  prefs: Preferences;
  userId: string | null;
  permissions: Record<string, SitePermissions>;
  addHistory: (entry: Omit<BrowserHistoryEntry, "id" | "at">) => void;
  toast: (message: string, tone?: Tone) => void;
  confirm: (o: { title: string; message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean }) => Promise<boolean>;
  onFullscreen: (tabId: string, on: boolean) => void;
}

const PERMISSION_LABEL: Record<BrowserPermission, string> = {
  audio: "use your microphone",
  camera: "use your camera",
  notifications: "show notifications",
  autoplay: "play media automatically",
};

export function useBrowserTabs(deps: Deps) {
  const { prefs, userId, permissions } = deps;
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const profile = userId ?? "guest";

  const [tabs, setTabs] = useState<BrowserTab[]>(() => {
    if (desktop) return [NEWTAB_TAB(localId())];
    const stored = readStored<BrowserTab[] | null>(tabsKey(profile), null);
    return stored?.length ? stored.map((t) => ({ ...t, loading: false, pendingUrl: undefined })) : [NEWTAB_TAB(localId())];
  });
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeRef = useRef(activeTabId);
  activeRef.current = activeTabId;
  const recorded = useRef(new Map<string, string>());
  /** Latest state per native tab, so events that arrive before a tab is inserted aren't lost. */
  const latest = useRef(new Map<string, BrowserTab>());
  const freshest = (t: BrowserTab) => latest.current.get(t.id) ?? t;

  const engine = () => depsRef.current.prefs.browser.searchEngine as SearchEngineId;

  /* ── Persist open tabs per profile (restored on next start when the setting allows) ── */
  useEffect(() => {
    const save = tabs.map((t) => ({ ...NEWTAB_TAB(t.id), url: t.url, history: desktop ? [t.url] : t.history, index: desktop ? 0 : t.index, title: t.title }));
    try {
      localStorage.setItem(tabsKey(profile), JSON.stringify(save));
    } catch {
      /* storage full or blocked */
    }
  }, [tabs, profile]);

  /* ── Desktop: profile switch + restore ── */
  useEffect(() => {
    if (!desktop) return;
    const api = desktop;
    let cancelled = false;
    (async () => {
      await api.browser.setProfile(userId);
      if (cancelled) return;
      const restore = depsRef.current.prefs.browser.restoreTabs ? readStored<BrowserTab[] | null>(tabsKey(profile), null) : null;
      const urls = (restore ?? []).map((t) => t.url).filter((u) => /^https?:\/\//.test(u)).slice(0, 12);
      const first = NEWTAB_TAB(localId());
      setTabs([first]);
      setActiveTabId(first.id);
      if (!urls.length) return;
      const created: BrowserTab[] = [];
      for (const [i, u] of urls.entries()) {
        try {
          created.push(fromNative(await api.browser.create(u, { activate: i === 0 })));
        } catch {
          /* skip a tab that can't be restored */
        }
      }
      if (cancelled || !created.length) return;
      setTabs((ts) => {
        const ids = new Set(created.map((c) => c.id));
        const rest = ts.filter((t) => !ids.has(t.id) && t.id !== first.id);
        return [...created.map(freshest), ...rest];
      });
      setActiveTabId(created[0].id);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, profile]);

  /* ── Desktop: events from the Browser Manager ── */
  useEffect(() => {
    if (!desktop) return;
    const api = desktop;
    return api.browser.onEvent((e) => {
      const d = depsRef.current;
      switch (e.type) {
        case "tab-updated": {
          const next = fromNative(e.tab);
          latest.current.set(next.id, next);
          setTabs((ts) => (ts.some((t) => t.id === next.id) ? ts.map((t) => (t.id === next.id ? { ...t, ...next } : t)) : ts));
          // Browsing history: one entry per finished page load.
          if (!e.tab.loading && !e.tab.error && /^https?:/.test(e.tab.url) && recorded.current.get(e.tab.id) !== e.tab.url && d.prefs.browser.saveHistory) {
            recorded.current.set(e.tab.id, e.tab.url);
            d.addHistory({ title: e.tab.title || hostOf(e.tab.url), url: e.tab.url });
          }
          break;
        }
        case "tab-closed":
          recorded.current.delete(e.tabId);
          latest.current.delete(e.tabId);
          setTabs((ts) => {
            const rest = ts.filter((t) => t.id !== e.tabId);
            return rest.length ? rest : [NEWTAB_TAB(localId())];
          });
          break;
        case "tab-open-request":
          void (async () => {
            try {
              const t = freshest(fromNative(await api.browser.create(e.url, { activate: true })));
              setTabs((ts) => {
                const at = ts.findIndex((x) => x.id === e.fromTabId);
                const out = ts.filter((x) => x.id !== t.id);
                out.splice(at < 0 ? out.length : at + 1, 0, t);
                return out;
              });
              setActiveTabId(t.id);
            } catch (err) {
              d.toast(err instanceof Error ? err.message : "Couldn't open the link", "warning");
            }
          })();
          break;
        case "permission-prompt": {
          const { prompt } = e;
          void d
            .confirm({
              title: `Allow ${prompt.origin} to ${PERMISSION_LABEL[prompt.permission]}?`,
              message:
                prompt.permission === "audio"
                  ? "The site asked for your microphone. Live Translate never turns it on by itself. Choose Block unless you trust this site."
                  : "You can change this later in the site information menu next to the address bar.",
              confirmLabel: "Allow",
              cancelLabel: "Block",
            })
            .then((ok) => api.browser.answerPermission(prompt.requestId, ok));
          break;
        }
        case "download": {
          const dl = e.download;
          setDownloads((xs) => [dl, ...xs.filter((x) => x.id !== dl.id)].slice(0, 20));
          if (dl.state === "completed") d.toast(`Downloaded ${dl.fileName} to your Downloads folder`, "success");
          else if (dl.state === "interrupted") d.toast(`Download of ${dl.fileName} was interrupted`, "warning");
          else if (dl.receivedBytes === 0) d.toast(`Downloading ${dl.fileName}…`, "info");
          break;
        }
        case "fullscreen":
          d.onFullscreen(e.tabId, e.fullscreen);
          break;
      }
    });
  }, []);

  /* ── Desktop: keep site permission decisions in the main process ── */
  useEffect(() => {
    if (!desktop) return;
    const b = prefs.browser;
    const defaults: Record<BrowserPermission, PermissionValue> = {
      audio: b.defaultAudio,
      camera: b.defaultCamera,
      notifications: b.defaultNotifications,
      autoplay: b.defaultAutoplay,
    };
    const sites: Record<string, Partial<Record<BrowserPermission, PermissionValue>>> = {};
    for (const [host, p] of Object.entries(permissions)) {
      if (/^[A-Za-z0-9.:\-[\]]+$/.test(host)) sites[host] = p as Partial<Record<PermissionKey, PermissionValue>>;
    }
    void desktop.browser.setPermissionDefaults(defaults, sites);
  }, [prefs.browser, permissions]);

  /* ── Desktop: show the active tab's view ── */
  useEffect(() => {
    if (!desktop) return;
    const t = tabs.find((x) => x.id === activeTabId);
    void desktop.browser.activate(t?.native ? t.id : null).catch(() => {});
  }, [activeTabId, tabs]);

  const fail = useCallback((err: unknown) => depsRef.current.toast(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Browser error", "warning"), []);

  /* ── Commands ── */

  const selectTab = useCallback((id: string) => setActiveTabId(id), []);

  /** Replaces an internal tab with a real one at the same position. */
  const promote = useCallback(
    async (fromId: string, url: string) => {
      if (!desktop) return;
      try {
        const created = fromNative(await desktop.browser.create(url, { activate: activeRef.current === fromId }));
        setTabs((ts) => ts.filter((t) => t.id !== created.id).map((t) => (t.id === fromId ? freshest(created) : t)));
        setActiveTabId((a) => (a === fromId ? created.id : a));
      } catch (err) {
        fail(err);
      }
    },
    [fail],
  );

  const navigateTab = useCallback(
    (tabId: string, input: string) => {
      const url = normalizeInput(input, engine());
      const t = tabsRef.current.find((x) => x.id === tabId);
      if (!t) return;
      if (desktop) {
        if (url === NEW_TAB) {
          if (t.native) {
            void desktop.browser.close(t.id);
            const fresh = NEWTAB_TAB(localId());
            setTabs((ts) => ts.map((x) => (x.id === tabId ? fresh : x)));
            setActiveTabId((a) => (a === tabId ? fresh.id : a));
          }
          return;
        }
        if (t.native) {
          setTabs((ts) => ts.map((x) => (x.id === tabId ? { ...x, loading: true, pendingUrl: url, error: null } : x)));
          desktop.browser.navigate(tabId, url).catch(fail);
        } else void promote(tabId, url);
        return;
      }
      // Web mode: the iframe reports when it has loaded.
      setTabs((ts) =>
        ts.map((x) => {
          if (x.id !== tabId) return x;
          const hist = x.history.slice(0, x.index + 1);
          if (hist[hist.length - 1] !== url) hist.push(url);
          return { ...x, url, history: hist, index: hist.length - 1, loading: url !== NEW_TAB, pendingUrl: undefined, error: null, title: hostOf(url) || "New tab" };
        }),
      );
      if (url !== NEW_TAB && depsRef.current.prefs.browser.saveHistory) depsRef.current.addHistory({ title: hostOf(url), url });
    },
    [promote, fail],
  );

  const traverseTab = useCallback(
    (tabId: string, delta: number) => {
      const t = tabsRef.current.find((x) => x.id === tabId);
      if (!t) return;
      if (desktop) {
        if (!t.native) return;
        if (delta < 0 && !t.canGoBack) {
          // Back from the first page returns to the New Tab page.
          navigateTab(tabId, NEW_TAB);
          return;
        }
        (delta < 0 ? desktop.browser.back(tabId) : desktop.browser.forward(tabId)).catch(fail);
        return;
      }
      const ni = t.index + delta;
      if (ni < 0 || ni >= t.history.length) return;
      const url = t.history[ni];
      setTabs((ts) => ts.map((x) => (x.id === tabId ? { ...x, url, index: ni, loading: url !== NEW_TAB, error: null } : x)));
    },
    [navigateTab, fail],
  );

  const reloadTab = useCallback(
    (tabId: string) => {
      const t = tabsRef.current.find((x) => x.id === tabId);
      if (!t || t.url === NEW_TAB) return;
      if (desktop) {
        if (t.native) desktop.browser.reload(tabId).catch(fail);
        return;
      }
      // Remount the iframe.
      setTabs((ts) => ts.map((x) => (x.id === tabId ? { ...x, loading: true, error: null, pendingUrl: `${Date.now()}` } : x)));
    },
    [fail],
  );

  const newTab = useCallback(
    (input?: string) => {
      const fresh = NEWTAB_TAB(localId());
      setTabs((ts) => [...ts, fresh]);
      setActiveTabId(fresh.id);
      if (input && input !== NEW_TAB) {
        tabsRef.current = [...tabsRef.current, fresh];
        activeRef.current = fresh.id;
        navigateTab(fresh.id, input);
      }
      return fresh.id;
    },
    [navigateTab],
  );

  const closeTab = useCallback((id: string) => {
    const ts = tabsRef.current;
    const idx = ts.findIndex((t) => t.id === id);
    const t = ts[idx];
    if (!t) return;
    if (desktop && t.native) void desktop.browser.close(id).catch(() => {});
    const remaining = ts.filter((x) => x.id !== id);
    if (remaining.length === 0) {
      const fresh = NEWTAB_TAB(localId());
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      return;
    }
    setTabs(remaining);
    if (activeRef.current === id) setActiveTabId(remaining[Math.max(0, Math.min(idx, remaining.length - 1))].id);
  }, []);

  /** Web mode: the iframe finished loading (or was refused). */
  const markFrameLoaded = useCallback((tabId: string) => {
    setTabs((ts) => ts.map((x) => (x.id === tabId ? { ...x, loading: false } : x)));
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  return { tabs, activeTab, selectTab, newTab, closeTab, navigateTab, traverseTab, reloadTab, downloads, markFrameLoaded };
}

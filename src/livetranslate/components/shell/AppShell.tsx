import { useEffect, useState, type ReactNode } from "react";
import { Subtitles } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { useMediaQuery } from "../../hooks/useDom";
import { cn } from "../../utils/cn";
import { ConfirmDialog, Toasts } from "../ui/Modal";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";
import { GlobalSearch } from "./GlobalSearch";
import { OverviewPage } from "../../pages/OverviewPage";
import { LiveTranslatorPage } from "../../pages/LiveTranslatorPage";
import { BrowserPage } from "../../pages/browser/BrowserPage";
import { VideoLibraryPage } from "../../pages/VideoLibraryPage";
import { LanguageLibraryPage } from "../../pages/LanguageLibraryPage";
import { SubtitleEditorPage } from "../../pages/SubtitleEditorPage";
import { TranslationHistoryPage } from "../../pages/TranslationHistoryPage";
import { SettingsPage } from "../../pages/SettingsPage";
import type { PageId } from "../../types";
import { desktop } from "../../platform/desktop";
import { useSystemStatsDriver } from "../../hooks/useSystemStats";
import { useBrowserSessionSync } from "../../state/useBrowserSessionSync";

const PAGES: Record<PageId, () => ReactNode> = {
  overview: () => <OverviewPage />,
  translator: () => <LiveTranslatorPage />,
  browser: () => <BrowserPage />,
  library: () => <VideoLibraryPage />,
  languages: () => <LanguageLibraryPage />,
  editor: () => <SubtitleEditorPage />,
  history: () => <TranslationHistoryPage />,
  settings: () => <SettingsPage />,
};

/** Applies appearance preferences to the document root (theme, accent, motion). */
function useAppearance() {
  const { prefs } = useApp();
  const { theme, accent, reduceMotion } = prefs.general;
  useEffect(() => {
    const root = document.documentElement;
    const resolved = theme === "system" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
    root.dataset.theme = resolved;
    if (accent === "teal") delete root.dataset.accent;
    else root.dataset.accent = accent;
    root.dataset.motion = reduceMotion ? "reduced" : "full";
  }, [theme, accent, reduceMotion]);
}

export function AppShell() {
  const app = useApp();
  const { page, windowState, setWindowState, searchOpen, setSearchOpen, prefs, updatePrefs } = app;
  const { status } = useSession();
  useAppearance();
  useSystemStatsDriver();
  useBrowserSessionSync();
  // Desktop: the real window's state. Web: always full-bleed (the browser is the window).
  const [osMaximized, setOsMaximized] = useState(false);
  useEffect(() => {
    if (!desktop) return;
    void desktop.window.state().then((s) => setOsMaximized(s.maximized));
    return desktop.window.onState((s) => setOsMaximized(s.maximized));
  }, []);

  const wide = useMediaQuery("(min-width: 1180px)");
  const sidebarExpanded = prefs.general.sidebarExpanded && wide;

  // Global shortcuts: Ctrl+K search, Ctrl+B sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        setSearchOpen(!searchOpen);
      } else if (key === "b") {
        e.preventDefault();
        updatePrefs("general", { sidebarExpanded: !prefs.general.sidebarExpanded });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen, setSearchOpen, prefs.general.sidebarExpanded, updatePrefs]);

  if (!desktop && windowState === "closed") {
    return (
      <div className="flex h-full w-full items-center justify-center p-6">
        <div className="anim-scale-in flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-stroke bg-panel/80 px-8 py-9 text-center shadow-2xl shadow-black/40 backdrop-blur">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent/12 text-accent">
            <Subtitles className="size-6" strokeWidth={1.8} />
          </span>
          <div>
            <p className="text-[15px] font-semibold text-ink">Live Translate has been closed</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">Saved history, bookmarks and layouts are kept on the Family Cloud Server.</p>
          </div>
          <button
            type="button"
            onClick={() => setWindowState("normal")}
            className="h-9 rounded-lg bg-accent px-5 text-[13px] font-semibold text-accent-ink shadow-sm transition-[filter] hover:brightness-110 active:scale-[0.98]"
          >
            Reopen Live Translate
          </button>
        </div>
      </div>
    );
  }

  // The OS draws the window frame now; the app always fills its window.
  const minimized = !desktop && windowState === "minimized";

  return (
    <>
      <div className={cn("flex h-full w-full", minimized && "hidden")}>
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
          <TitleBar maximized={osMaximized} />
          <div className="flex min-h-0 flex-1">
            <Sidebar expanded={sidebarExpanded} />
            <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <div key={page} className="anim-page flex min-h-0 min-w-0 flex-1 flex-col">
                {PAGES[page]()}
              </div>
            </main>
          </div>
        </div>
      </div>

      {minimized && <MinimizedDock onRestore={() => setWindowState("normal")} running={status !== "idle"} />}

      <GlobalSearch open={searchOpen} />
      <ConfirmDialog />
      <Toasts />
    </>
  );
}

/** Taskbar-style dock shown while the window is minimized. */
function MinimizedDock({ onRestore, running }: { onRestore: () => void; running: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-[85] flex justify-center">
      <button
        type="button"
        onClick={onRestore}
        className="anim-slide-up pointer-events-auto flex items-center gap-2.5 rounded-xl border border-stroke-strong bg-panel/95 py-2 pl-2 pr-4 shadow-2xl shadow-black/50 backdrop-blur transition-transform hover:-translate-y-0.5"
      >
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-ink">
          <Subtitles className="size-4" strokeWidth={2.2} />
        </span>
        <span className="text-left">
          <span className="block text-[12.5px] font-semibold text-ink">Live Translate</span>
          <span className="block text-[11px] text-ink-3">{running ? "Translation running · click to restore" : "Click to restore"}</span>
        </span>
      </button>
    </div>
  );
}

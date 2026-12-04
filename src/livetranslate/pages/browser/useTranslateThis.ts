import { useCallback } from "react";
import type { BrowserTab, MediaItem } from "../../types";
import { useApp } from "../../state/AppContext";
import { useMediaLoader } from "../../state/SessionContext";
import { hostOf } from "../../data/web";

/** A browser tab as a media item: no file, no cues; audio comes from tab capture. */
export function browserMediaFor(tab: BrowserTab): MediaItem {
  const host = hostOf(tab.url);
  return {
    // Per tab *and* page: a tab that moves to another page is a different video (title, transcript).
    id: `tab:${tab.id}:${tab.url}`,
    title: tab.title || host || "Web video",
    fileName: "",
    folder: host,
    channel: host,
    sourceLang: "en",
    durationSec: 0,
    sizeBytes: 0,
    resolution: "1080p",
    uploadedAt: new Date().toISOString(),
    thumbnail: "",
    clip: "",
    description: tab.url,
    tags: [],
    tracks: [],
    cues: [],
    real: { kind: "browser", tabId: tab.id },
  };
}

/**
 * "Translate This Video": loads the page's video into the session with a browser source
 * (tab-aware, so the session can be followed across tabs) and opens the configuration panel.
 * Nothing starts until the user presses Start translation.
 */
export function useTranslateThis() {
  const app = useApp();
  const loadMedia = useMediaLoader();

  return useCallback(
    async (media: MediaItem, tabId: string): Promise<boolean> => {
      const tab = app.tabs.find((t) => t.id === tabId);
      if (!tab) return false;
      const host = hostOf(tab.url);
      const index = app.tabs.findIndex((t) => t.id === tabId) + 1;
      const ok = await loadMedia(media, {
        type: "browser",
        origin: `${host || "Web page"} · Tab ${index}`,
        tabId,
        host,
      });
      if (!ok) return false;
      app.setConfigOpen(true);
      app.setExpandedPanelHidden(false);
      app.patchLayout({ translationCollapsed: false, preset: app.layout.preset });
      app.setTranslatorSource("browser");
      return true;
    },
    [app, loadMedia],
  );
}

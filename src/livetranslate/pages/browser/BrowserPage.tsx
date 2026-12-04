import { useEffect, useRef, useState } from "react";
import { Columns2, Expand, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, RotateCcw, Rows2, Shrink } from "lucide-react";
import type { LayoutPreset } from "../../types";
import { useApp, LAYOUT_PRESETS } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { useElementSize, useEscape } from "../../hooks/useDom";
import { cn } from "../../utils/cn";
import { Badge, Button, IconButton, Segmented } from "../../components/ui/primitives";
import { Splitter } from "../../components/ui/Splitter";
import { NEW_TAB, hostOf } from "../../data/web";
import { desktop, isDesktop } from "../../platform/desktop";
import { BrowserChrome } from "./BrowserChrome";
import { BrowserViewport } from "./BrowserViewport";
import { TranslationPanel } from "./TranslationPanel";

export const RAIL_WIDTH = 52;
const MIN_BROWSER = 440;
const MIN_TRANSLATION = 288;
const DEFAULT_TRANSLATION = LAYOUT_PRESETS.split.translationWidth;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Browser workspace: browser column + resizable translation column.
 * Expanded video is a controlled layout state that stays inside the browser column,
 * so the app shell, sidebar and title bar remain visible.
 */
export function BrowserPage() {
  const app = useApp();
  const session = useSession();
  const { layout, videoExpanded, expandedPanelHidden } = app;
  const wrapRef = useRef<HTMLDivElement>(null);
  const { width: wrapWidth } = useElementSize(wrapRef);
  const [dragging, setDragging] = useState(false);

  const collapsed = layout.translationCollapsed || (videoExpanded && expandedPanelHidden);
  const maxTranslation = wrapWidth > 0 ? Math.max(MIN_TRANSLATION, wrapWidth - MIN_BROWSER) : 1200;
  const translationWidth = clamp(layout.translationWidth, MIN_TRANSLATION, maxTranslation);
  const rightWidth = collapsed ? RAIL_WIDTH : translationWidth;

  const widthRef = useRef(translationWidth);
  widthRef.current = translationWidth;

  // A translation that reads from a tab stops if that tab is closed.
  useEffect(() => {
    const tabId = session.source?.tabId;
    if (session.status === "idle" || !tabId) return;
    if (!app.tabs.some((t) => t.id === tabId)) {
      session.stopTranslation();
      app.toast("Translation stopped because its browser tab was closed.", "warning");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.tabs, session.status, session.source]);

  useEscape(() => exitExpanded(app), videoExpanded);

  // A capture is authorised for one site: if its tab navigates to another site, stop.
  const startHost = useRef<string | null>(null);
  const capturedTab = session.media?.real?.kind === "browser" && session.status !== "idle" ? app.tabs.find((t) => t.id === session.source?.tabId) : undefined;
  const capturedHost = capturedTab ? hostOf(capturedTab.url) : null;
  useEffect(() => {
    if (!capturedHost) {
      startHost.current = null;
      return;
    }
    if (startHost.current === null) startHost.current = capturedHost;
    else if (capturedHost !== startHost.current) {
      session.stopTranslation();
      app.toast(`Translation stopped: the tab moved from ${startHost.current} to ${capturedHost}.`, "warning");
      startHost.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturedHost]);

  // Subtitle overlay drawn above the page (desktop browser).
  const overlayVisible = !!capturedTab && capturedTab.id === app.activeTab.id && session.config.subtitlesOn;
  const cap = session.liveCaption;
  const { showOriginal, showTranslated, mode } = session.config;
  const overlayStatus =
    session.status === "starting"
      ? "Connecting…"
      : session.status === "paused"
        ? "Capture paused"
        : session.server.speechEngine === "not_installed"
          ? "Install the speech model in the Language Library for subtitles"
          : session.server.speechEngine === "error"
            ? session.server.message ?? "The speech engine couldn't start"
            : cap
              ? ""
              : "Listening…";
  const overlayOriginal = cap && showOriginal && mode !== "translated" ? cap.original : "";
  const overlayTranslated = cap && showTranslated && mode !== "original" && cap.translation !== cap.original ? cap.translation : "";
  useEffect(() => {
    void desktop?.browser
      .setOverlay({
        visible: overlayVisible,
        original: overlayVisible ? overlayOriginal : "",
        translated: overlayVisible ? overlayTranslated : "",
        status: overlayVisible ? overlayStatus : "",
      })
      .catch(() => {});
  }, [overlayVisible, overlayOriginal, overlayTranslated, overlayStatus]);
  useEffect(() => () => void desktop?.browser.setOverlay({ visible: false }).catch(() => {}), []);

  const onSplitDrag = (dx: number) => {
    const next = clamp(widthRef.current - dx, MIN_TRANSLATION, maxTranslation);
    widthRef.current = next;
    app.patchLayout({ translationWidth: next });
  };

  const resize = (delta: number) => {
    if (collapsed) return;
    app.patchLayout({ translationWidth: clamp(translationWidth + delta, MIN_TRANSLATION, maxTranslation) });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!videoExpanded && (
        <WorkspaceBar collapsed={collapsed} onResize={resize} />
      )}

      <div ref={wrapRef} className="flex min-h-0 flex-1 overflow-hidden">
        <section className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
          {videoExpanded ? <ExpandedBar /> : <BrowserChrome />}
          <BrowserViewport fill={videoExpanded} />
        </section>

        {!collapsed && (
          <Splitter
            orientation="vertical"
            label="Resize browser and translation panels"
            onDragState={setDragging}
            onDrag={onSplitDrag}
            onReset={() => app.patchLayout({ translationWidth: DEFAULT_TRANSLATION })}
          />
        )}

        <aside
          className={cn(
            "relative min-w-0 shrink-0 overflow-hidden bg-mica",
            collapsed ? "border-l border-stroke" : "",
            !dragging && "transition-[width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
          )}
          style={{ width: rightWidth }}
        >
          <TranslationPanel collapsed={collapsed} width={rightWidth} />
        </aside>
      </div>
    </div>
  );
}

function WorkspaceBar({ collapsed, onResize }: { collapsed: boolean; onResize: (delta: number) => void }) {
  const { layout, applyPreset, resetLayout, patchLayout } = useApp();
  return (
    <div className="flex h-10 shrink-0 items-center gap-2.5 border-b border-stroke bg-mica/60 px-3">
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-3">Workspace</span>
      <Segmented<LayoutPreset>
        size="sm"
        ariaLabel="Workspace layout"
        value={layout.preset}
        onChange={(p) => {
          if (p !== "custom") applyPreset(p);
        }}
        options={[
          { value: "browser-focus", label: "Browser Focus", icon: Maximize2, title: "The browser takes most of the workspace; translation becomes a compact panel" },
          { value: "split", label: "Split View", icon: Columns2, title: "Browser and translation controls side by side" },
          { value: "transcript", label: "Browser + Transcript", icon: Rows2, title: "Browser, compact controls and a live transcript" },
        ]}
      />
      {layout.preset === "custom" && <Badge tone="gold">Custom</Badge>}
      <div className="flex-1" />
      <ExpandVideoButton />
      <IconButton icon={Expand} label="Expand browser (give it 80 px more)" size="sm" disabled={collapsed} onClick={() => onResize(-80)} />
      <IconButton icon={Shrink} label="Reduce browser (give translation 80 px more)" size="sm" disabled={collapsed} onClick={() => onResize(80)} />
      <IconButton
        icon={collapsed ? PanelRightOpen : PanelRightClose}
        label={collapsed ? "Show translation panel" : "Collapse translation panel"}
        size="sm"
        active={!collapsed}
        onClick={() => patchLayout({ translationCollapsed: !layout.translationCollapsed, preset: layout.preset })}
      />
      <Button size="sm" variant="ghost" icon={RotateCcw} onClick={resetLayout}>
        Reset layout
      </Button>
    </div>
  );
}

/** Leaves expanded video: the page's contained fullscreen ends and the previous layout returns. */
function exitExpanded(app: ReturnType<typeof useApp>) {
  if (desktop && app.activeTab.native) void desktop.browser.setVideoFullscreen(app.activeTab.id, false).catch(() => {});
  app.setVideoExpanded(false);
}

/**
 * Expanded video stays inside the browser column: the page's video fills the browser viewport
 * (desktop: contained HTML fullscreen; remote: the embedded page fills the column) while the
 * title bar, sidebar and translation panel stay where they are.
 */
function ExpandVideoButton() {
  const app = useApp();
  const tab = app.activeTab;
  const isPage = tab.url !== NEW_TAB && !tab.error;
  const hasVideo = isDesktop ? (tab.videoCount ?? 0) > 0 : isPage;
  const expand = async () => {
    if (desktop && tab.native) {
      const ok = await desktop.browser.setVideoFullscreen(tab.id, true).catch(() => false);
      if (!ok) {
        app.toast("This page has no visible video to expand.", "warning");
        return;
      }
    }
    app.setVideoExpanded(true);
  };
  return <IconButton icon={Maximize2} label={hasVideo ? "Expand video inside the workspace" : "No video on this page"} size="sm" disabled={!hasVideo} onClick={expand} />;
}

function ExpandedBar() {
  const app = useApp();
  const session = useSession();
  const tab = app.activeTab;
  return (
    <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-white/10 bg-[#080b10] px-3 text-white" data-testid="expanded-bar">
      <Button size="sm" variant="secondary" icon={Minimize2} onClick={() => exitExpanded(app)} className="border-white/15 bg-white/10 text-white hover:bg-white/18">
        Exit expanded video
      </Button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold">{tab.title || hostOf(tab.url)}</p>
        <p className="truncate text-[10.5px] text-white/50">{hostOf(tab.url)} · Expanded inside the browser · press Esc to exit</p>
      </div>
      <Badge tone={session.status === "active" ? "live" : "neutral"} dot={session.status === "active"}>
        {session.status === "active" ? "Live subtitles" : "Subtitles off"}
      </Badge>
      <IconButton
        icon={app.expandedPanelHidden ? PanelRightOpen : PanelRightClose}
        label={app.expandedPanelHidden ? "Show translation panel" : "Hide translation panel"}
        size="sm"
        className="text-white/80 hover:bg-white/10 hover:text-white"
        onClick={() => app.setExpandedPanelHidden(!app.expandedPanelHidden)}
      />
    </div>
  );
}

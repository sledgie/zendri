import { useEffect, useRef, useState } from "react";
import { Captions, Clapperboard, Languages, Lock, Mic, PanelRightClose, PanelRightOpen, Play, Subtitles, Globe } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { useElementSize } from "../../hooks/useDom";
import { cn } from "../../utils/cn";
import { Button, IconButton, Tip } from "../../components/ui/primitives";
import { Splitter } from "../../components/ui/Splitter";
import { TranslationControls } from "../../components/translation/TranslationControls";
import { TranscriptPanel } from "../../components/translation/TranscriptPanel";
import { getMedia } from "../../data/media";
import { siteForUrl, videoForUrl } from "../../data/web";
import { fmtClock } from "../../lib/format";
import { useTranslateThis } from "./useTranslateThis";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Translation column for the browser workspace. Tracks the active tab's video,
 * asks for tab-audio permission before capture, and can collapse to a rail.
 */
export function TranslationPanel({ collapsed, width }: { collapsed: boolean; width: number }) {
  const app = useApp();
  const session = useSession();
  const translateThis = useTranslateThis();
  const splitRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(splitRef);
  const ratioRef = useRef(app.layout.controlsRatio);
  ratioRef.current = app.layout.controlsRatio;
  const [promptOpen, setPromptOpen] = useState(false);

  const compact = width < 340;
  const tab = app.activeTab;
  const site = siteForUrl(tab.url);
  const pageMedia = getMedia(videoForUrl(tab.url));
  const sessionRunning = session.status !== "idle";
  const sessionHere = sessionRunning && session.source?.tabId === tab.id;
  const sessionElsewhere = sessionRunning && session.source?.type === "browser" && session.source?.tabId !== tab.id;
  const host = session.source?.host ?? site?.host ?? "";
  const { transcriptVisible, controlsRatio } = app.layout;
  const showConfig = app.configOpen || sessionHere;

  useEffect(() => setPromptOpen(false), [tab.id]);

  const dotClass =
    session.status === "active" ? "bg-live anim-live" : session.status === "paused" ? "bg-warn" : session.status === "starting" ? "bg-gold" : "bg-ink-3/50";

  const expand = () => {
    app.setExpandedPanelHidden(false);
    app.patchLayout({ translationCollapsed: false, preset: app.layout.preset });
  };

  /* Permission gate: tab audio is only captured after the user allows it for this site. */
  const requestStart = (): boolean => {
    if (session.source?.type !== "browser") return true;
    const perm = app.getPermission(host, "audio");
    if (perm === "allow") return true;
    if (perm === "block") {
      app.toast(`Tab audio is blocked for ${site?.name ?? host}. Change it under site permissions.`, "warning");
      return false;
    }
    setPromptOpen(true);
    return false;
  };

  if (collapsed) {
    return (
      <div className="flex h-full flex-col items-center gap-2 py-3">
        <IconButton icon={PanelRightOpen} label="Show translation panel" size="md" onClick={expand} tip="right" />
        <IconButton
          icon={Languages}
          label={pageMedia ? "Translate this video" : "No video on this page"}
          size="md"
          active={sessionHere}
          tip="right"
          onClick={async () => {
            expand();
            if (pageMedia) await translateThis(pageMedia, tab.id);
          }}
        />
        <Tip label={sessionRunning ? `Session: ${session.status}` : "Not translating"} side="right">
          <span className={cn("mt-1 size-2.5 rounded-full", dotClass)} />
        </Tip>
        <span className="vertical-label mt-3 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-ink-3">Translation</span>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-stroke px-3">
        <Languages className="size-4 text-accent" strokeWidth={2} />
        <h2 className="text-[13px] font-semibold text-ink">Translation</h2>
        {sessionRunning && (
          <span className="flex items-center gap-1.5 text-[11px] text-ink-3">
            <span className={cn("size-1.5 rounded-full", dotClass)} />
            {session.status === "active" ? "Live" : session.status === "paused" ? "Paused" : session.status === "starting" ? "Preparing" : ""}
          </span>
        )}
        <div className="flex-1" />
        <IconButton
          icon={Subtitles}
          label={transcriptVisible ? "Hide transcript" : "Show live transcript"}
          size="sm"
          active={transcriptVisible}
          onClick={() => app.patchLayout({ transcriptVisible: !transcriptVisible })}
        />
        <IconButton icon={PanelRightClose} label="Collapse translation panel" size="sm" onClick={() => app.patchLayout({ translationCollapsed: true, preset: app.layout.preset })} />
      </header>

      <div ref={splitRef} className="flex min-h-0 flex-1 flex-col">
        <div
          className={cn("min-h-0 space-y-3 overflow-y-auto p-3", !transcriptVisible && "flex-1")}
          style={transcriptVisible ? { height: Math.max(180, height * controlsRatio) } : undefined}
        >
          {/* Current page video */}
          {!pageMedia ? (
            <div className="rounded-xl border border-dashed border-stroke-strong p-4 text-center">
              <span className="mx-auto flex size-10 items-center justify-center rounded-xl bg-raised text-ink-3">
                <Clapperboard className="size-5" strokeWidth={1.7} />
              </span>
              <p className="mt-2.5 text-[12.5px] font-semibold text-ink">No video on this page</p>
              <p className="mx-auto mt-1 max-w-[260px] text-[11.5px] leading-snug text-ink-3">
                Open a video on a supported site in the browser. Its translate option appears here.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                <Button size="xs" variant="secondary" icon={Globe} onClick={() => app.navigateTab(tab.id, "https://koistream.tv/")}>
                  KoiStream
                </Button>
                <Button size="xs" variant="secondary" icon={Globe} onClick={() => app.navigateTab(tab.id, "https://kyoto-guide.org/tea-ceremony")}>
                  Kyoto Guide
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-stroke bg-panel p-3">
              <div className="flex gap-3">
                <img src={pageMedia.thumbnail} alt="" className="aspect-video w-[104px] shrink-0 rounded-md object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-ink">{pageMedia.title}</p>
                  <p className="mt-1 truncate text-[11px] text-ink-3">
                    {site?.name ?? "Web"} · {fmtClock(pageMedia.durationSec)}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-3">
                    <span className="mono rounded bg-ink/8 px-1 font-semibold text-ink-2">{pageMedia.sourceLang.toUpperCase()}</span>
                    detected speech
                  </div>
                </div>
              </div>
              {!showConfig && (
                <Button variant="primary" block icon={Languages} className="mt-3" onClick={() => void translateThis(pageMedia, tab.id)}>
                  Translate This Video
                </Button>
              )}
              {showConfig && sessionHere && (
                <p className="mt-3 flex items-center gap-2 rounded-lg bg-live/10 px-2.5 py-1.5 text-[11.5px] font-medium text-live">
                  <Captions className="size-3.5" strokeWidth={2.2} />
                  Subtitles are running for this video
                </p>
              )}
            </div>
          )}

          {sessionElsewhere && (
            <div className="flex items-center gap-2.5 rounded-lg border border-live/30 bg-live/8 px-3 py-2.5 text-[11.5px]">
              <span className="size-2 shrink-0 rounded-full bg-live anim-live" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">Translating in another tab</p>
                <p className="truncate text-ink-3">{session.media?.title}</p>
              </div>
              <Button size="xs" variant="secondary" onClick={() => session.source?.tabId && app.selectTab(session.source.tabId)}>
                Show tab
              </Button>
            </div>
          )}

          {promptOpen && (
            <AudioPermissionPrompt
              siteName={site?.name ?? host}
              onBlock={() => {
                app.setPermission(host, "audio", "block");
                setPromptOpen(false);
                app.toast("Tab audio blocked for this site.", "info");
              }}
              onOnce={() => {
                setPromptOpen(false);
                session.startTranslation();
              }}
              onAlways={() => {
                app.setPermission(host, "audio", "allow");
                setPromptOpen(false);
                session.startTranslation();
              }}
            />
          )}

          {showConfig && (
            <div className="space-y-4 pt-1">
              <TranslationControls variant={compact ? "compact" : "full"} onBeforeStart={requestStart} />
            </div>
          )}
        </div>

        {transcriptVisible && (
          <>
            <Splitter
              orientation="horizontal"
              label="Resize controls and transcript"
              onReset={() => app.patchLayout({ controlsRatio: 0.55 })}
              onDrag={(dy) => {
                if (!height) return;
                const next = clamp(ratioRef.current + dy / height, 0.25, 0.8);
                ratioRef.current = next;
                app.patchLayout({ controlsRatio: next, preset: app.layout.preset });
              }}
            />
            <div className="flex min-h-[150px] flex-1 flex-col border-t border-stroke">
              <TranscriptPanel compact className="min-h-0 flex-1" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AudioPermissionPrompt({
  siteName,
  onBlock,
  onOnce,
  onAlways,
}: {
  siteName: string;
  onBlock: () => void;
  onOnce: () => void;
  onAlways: () => void;
}) {
  return (
    <div className="anim-slide-up space-y-3 rounded-xl border border-gold/40 bg-gold/8 p-3.5">
      <div className="flex gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gold/16 text-gold">
          <Mic className="size-4" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-ink">Allow tab audio capture?</p>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-2">
            Live Translate would listen to audio from {siteName}'s tab to create subtitles on your server. Raw audio isn't kept by default, and you can stop it at any time.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="ghost" onClick={onBlock}>
          Block
        </Button>
        <Button size="sm" variant="secondary" onClick={onOnce}>
          Allow once
        </Button>
        <Button size="sm" variant="primary" icon={Lock} onClick={onAlways}>
          Always for {siteName}
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-[10.5px] text-ink-3">
        <Play className="size-3" /> Permission decisions are stored per site under Settings → Privacy.
      </p>
    </div>
  );
}

import { useRef } from "react";
import { Captions, Clapperboard, Languages, PanelRightClose, PanelRightOpen, Subtitles, Globe, Volume2 } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { useElementSize } from "../../hooks/useDom";
import { cn } from "../../utils/cn";
import { Button, IconButton, Tip } from "../../components/ui/primitives";
import { Splitter } from "../../components/ui/Splitter";
import { TranslationControls } from "../../components/translation/TranslationControls";
import { TranscriptPanel } from "../../components/translation/TranscriptPanel";
import { hostOf, NEW_TAB_QUICK_LINKS } from "../../data/web";
import { browserMediaFor, useTranslateThis } from "./useTranslateThis";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Translation column for the browser workspace. Tracks the active tab's video (detected in the
 * page) and can collapse to a rail. Consent for tab audio is asked when the session starts.
 */
export function TranslationPanel({ collapsed, width }: { collapsed: boolean; width: number }) {
  const app = useApp();
  const session = useSession();
  const translateThis = useTranslateThis();
  const splitRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(splitRef);
  const ratioRef = useRef(app.layout.controlsRatio);
  ratioRef.current = app.layout.controlsRatio;
  const compact = width < 340;
  const tab = app.activeTab;
  const pageHasMedia = !!tab.native && ((tab.videoCount ?? 0) > 0 || !!tab.audible);
  const pageMedia = pageHasMedia ? browserMediaFor(tab) : null;
  const pageHost = hostOf(tab.url);
  const sessionRunning = session.status !== "idle";
  const sessionHere = sessionRunning && session.source?.tabId === tab.id;
  const sessionElsewhere = sessionRunning && session.source?.type === "browser" && session.source?.tabId !== tab.id;
  const { transcriptVisible, controlsRatio } = app.layout;
  const showConfig = app.configOpen || sessionHere;

  const dotClass =
    session.status === "active" ? "bg-live anim-live" : session.status === "paused" ? "bg-warn" : session.status === "starting" ? "bg-gold" : "bg-ink-3/50";

  const expand = () => {
    app.setExpandedPanelHidden(false);
    app.patchLayout({ translationCollapsed: false, preset: app.layout.preset });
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
                Open a page with a video and start playing it. Its translate option appears here.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {NEW_TAB_QUICK_LINKS.slice(0, 2).map((l) => (
                  <Button key={l.url} size="xs" variant="secondary" icon={Globe} onClick={() => app.navigateTab(tab.id, l.url)}>
                    {l.title}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-stroke bg-panel p-3">
              <div className="flex gap-3">
                <span className="flex aspect-video w-[104px] shrink-0 items-center justify-center overflow-hidden rounded-md bg-black">
                  {tab.favicon ? <img src={tab.favicon} alt="" className="size-7" /> : <Globe className="size-6 text-white/40" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-ink">{pageMedia.title}</p>
                  <p className="mt-1 truncate text-[11px] text-ink-3">
                    {pageHost || "Web page"}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-3">
                    {tab.audible ? (
                      <>
                        <Volume2 className="size-3.5 text-live" /> Playing sound
                      </>
                    ) : (
                      <>
                        <Clapperboard className="size-3.5" /> {tab.videoCount ?? 0} video{tab.videoCount === 1 ? "" : "s"} on the page
                      </>
                    )}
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

          {showConfig && (
            <div className="space-y-4 pt-1">
              <TranslationControls variant={compact ? "compact" : "full"} />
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

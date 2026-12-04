import { useRef, useState } from "react";
import {
  AlertCircle,
  Captions,
  Clapperboard,
  ExternalLink,
  Globe,
  HardDrive,
  Info,
  Lock,
  Mic,
  Minimize2,
  Pause,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Radio,
  Search,
  ShieldCheck,
  Square,
  Upload,
  ChevronDown,
  ChevronRight,
  MonitorUp,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { RealVideoPanel } from "../components/library/RealVideoPanel";
import { browserMediaFor } from "./browser/useTranslateThis";
import { streamMedia } from "../state/videoLibrary";
import { isDesktop } from "../platform/desktop";
import { hostOf, NEW_TAB_QUICK_LINKS } from "../data/web";
import type { MediaItem, SourceType } from "../types";
import { useApp } from "../state/AppContext";
import { useSession, usePlayback } from "../state/SessionContext";
import { usePersistentState } from "../hooks/usePersistentState";
import { useEscape } from "../hooks/useDom";
import { MEDIA, getMedia } from "../data/media";
import { fmtBytes, fmtClock, fmtDuration, fmtRelative } from "../lib/format";
import { cn } from "../utils/cn";
import { Badge, Button, EmptyState, IconButton, LangBadge, Segmented, Divider } from "../components/ui/primitives";
import { Select } from "../components/ui/Popover";
import { Splitter } from "../components/ui/Splitter";
import { VideoPlayer } from "../components/player/VideoPlayer";
import { TranscriptPanel } from "../components/translation/TranscriptPanel";
import { TranslationControls } from "../components/translation/TranslationControls";
import { ExportMenu } from "../components/translation/ExportMenu";
import { useOpenInTranslator } from "../state/useOpenInTranslator";

const SOURCE_OPTIONS: { value: SourceType; label: string; icon: LucideIcon }[] = [
  { value: "local", label: "Local video", icon: HardDrive },
  { value: "browser", label: "Built-in browser", icon: Globe },
  { value: "online", label: "Online streaming", icon: Radio },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function LiveTranslatorPage() {
  const app = useApp();
  const session = useSession();
  const [sourcesOpen, setSourcesOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1280);
  const [cfgWidth, setCfgWidth] = usePersistentState<number>("lt.translator.cfg.v1", 344);
  const [maximized, setMaximized] = useState(false);
  const cfgRef = useRef(cfgWidth);
  cfgRef.current = cfgWidth;
  useEscape(() => setMaximized(false), maximized);

  const { media, status, config } = session;
  const source = app.translatorSource;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-stroke bg-mica/40 px-4">
        <Segmented<SourceType> ariaLabel="Video source" value={source} onChange={app.setTranslatorSource} options={SOURCE_OPTIONS} />
        <IconButton
          icon={sourcesOpen ? PanelLeftClose : PanelLeftOpen}
          label={sourcesOpen ? "Hide source panel" : "Show source panel"}
          size="sm"
          onClick={() => setSourcesOpen((v) => !v)}
        />
        <div className="flex-1" />
        <div className="hidden items-center gap-2 text-[12px] text-ink-3 lg:flex">
          <span>Mode</span>
          <Badge tone="accent">{modeLabel(config.mode)}</Badge>
          <Divider vertical />
          <span className="flex items-center gap-1.5">
            <LangBadge code={config.autoDetect ? config.originalLang : config.originalLang} />
            {config.autoDetect && <span className="text-[11px] text-ink-3">auto</span>}
            <span>→</span>
            <LangBadge code={config.targetLang} />
          </span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {sourcesOpen && (
          <aside className="flex min-h-0 w-[296px] shrink-0 flex-col border-r border-stroke bg-mica/50">
            {source === "local" && <LocalSourcePanel />}
            {source === "browser" && <BrowserSourcePanel />}
            {source === "online" && <OnlineSourcePanel />}
          </aside>
        )}

        {/* Centre: player, session bar, transcript */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className={cn("bg-black", maximized ? "absolute inset-0 z-30 flex flex-col" : "relative shrink-0")}>
            {media?.real && (media.real.kind === "browser" || media.real.kind === "stream") ? (
              <LiveSourceStage className={cn(maximized ? "h-full w-full min-h-0 flex-1" : "aspect-video max-h-[52vh] w-full")} />
            ) : media ? (
              <VideoPlayer
                media={media}
                source={session.source ?? { type: "local", origin: "Family Videos" }}
                className={cn(maximized ? "h-full w-full min-h-0 flex-1" : "aspect-video max-h-[52vh] w-full")}
                maximized={maximized}
                onToggleMaximize={() => setMaximized((m) => !m)}
                topLeft={<SourceBadge />}
                topRight={
                  maximized ? (
                    <span className="hidden items-center gap-1.5 rounded-md bg-black/45 px-2 py-1 text-[11px] text-white/80 backdrop-blur md:flex">
                      <Minimize2 className="size-3" /> Esc to exit
                    </span>
                  ) : null
                }
              />
            ) : (
              <EmptyStage />
            )}
          </div>

          <SessionBar />

          <div className="flex min-h-0 flex-1 flex-col border-t border-stroke">
            <TranscriptPanel className="min-h-0 flex-1" />
          </div>
        </div>

        <Splitter
          orientation="vertical"
          label="Resize translation settings panel"
          onReset={() => setCfgWidth(344)}
          onDrag={(dx) => {
            const next = clamp(cfgRef.current - dx, 300, 540);
            cfgRef.current = next;
            setCfgWidth(next);
          }}
        />

        <aside className="min-h-0 shrink-0 overflow-y-auto bg-mica/40" style={{ width: cfgWidth }}>
          <div className="space-y-5 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink">Translation settings</h2>
              <Badge tone={status === "idle" ? "neutral" : "live"} dot={status !== "idle"}>
                {status === "idle" ? "Not running" : status === "starting" ? "Preparing" : status === "paused" ? "Paused" : "Running"}
              </Badge>
            </div>
            <TranslationControls variant="full" hideSession />
          </div>
        </aside>
      </div>
    </div>
  );
}

function modeLabel(mode: string) {
  return (
    {
      original: "Original",
      translated: "Translated",
      dual: "Dual language",
      side: "Side by side",
      floating: "Floating",
      transcript: "Transcript",
    } as Record<string, string>
  )[mode];
}

function SourceBadge() {
  const { source, media } = useSession();
  if (!media) return null;
  const icon = source?.type === "browser" ? Globe : source?.type === "online" ? Radio : HardDrive;
  const label = source?.type === "browser" ? "Browser" : source?.type === "online" ? "Online" : "Local";
  return (
    <Badge tone="neutral" icon={icon} className="h-6 bg-black/50 px-2 text-[11px] text-white/90 backdrop-blur">
      {label} · {source?.origin ?? "Family Videos"}
    </Badge>
  );
}

function EmptyStage() {
  const app = useApp();
  return (
    <div className="flex aspect-video max-h-[52vh] w-full items-center justify-center bg-[radial-gradient(ellipse_at_center,#17202c_0%,#07090c_70%)]">
      <EmptyState
        icon={Clapperboard}
        title="Choose a video to begin"
        description="Pick a file from the family library, a page open in the built-in browser, or a supported streaming service. Subtitles appear over the video once translation starts."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={Clapperboard} onClick={() => app.navigate("library")}>
              Browse Video Library
            </Button>
            <Button variant="secondary" icon={Globe} onClick={() => app.navigate("browser")}>
              Open Web Browser
            </Button>
          </div>
        }
      />
    </div>
  );
}

/** Start / pause / resume / stop plus export, shown under the player. */
function SessionBar() {
  const app = useApp();
  const session = useSession();
  const { time, duration } = { time: usePlayback().time, duration: usePlayback().duration };
  const { media, status, config, startedAt, stage } = session;
  const cues = media ? app.drafts[media.id] ?? media.cues : [];
  const translating = status === "active" || status === "paused" || status === "starting";
  const real = !!media?.real;
  const stageLabel = real
    ? ["Creating the server session", "Connecting to the server", "Starting audio capture"][Math.min(stage, 2)]
    : ["Voice activity", "Speech recognition", "Translation"][Math.min(stage, 2)];

  const onStart = () => {
    if (!media) return app.toast("Choose a video first.", "warning");
    session.startTranslation();
  };

  const stateLabel = !media
    ? "No video loaded"
    : status === "idle"
      ? "Ready to translate"
      : status === "starting"
        ? real
          ? `${stageLabel}…`
          : `Loading ${stageLabel.toLowerCase()}…`
        : status === "paused"
          ? "Translation paused"
          : real
            ? "Capturing audio · connected"
            : "Translating live";

  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-t border-stroke bg-mica/70 px-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={cn(
            "size-2 shrink-0 rounded-full",
            status === "active" ? "bg-live anim-live" : status === "paused" ? "bg-warn" : status === "starting" ? "bg-gold" : "bg-ink-3/50",
          )}
        />
        <span className="truncate text-[12.5px] font-semibold text-ink">{stateLabel}</span>
        {translating && startedAt && !real && (
          <span className="mono hidden text-[11px] text-ink-3 sm:inline">· {fmtClock(time)} / {fmtClock(duration)}</span>
        )}
        {real && session.capture.active && <LevelMeter level={session.capture.level} />}
        {session.lastError && status === "idle" && (
          <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-warn" data-testid="session-error">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="truncate" title={session.lastError}>{session.lastError}</span>
          </span>
        )}
      </div>

      <div className="flex-1" />

      {media && status === "idle" && (
        <Button variant="primary" size="md" icon={session.lastError ? RefreshCw : Play} onClick={onStart}>
          {session.lastError ? "Try again" : "Start translation"}
        </Button>
      )}
      {media && status === "starting" && (
        <Button variant="subtle" size="md" loading disabled>
          Preparing…
        </Button>
      )}
      {media && (status === "active" || status === "paused") && (
        <>
          {status === "active" ? (
            <Button variant="secondary" size="md" icon={Pause} onClick={session.pauseTranslation}>
              Pause
            </Button>
          ) : (
            <Button variant="primary" size="md" icon={Play} onClick={session.resumeTranslation}>
              Resume
            </Button>
          )}
          <Button variant="danger" size="md" icon={Square} onClick={session.stopTranslation} className="border border-danger/30">
            Stop
          </Button>
        </>
      )}
      {media && (
        <ExportMenu cues={cues} title={media.title} target={config.targetLang} content="dual" label="Export" size="md" />
      )}
    </div>
  );
}

/* ───────────────────────── Source panels ───────────────────────── */

function PanelHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="border-b border-stroke px-4 pb-3 pt-3.5">
      <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
      <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">{description}</p>
    </div>
  );
}

function LocalSourcePanel() {
  const session = useSession();
  const openInTranslator = useOpenInTranslator();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "name" | "duration">("recent");
  const [picked, setPicked] = useState<string | null>(session.media?.id ?? null);

  const list = MEDIA.filter((m) => {
    const q = query.trim().toLowerCase();
    return !q || m.title.toLowerCase().includes(q) || m.fileName.toLowerCase().includes(q) || m.tags.some((t) => t.includes(q));
  }).sort((a, b) => {
    if (sort === "name") return a.title.localeCompare(b.title);
    if (sort === "duration") return b.durationSec - a.durationSec;
    return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
  });
  const selected: MediaItem | null = getMedia(picked) ?? null;
  const [samplesOpen, setSamplesOpen] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Your videos" description={isDesktop ? "Videos on this computer or on the Family Cloud Server." : "Videos stored on the Family Cloud Server."} />
      <div className={cn("flex min-h-0 flex-col", samplesOpen ? "max-h-[45%]" : "flex-1")}>
        <RealVideoPanel compact />
      </div>
      <button
        type="button"
        onClick={() => setSamplesOpen((v) => !v)}
        className="flex shrink-0 items-center gap-1.5 border-t border-stroke px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3 hover:text-ink-2"
      >
        {samplesOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />} Sample clips (demo subtitles)
      </button>
      {samplesOpen && (
      <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 pt-1">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-stroke bg-well px-2.5 focus-within:border-accent/50">
          <Search className="size-3.5 text-ink-3" strokeWidth={2} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a file…" aria-label="Find a local video" className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-3" />
        </div>
        <Select
          label="Sort videos"
          size="sm"
          width={112}
          value={sort}
          onChange={setSort}
          options={[
            { value: "recent", label: "Recent" },
            { value: "name", label: "Name" },
            { value: "duration", label: "Longest" },
          ]}
        />
      </div>

      {selected && (
        <div className="anim-slide-up space-y-3 border-b border-stroke px-3 py-3">
          <div className="relative overflow-hidden rounded-lg bg-black">
            <img src={selected.thumbnail} alt="" className="aspect-video w-full object-cover" />
            <span className="mono absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10.5px] text-white">{fmtClock(selected.durationSec)}</span>
          </div>
          <div>
            <p className="line-clamp-2 text-[12.5px] font-semibold text-ink">{selected.title}</p>
            <p className="mono mt-0.5 truncate text-[10.5px] text-ink-3">{selected.fileName}</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px]">
            <dt className="text-ink-3">Size</dt>
            <dd className="text-right text-ink-2">{fmtBytes(selected.sizeBytes)}</dd>
            <dt className="text-ink-3">Duration</dt>
            <dd className="text-right text-ink-2">{fmtDuration(selected.durationSec)}</dd>
            <dt className="text-ink-3">Resolution</dt>
            <dd className="text-right text-ink-2">{selected.resolution}</dd>
            <dt className="text-ink-3">Uploaded</dt>
            <dd className="text-right text-ink-2">{fmtRelative(selected.uploadedAt)}</dd>
          </dl>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-ink-3">Subtitle tracks</span>
            {selected.tracks.map((t) => (
              <Badge key={t.id} tone={t.kind === "translated" ? "accent" : "neutral"} title={t.label}>
                {t.lang.toUpperCase()} · {t.kind === "embedded" ? "embedded" : t.kind === "translated" ? "translated" : "external"}
              </Badge>
            ))}
          </div>
          <Button
            variant={session.media?.id === selected.id ? "secondary" : "primary"}
            block
            icon={session.media?.id === selected.id ? Captions : Upload}
            onClick={() => void openInTranslator(selected, { type: "local", origin: "Family Videos" })}
          >
            {session.media?.id === selected.id ? "Loaded · reload source" : "Load into translator"}
          </Button>
        </div>
      )}

      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2" aria-label="Video files">
        {list.length === 0 && <li className="px-3 py-8 text-center text-[12px] text-ink-3">No files match “{query}”.</li>}
        {list.map((m) => {
          const active = m.id === picked;
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setPicked(m.id)}
                aria-pressed={active}
                className={cn(
                  "grid w-full grid-cols-[84px_minmax(0,1fr)] gap-2.5 rounded-lg p-1.5 text-left transition-colors",
                  active ? "bg-accent/10 ring-1 ring-inset ring-accent/40" : "hover:bg-hover",
                )}
              >
                <span className="relative block overflow-hidden rounded-md bg-black">
                  <img src={m.thumbnail} alt="" className="aspect-video w-full object-cover" />
                </span>
                <span className="min-w-0 py-0.5">
                  <span className="line-clamp-2 text-[12px] font-medium leading-snug text-ink">{m.title}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-[10.5px] text-ink-3">
                    <span className="mono">{fmtClock(m.durationSec)}</span>·<span>{fmtBytes(m.sizeBytes)}</span>
                  </span>
                  <span className="mt-1 flex gap-1">
                    {m.tracks.slice(0, 3).map((t) => (
                      <LangBadge key={t.id} code={t.lang} />
                    ))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      </div>
      )}
    </div>
  );
}

function BrowserSourcePanel() {
  const app = useApp();
  const session = useSession();
  const openInTranslator = useOpenInTranslator();
  const found = app.tabs.map((t, i) => ({ tab: t, index: i })).filter(({ tab }) => tab.native && ((tab.videoCount ?? 0) > 0 || tab.audible));
  const policy = app.prefs.privacy.capturePolicy;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Video from the built-in browser" description="Translate a video playing in a page you have open. The browser keeps running while you translate." />
      <div className="space-y-3 overflow-y-auto p-3">
        {!isDesktop ? (
          <div className="flex gap-2.5 rounded-lg border border-gold/35 bg-gold/8 p-3 text-[11.5px] leading-relaxed text-ink-2">
            <Info className="mt-0.5 size-4 shrink-0 text-gold" />
            <p>
              The built-in browser runs in the Live Translate desktop app. On this device, use <b>Online streaming → Share a browser tab</b> to translate a
              video playing in your own browser.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-lg border border-stroke bg-panel p-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
              <Globe className="size-4" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-ink">Open pages are checked for video</p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">Nothing is captured until you start a session and allow capture for that tab.</p>
            </div>
          </div>
        )}
        <Button variant="secondary" block icon={Globe} iconRight={ExternalLink} onClick={() => app.navigate("browser")}>
          Open Built-in Browser
        </Button>

        <div className="flex items-center justify-between rounded-lg border border-stroke bg-well/60 px-3 py-2.5 text-[11.5px]">
          <span className="flex items-center gap-2 text-ink-2">
            <Mic className="size-3.5 text-ink-3" strokeWidth={2} /> Tab audio capture
          </span>
          <Badge tone={policy === "trusted" ? "ok" : policy === "never" ? "danger" : "warn"}>
            {policy === "trusted" ? "Without asking" : policy === "never" ? "Never" : "Ask each time"}
          </Badge>
        </div>

        <h3 className="pt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Detected in open tabs</h3>
        {found.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="No videos detected"
            description="Open a page with a video in the browser (and start it playing), then come back here."
            action={
              <Button size="sm" variant="secondary" onClick={() => app.navigate("browser")}>
                Go to the browser
              </Button>
            }
            className="py-6"
          />
        ) : (
          found.map(({ tab, index }) => {
            const m = browserMediaFor(tab);
            const host = hostOf(tab.url);
            const isLoaded = session.media?.id === m.id;
            return (
              <div key={tab.id} className={cn("space-y-2 rounded-lg border p-2.5", isLoaded ? "border-accent/50 bg-accent/6" : "border-stroke bg-panel")}>
                <div className="flex items-center gap-2 text-[11px] text-ink-3">
                  {tab.favicon ? <img src={tab.favicon} alt="" className="size-4 rounded-sm" /> : <Globe className="size-3.5" />}
                  <span className="truncate">{host} · Tab {index + 1}</span>
                  {app.activeTab.id === tab.id && <Badge tone="accent">Active</Badge>}
                  {tab.audible && <Badge tone="live">Playing sound</Badge>}
                </div>
                <p className="line-clamp-2 text-[12px] font-medium text-ink">{tab.title || host}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={isLoaded ? "secondary" : "primary"}
                    className="flex-1"
                    icon={isLoaded ? Captions : Play}
                    onClick={() => void openInTranslator(m, { type: "browser", origin: `${host} · Tab ${index + 1}`, tabId: tab.id, host })}
                  >
                    {isLoaded ? "In session" : "Use this video"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      app.selectTab(tab.id);
                      app.navigate("browser");
                    }}
                  >
                    Show tab
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function OnlineSourcePanel() {
  const app = useApp();
  const session = useSession();
  const openInTranslator = useOpenInTranslator();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        title="Online streaming"
        description={isDesktop ? "Open a streaming site in the built-in browser, then translate it from its tab." : "Translate a video playing in another tab of this browser."}
      />
      <div className="space-y-3 overflow-y-auto p-3">
        {isDesktop ? (
          <>
            {NEW_TAB_QUICK_LINKS.map((s) => (
              <div key={s.url} className="flex items-center gap-2.5 rounded-lg border border-stroke bg-panel p-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-canvas" style={{ background: s.color }}>
                  {s.letter}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-ink">{s.title}</p>
                  <p className="truncate text-[10.5px] text-ink-3">{hostOf(s.url)}</p>
                </div>
                <Button
                  size="xs"
                  variant="subtle"
                  icon={ExternalLink}
                  onClick={() => {
                    app.newTab(s.url);
                    app.navigate("browser");
                  }}
                >
                  Open
                </Button>
              </div>
            ))}
          </>
        ) : (
          <div className="space-y-2.5 rounded-lg border border-stroke bg-panel p-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-accent/12 text-accent">
                <MonitorUp className="size-4" />
              </span>
              <div>
                <p className="text-[12.5px] font-semibold text-ink">Share a browser tab</p>
                <p className="text-[11px] text-ink-3">Chrome or Edge on a computer</p>
              </div>
            </div>
            <ol className="list-decimal space-y-1 pl-4 text-[11.5px] leading-snug text-ink-2">
              <li>Start the video in another tab.</li>
              <li>Press Start translation, choose that tab and turn on <b>Share tab audio</b>.</li>
              <li>Stop the session (or stop sharing) to end capture.</li>
            </ol>
            <Button
              size="sm"
              block
              variant={session.media?.real?.kind === "stream" ? "secondary" : "primary"}
              icon={MonitorUp}
              onClick={() => void openInTranslator(streamMedia(), { type: "online", origin: "Shared browser tab" })}
            >
              {session.media?.real?.kind === "stream" ? "Ready · press Start translation" : "Use a shared tab"}
            </Button>
          </div>
        )}

        <label className="flex items-start gap-2.5 rounded-lg border border-stroke bg-well/60 p-3 text-[11.5px] text-ink-2">
          <input type="checkbox" className="mt-0.5" checked={session.useMicrophone} onChange={(e) => session.setUseMicrophone(e.target.checked)} />
          <span>
            <b className="text-ink">Use my microphone instead</b>
            <span className="block text-ink-3">Only when you choose it here. Asked again when the session starts.</span>
          </span>
        </label>

        <ul className="space-y-1.5 rounded-lg bg-well/60 p-3 text-[11.5px] text-ink-3">
          <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ink-2" /> Translation only runs on videos you open yourself.</li>
          <li className="flex gap-2"><Lock className="mt-0.5 size-3.5 shrink-0 text-ink-2" /> Protected (DRM) playback is never captured or bypassed. Such services play silently to capture, or not at all.</li>
          <li className="flex gap-2"><Mic className="mt-0.5 size-3.5 shrink-0 text-ink-2" /> Audio is captured only while a session runs, and is never stored.</li>
        </ul>
      </div>
    </div>
  );
}

/** Stage for media that plays somewhere else (a browser tab or a shared tab). */
function LiveSourceStage({ className }: { className?: string }) {
  const app = useApp();
  const session = useSession();
  const real = session.media?.real;
  const tab = real?.tabId ? app.tabs.find((t) => t.id === real.tabId) : undefined;
  return (
    <div className={cn("flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#17202c_0%,#07090c_70%)] p-6", className)}>
      <div className="max-w-md text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-accent/12 text-accent">
          {real?.kind === "stream" ? <MonitorUp className="size-6" /> : <Globe className="size-6" />}
        </span>
        <p className="mt-3 text-[15px] font-semibold text-ink">{session.media?.title}</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">
          {real?.kind === "stream"
            ? "The video plays in your other tab. Captured audio streams to the Family Cloud Server while the session runs."
            : tab
              ? `Playing in the built-in browser (${hostOf(tab.url)}). Control playback there; subtitles appear over the page.`
              : "This tab was closed."}
        </p>
        {session.capture.active && (
          <div className="mt-3 flex justify-center">
            <LevelMeter level={session.capture.level} wide />
          </div>
        )}
        {session.liveCaption && (
          <div className="mx-auto mt-4 max-w-xl rounded-xl bg-black/60 px-4 py-3" data-testid="live-caption">
            {session.config.showOriginal && session.config.mode !== "translated" && (
              <p className={cn("text-[15px] font-semibold text-white", session.liveCaption.partial && "opacity-80")}>{session.liveCaption.original}</p>
            )}
            {!!session.liveCaption.translation && session.config.showTranslated && session.config.mode !== "original" && session.liveCaption.translation !== session.liveCaption.original && (
              <p className="mt-1 text-[14px] font-semibold text-gold">{session.liveCaption.translation}</p>
            )}
          </div>
        )}
        {session.server.ws === "open" && (
          <p className="mono mt-2 text-[11px] text-ink-3" data-testid="server-received">
            Server received {session.server.receivedSeconds.toFixed(1)} s of audio ·{" "}
            {session.server.speechEngine === "ready"
              ? `${session.server.segments} phrase${session.server.segments === 1 ? "" : "s"} translated${session.server.latencyMs ? ` · ~${(session.server.latencyMs / 1000).toFixed(1)} s each` : ""}`
              : session.server.speechEngine === "error"
                ? "speech engine error"
                : "speech model not installed"}
          </p>
        )}
        {tab && (
          <Button
            size="sm"
            variant="secondary"
            icon={Globe}
            className="mt-4"
            onClick={() => {
              app.selectTab(tab.id);
              app.navigate("browser");
            }}
          >
            Show tab
          </Button>
        )}
      </div>
    </div>
  );
}

function LevelMeter({ level, wide }: { level: number; wide?: boolean }) {
  const pct = Math.min(100, Math.round(Math.sqrt(level) * 160));
  return (
    <span className={cn("flex h-1.5 overflow-hidden rounded-full bg-white/10", wide ? "w-48" : "w-20")} title="Audio level" data-testid="level-meter">
      <span className="h-full rounded-full bg-live transition-[width] duration-150" style={{ width: `${pct}%` }} />
    </span>
  );
}

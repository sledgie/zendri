import {
  ArrowRightLeft,
  AudioLines,
  Captions,
  Check,
  CircleDot,
  Columns2,
  Cpu,
  Eye,
  Languages,
  Mic,
  Pause,
  Play,
  Settings2,
  Square,
  Subtitles,
  type LucideIcon,
} from "lucide-react";
import type { LangCode, SessionConfig, SessionStatus, TranslationMode } from "../../types";
import { useApp } from "../../state/AppContext";
import { useSession } from "../../state/SessionContext";
import { MODE_OPTIONS } from "../player/VideoPlayer";
import { LanguageSelect } from "../ui/LanguageSelect";
import { Select } from "../ui/Popover";
import { Button, Switch, SectionTitle, Slider, Segmented, Tip, ToggleChip } from "../ui/primitives";
import { ExportMenu } from "./ExportMenu";
import { langName } from "../../data/languages";
import { cn } from "../../utils/cn";

const MODE_ICON: Record<TranslationMode, LucideIcon> = {
  original: Captions,
  translated: Languages,
  dual: Subtitles,
  side: Columns2,
  floating: Eye,
  transcript: CircleDot,
};

/** Mini diagram of each subtitle mode, drawn with CSS so the picker reads at a glance. */
function ModeGlyph({ mode, active }: { mode: TranslationMode; active: boolean }) {
  const bar = cn("rounded-sm", active ? "bg-accent" : "bg-ink-3/60");
  const soft = cn("rounded-sm", active ? "bg-accent/45" : "bg-ink-3/30");
  return (
    <span className="relative flex h-9 w-full flex-col items-center justify-center overflow-hidden rounded-md bg-well ring-1 ring-inset ring-stroke">
      {mode === "original" && <span className={cn(bar, "h-1 w-2/3")} />}
      {mode === "translated" && <span className={cn(soft, "h-1 w-2/3")} />}
      {mode === "dual" && (
        <span className="flex flex-col items-center gap-1">
          <span className={cn(bar, "h-1 w-12")} />
          <span className={cn(soft, "h-1 w-8")} />
        </span>
      )}
      {mode === "side" && (
        <span className="flex items-center gap-1.5">
          <span className={cn(bar, "h-3 w-5")} />
          <span className={cn(soft, "h-3 w-5")} />
        </span>
      )}
      {mode === "floating" && (
        <span className="relative h-full w-full">
          <span className={cn(soft, "absolute bottom-1.5 left-1/2 h-2.5 w-14 -translate-x-1/2 border border-stroke-strong")} />
        </span>
      )}
      {mode === "transcript" && (
        <span className="flex w-16 flex-col gap-[3px]">
          <span className={cn(bar, "h-[3px] w-full")} />
          <span className={cn(soft, "h-[3px] w-3/4")} />
          <span className={cn(soft, "h-[3px] w-1/2")} />
        </span>
      )}
    </span>
  );
}

interface TranslationControlsProps {
  variant?: "full" | "compact";
  /** Return false to cancel starting (e.g. a permission prompt was shown instead). */
  onBeforeStart?: () => boolean;
  className?: string;
  /** Hides the session section (start/pause/stop/export) when the caller shows its own. */
  hideSession?: boolean;
}

const STATUS_LABEL: Record<SessionStatus, string> = {
  idle: "Ready",
  starting: "Loading models",
  active: "Translating",
  paused: "Paused",
};

/**
 * Translation configuration and session controls. Used in Live Translator (full)
 * and in the browser's translation panel (compact when the panel is narrow).
 */
export function TranslationControls({ variant = "full", onBeforeStart, className, hideSession }: TranslationControlsProps) {
  const app = useApp();
  const session = useSession();
  const { media, status, config, stage, detectedLang, updateConfig, setTargetLang, startTranslation, pauseTranslation, resumeTranslation, stopTranslation } = session;
  const compact = variant === "compact";
  const cues = media ? app.drafts[media.id] ?? media.cues : [];
  const live = status !== "idle";

  const onStart = () => {
    if (!media) return app.toast("Choose a video first to start a translation.", "warning");
    if (onBeforeStart && !onBeforeStart()) return;
    startTranslation();
  };

  const swap = () => {
    const o = config.originalLang;
    const t = config.targetLang;
    if (o === t) return;
    updateConfig({ originalLang: t, autoDetect: false });
    setTargetLang(o);
  };

  const sessionControls = (() => {
    if (!media) return <Button variant="secondary" disabled icon={Play} block={compact}>Choose a video first</Button>;
    if (status === "idle")
      return (
        <Button variant="primary" icon={Play} block={compact} onClick={onStart} className={cn(!compact && "min-w-[168px]")}>
          Start translation
        </Button>
      );
    if (status === "starting")
      return (
        <Button variant="subtle" loading block={compact} disabled>
          Preparing models…
        </Button>
      );
    return (
      <div className={cn("flex items-center gap-2", compact && "w-full")}>
        {status === "active" ? (
          <Button variant="secondary" icon={Pause} onClick={pauseTranslation} className={cn(compact && "flex-1")}>
            Pause
          </Button>
        ) : (
          <Button variant="primary" icon={Play} onClick={resumeTranslation} className={cn(compact && "flex-1")}>
            Resume
          </Button>
        )}
        <Button variant="danger" icon={Square} onClick={stopTranslation} className={cn("border border-danger/30", compact && "flex-1")}>
          Stop
        </Button>
      </div>
    );
  })();

  return (
    <div className={cn("flex flex-col", compact ? "gap-3" : "gap-5", className)}>
      {/* ── Languages ── */}
      <section className="space-y-2">
        {!compact && <SectionTitle title="Languages" />}
        <div className={cn("grid items-center gap-2", compact ? "grid-cols-1" : "grid-cols-[1fr_auto_1fr]")}>
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-medium text-ink-3">Original speech</span>
            <LanguageSelect label="Original language" value={config.originalLang} exclude={[config.targetLang]} onChange={(code) => updateConfig({ originalLang: code, autoDetect: false })} size={compact ? "sm" : "md"} />
          </div>
          {compact ? (
            <div className="flex justify-center">
              <Tip label="Swap languages">
                <button type="button" onClick={swap} aria-label="Swap languages" className="flex size-7 rotate-90 items-center justify-center rounded-full border border-stroke text-ink-2 transition-colors hover:border-accent/50 hover:text-accent">
                  <ArrowRightLeft className="size-3.5" strokeWidth={2} />
                </button>
              </Tip>
            </div>
          ) : (
            <Tip label="Swap languages" className="mt-4">
              <button type="button" onClick={swap} aria-label="Swap languages" className="flex size-8 items-center justify-center rounded-full border border-stroke text-ink-2 transition-all hover:rotate-180 hover:border-accent/50 hover:text-accent">
                <ArrowRightLeft className="size-3.5" strokeWidth={2} />
              </button>
            </Tip>
          )}
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-medium text-ink-3">Translate into</span>
            <LanguageSelect label="Target language" value={config.targetLang} exclude={[config.originalLang]} onChange={(code: LangCode) => setTargetLang(code)} size={compact ? "sm" : "md"} />
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 pt-1">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-ink">Detect language automatically</p>
            <p className="mt-0.5 truncate text-[11.5px] text-ink-3">
              {config.autoDetect && live && detectedLang ? `Detected: ${langName(detectedLang)} · 96% confidence` : config.autoDetect ? "Uses the original language as a hint" : "Fixed to the selected original language"}
            </p>
          </div>
          <Switch checked={config.autoDetect} onChange={(v) => updateConfig({ autoDetect: v })} label="Detect language automatically" />
        </div>
      </section>

      {/* ── Mode ── */}
      <section className="space-y-2">
        {!compact && <SectionTitle title="Subtitle mode" description="How subtitles appear over the video and in the transcript." />}
        {compact ? (
          <Select<TranslationMode>
            label="Subtitle mode"
            width={260}
            size="sm"
            value={config.mode}
            onChange={(m) => updateConfig({ mode: m })}
            options={MODE_OPTIONS.map((m) => ({ value: m.value, label: m.label }))}
            className="w-full"
          />
        ) : (
          <div role="radiogroup" aria-label="Subtitle mode" className="grid grid-cols-2 gap-2">
            {MODE_OPTIONS.map((m) => {
              const active = config.mode === m.value;
              const Icon = MODE_ICON[m.value];
              return (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => updateConfig({ mode: m.value })}
                  className={cn(
                    "group/mode flex flex-col gap-2 rounded-lg border p-2 text-left transition-all duration-150",
                    active ? "border-accent/55 bg-accent/8" : "border-stroke bg-panel hover:border-stroke-strong hover:bg-raised",
                  )}
                >
                  <ModeGlyph mode={m.value} active={active} />
                  <span className="flex items-start gap-1.5">
                    <Icon className={cn("mt-px size-3.5 shrink-0", active ? "text-accent" : "text-ink-3")} strokeWidth={2} />
                    <span className="min-w-0">
                      <span className={cn("block truncate text-[12px] font-semibold", active ? "text-ink" : "text-ink-2")}>{m.label}</span>
                      <span className="block truncate text-[10.5px] text-ink-3">{m.hint}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Visibility ── */}
      <section className="space-y-2">
        {!compact && <SectionTitle title="Visibility" />}
        {compact ? (
          <div className="flex flex-wrap gap-1.5">
            <ToggleChip active={config.subtitlesOn} onClick={() => updateConfig({ subtitlesOn: !config.subtitlesOn })} icon={Captions}>
              On video
            </ToggleChip>
            <ToggleChip active={config.showOriginal} onClick={() => updateConfig({ showOriginal: !config.showOriginal })}>
              Original
            </ToggleChip>
            <ToggleChip active={config.showTranslated} onClick={() => updateConfig({ showTranslated: !config.showTranslated })}>
              Translated
            </ToggleChip>
          </div>
        ) : (
          <div className="divide-y divide-stroke/70 rounded-lg border border-stroke bg-panel px-3">
            <ToggleRow icon={Captions} title="Subtitles on video" value={config.subtitlesOn} onChange={(v) => updateConfig({ subtitlesOn: v })} />
            <ToggleRow icon={Languages} title="Original subtitles" hint="Spoken-language line" value={config.showOriginal} onChange={(v) => updateConfig({ showOriginal: v })} />
            <ToggleRow icon={Languages} title="Translated subtitles" hint={`Shows ${langName(config.targetLang)}`} value={config.showTranslated} onChange={(v) => updateConfig({ showTranslated: v })} />
          </div>
        )}
      </section>

      {/* ── Appearance (full only) ── */}
      {!compact && <AppearanceQuick />}

      {/* ── Session ── */}
      {!hideSession && (
        <section className="space-y-2.5">
          {compact ? (
            <div className="flex items-center justify-between text-[11.5px] text-ink-3">
              <span>Status</span>
              <span className="flex items-center gap-1.5 font-medium text-ink-2">
                {status === "active" && <span className="size-1.5 rounded-full bg-live anim-live" />}
                {STATUS_LABEL[status]}
              </span>
            </div>
          ) : (
            <SectionTitle
              title="Session"
              actions={
                <span className="flex items-center gap-1.5 text-[11.5px] text-ink-3">
                  {status === "active" && <span className="size-1.5 rounded-full bg-live anim-live" />}
                  {STATUS_LABEL[status]}
                </span>
              }
            />
          )}
          {sessionControls}
          {media && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-ink-3">
                {cues.length} segments · {config.targetLang.toUpperCase()}
              </span>
              <ExportMenu cues={cues} title={media.title} target={config.targetLang} content="dual" label="Export subtitles" />
            </div>
          )}
        </section>
      )}

      {/* ── Pipeline (full only) ── */}
      {!compact && <PipelineStatus status={status} stage={stage} config={config} />}
    </div>
  );
}

function ToggleRow({ icon: Icon, title, hint, value, onChange }: { icon: LucideIcon; title: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <Icon className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-medium text-ink">{title}</p>
        {hint && <p className="text-[11px] text-ink-3">{hint}</p>}
      </div>
      <Switch checked={value} onChange={onChange} label={title} />
    </div>
  );
}

function AppearanceQuick() {
  const { prefs, updatePrefs, navigate } = useApp();
  const s = prefs.subtitles;
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between">
        <SectionTitle title="Appearance" />
        <button type="button" onClick={() => navigate("settings")} className="flex items-center gap-1 text-[11.5px] font-medium text-accent hover:underline">
          <Settings2 className="size-3" strokeWidth={2.2} /> All settings
        </button>
      </div>
      <div className="space-y-3 rounded-lg border border-stroke bg-panel p-3">
        <div className="space-y-1.5">
          <div className="flex justify-between text-[12px]">
            <span className="text-ink-2">Text size</span>
            <span className="mono text-ink">{s.fontSize}px</span>
          </div>
          <Slider label="Subtitle text size" min={16} max={44} value={s.fontSize} onChange={(v) => updatePrefs("subtitles", { fontSize: v })} />
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between text-[12px]">
            <span className="text-ink-2">Background</span>
            <span className="mono text-ink">{s.bgOpacity}%</span>
          </div>
          <Slider label="Subtitle background opacity" min={0} max={100} step={5} value={s.bgOpacity} onChange={(v) => updatePrefs("subtitles", { bgOpacity: v })} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] text-ink-2">Position</span>
          <Segmented
            size="sm"
            ariaLabel="Subtitle position"
            value={s.position}
            onChange={(v) => updatePrefs("subtitles", { position: v })}
            options={[
              { value: "top", label: "Top" },
              { value: "middle", label: "Middle" },
              { value: "bottom", label: "Bottom" },
            ]}
          />
        </div>
      </div>
    </section>
  );
}

function PipelineStatus({ status, stage, config }: { status: SessionStatus; stage: number; config: SessionConfig }) {
  const { prefs } = useApp();
  const session = useSession();
  if (session.media?.real) return <RealPipelineStatus />;
  const ready = status === "active" || status === "paused" ? 3 : status === "starting" ? stage : 0;
  const steps = [
    { label: "Voice activity", detail: "Silero VAD · speech segments", icon: AudioLines, latency: "12 ms" },
    { label: "Speech recognition", detail: `faster-whisper · ${config.originalLang.toUpperCase()}`, icon: Mic, latency: "0.9 s" },
    { label: "Translation", detail: `Argos · ${config.originalLang.toUpperCase()} → ${config.targetLang.toUpperCase()}`, icon: Languages, latency: "0.3 s" },
  ];
  return (
    <section className="space-y-2">
      <SectionTitle title="Pipeline" description={`Quality: ${prefs.translation.qualityProfile} · simulated on the server`} />
      <ol className="space-y-1.5 rounded-lg border border-stroke bg-panel p-2">
        {steps.map((s, i) => {
          const done = i < ready;
          const loading = status === "starting" && i === ready;
          return (
            <li key={s.label} className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5">
              <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", done ? "bg-ok/14 text-ok" : loading ? "bg-gold/14 text-gold" : "bg-raised text-ink-3")}>
                {done ? (
                  <Check className="size-3.5" strokeWidth={2.6} />
                ) : loading ? (
                  <span className="size-3 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
                ) : (
                  <s.icon className="size-3.5" strokeWidth={2} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium text-ink">{s.label}</span>
                <span className="block truncate text-[10.5px] text-ink-3">{s.detail}</span>
              </span>
              <span className={cn("mono text-[10.5px]", done ? "text-ink-2" : "text-ink-3")}>{done ? s.latency : loading ? "loading" : "idle"}</span>
            </li>
          );
        })}
      </ol>
      <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
        <Cpu className="size-3" strokeWidth={2} /> Average subtitle delay ≈ 1.3 s · processed on the server GPU
      </p>
    </section>
  );
}

/** Real sessions: what is actually running, with nothing simulated. */
function RealPipelineStatus() {
  const { status, capture, server, lastError } = useSession();
  const rows: { label: string; detail: string; state: "done" | "busy" | "off" | "na" }[] = [
    {
      label: "Server session",
      detail: server.sessionId ? `Session ${server.sessionId.slice(0, 8)} · ${server.status ?? "…"}` : "Created when you start",
      state: server.sessionId && server.status !== "ended" && server.status !== "failed" ? "done" : status === "starting" ? "busy" : "off",
    },
    {
      label: "Live connection",
      detail: server.ws === "open" ? "WebSocket connected" : server.ws === "reconnecting" ? "Reconnecting…" : server.ws === "error" ? "Lost" : "Not connected",
      state: server.ws === "open" ? "done" : server.ws === "connecting" || server.ws === "reconnecting" ? "busy" : "off",
    },
    {
      label: "Audio capture",
      detail: capture.active ? `${capture.label ?? "Source"} · 16 kHz mono · ${capture.framesSent} frames sent` : capture.error ?? "Off",
      state: capture.active ? "done" : status === "starting" ? "busy" : "off",
    },
    {
      label: "Speech recognition + translation",
      detail:
        server.speechEngine === "ready"
          ? `Whisper + NLLB on ${server.engineDevice === "cuda" ? "the GPU" : "the CPU"} · ${server.segments} phrase${server.segments === 1 ? "" : "s"}${server.latencyMs ? ` · ~${(server.latencyMs / 1000).toFixed(1)} s per phrase` : ""}`
          : server.speechEngine === "error"
            ? server.message ?? "Couldn't start"
            : server.speechEngine === "not_installed"
              ? "Model not installed · Language Library"
              : "Starts with the session",
      state: server.speechEngine === "ready" ? "done" : server.speechEngine === "unknown" && status === "starting" ? "busy" : "off",
    },
  ];
  return (
    <section className="space-y-2" data-testid="real-pipeline">
      <SectionTitle title="Pipeline" description={server.ws === "open" ? `Server has received ${server.receivedSeconds.toFixed(1)} s of audio` : "Real session"} />
      <ol className="space-y-1.5 rounded-lg border border-stroke bg-panel p-2">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-md",
                r.state === "done" ? "bg-ok/14 text-ok" : r.state === "busy" ? "bg-gold/14 text-gold" : "bg-raised text-ink-3",
              )}
            >
              {r.state === "done" ? <Check className="size-3.5" strokeWidth={2.6} /> : r.state === "busy" ? <span className="size-3 animate-spin rounded-full border-2 border-gold/30 border-t-gold" /> : <Cpu className="size-3.5" strokeWidth={2} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-ink">{r.label}</span>
              <span className="block truncate text-[10.5px] text-ink-3" title={r.detail}>{r.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      {lastError && <p className="rounded-md bg-warn/10 px-2.5 py-1.5 text-[11px] text-warn">{lastError}</p>}
      {server.message && <p className="rounded-md bg-warn/10 px-2.5 py-1.5 text-[11px] text-warn">{server.message}</p>}
    </section>
  );
}

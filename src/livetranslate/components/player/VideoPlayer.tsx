import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  Captions,
  CaptionsOff,
  Gauge,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume1,
  Volume2,
  VolumeX,
  Check,
  Languages,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { desktop } from "../../platform/desktop";
import type { MediaItem, MediaSource, TranslationMode } from "../../types";
import { useSession, usePlayback, useMediaLoader } from "../../state/SessionContext";
import { useApp } from "../../state/AppContext";
import { fmtClock } from "../../lib/format";
import { cn } from "../../utils/cn";
import { useAnchoredOpen, Popover } from "../ui/Popover";
import { IconButton, Slider, Tip } from "../ui/primitives";
import { SubtitleOverlay } from "./SubtitleOverlay";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const MODE_OPTIONS: { value: TranslationMode; label: string; hint: string }[] = [
  { value: "original", label: "Original only", hint: "Source-language text" },
  { value: "translated", label: "Translated only", hint: "Target-language text" },
  { value: "dual", label: "Dual language", hint: "Both lines, stacked" },
  { value: "side", label: "Side by side", hint: "Two columns" },
  { value: "floating", label: "Floating overlay", hint: "Draggable card" },
  { value: "transcript", label: "Transcript panel", hint: "Subtitles on the panel" },
];

export interface VideoPlayerProps {
  media: MediaItem;
  source: MediaSource;
  className?: string;
  /** Compact chrome for the embedded browser viewport. */
  embedded?: boolean;
  maximized?: boolean;
  onToggleMaximize?: () => void;
  topLeft?: ReactNode;
  topRight?: ReactNode;
  /** Shows the "Open in translator" shortcut in the top bar. */
  onOpenTranslator?: () => void;
}

/**
 * Video player used by both Live Translator and the built-in browser.
 * Playback position comes from the shared simulated clock, so subtitles stay in sync
 * regardless of where the player is mounted.
 */
export function VideoPlayer({
  media,
  source,
  className,
  embedded,
  maximized,
  onToggleMaximize,
  topLeft,
  topRight,
  onOpenTranslator,
}: VideoPlayerProps) {
  const { media: current, status, config, updateConfig, registerMediaElement } = useSession();
  const pb = usePlayback();
  const loadEnsured = useMediaLoader();
  const { navigate, prefs } = useApp();

  const isLoaded = current?.id === media.id;
  const time = isLoaded ? pb.time : 0;
  const playing = isLoaded && pb.playing;
  const ended = isLoaded && pb.ended;
  // Real files play in a real <video> that drives the session clock.
  const real = media.real && (media.real.kind === "file" || media.real.kind === "server") ? media.real : null;
  const duration = isLoaded && current ? current.durationSec : media.durationSec;

  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [clipOk, setClipOk] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Server videos: try with CORS (so audio can be captured); fall back to plain playback.
  const [cors, setCors] = useState(true);
  const [track, setTrack] = useState<number>(-1);

  useEffect(() => {
    setMediaError(null);
    setCors(true);
    setTrack(-1);
  }, [real?.src]);

  useEffect(() => {
    if (!real || !isLoaded) return;
    const el = videoRef.current;
    registerMediaElement(el);
    return () => registerMediaElement(null);
  }, [real, isLoaded, attempt, cors, registerMediaElement]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !real) return;
    Array.from(el.textTracks).forEach((t, i) => (t.mode = i === track ? "showing" : "disabled"));
  }, [track, real, attempt]);

  const onRealError = async () => {
    const el = videoRef.current;
    const code = el?.error?.code;
    if (real?.kind === "server" && cors) {
      setCors(false); // retry without CORS: playback works, audio capture will explain why it can't
      return;
    }
    if (real?.token && desktop) {
      const st = await desktop.media.stat(real.token).catch(() => null);
      if (st && !st.exists) {
        setMediaError("The file can't be found. It may have been moved, renamed or deleted.");
        return;
      }
    }
    setMediaError(
      code === 4
        ? `This video's format or codec can't be played here${real?.mime ? ` (${real.mime})` : ""}. MP4 (H.264 + AAC), WebM and most MKV files work; AVI, WMV and FLV usually don't.`
        : code === 3
          ? "The video couldn't be decoded. The file may be damaged or use an unsupported codec."
          : code === 2
            ? "The video stopped loading because of a network error."
            : "The video couldn't be played.",
    );
  };
  const [buffering, setBuffering] = useState(false);
  const [uiVisible, setUiVisible] = useState(true);
  const hideTimer = useRef<number | undefined>(undefined);
  const speedMenu = useAnchoredOpen();
  const subMenu = useAnchoredOpen();
  const menuOpen = speedMenu.open || subMenu.open;

  // Controls auto-hide while playing and reappear on pointer movement.
  const wake = useCallback(() => {
    setUiVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setUiVisible(false), 2600);
  }, []);
  useEffect(() => {
    if (!playing || menuOpen) {
      setUiVisible(true);
      window.clearTimeout(hideTimer.current);
      return;
    }
    wake();
    return () => window.clearTimeout(hideTimer.current);
  }, [playing, menuOpen, wake]);

  /* Keep the <video> element in step with the simulated clock. */
  useEffect(() => {
    if (real) return; // the session controls real media directly
    const v = videoRef.current;
    if (!v || !clipOk) return;
    if (playing) v.play().catch(() => setClipOk(false));
    else v.pause();
  }, [playing, clipOk]);

  useEffect(() => {
    if (real) return; // the session controls real media directly
    const v = videoRef.current;
    if (v) v.playbackRate = pb.rate;
  }, [pb.rate]);

  useEffect(() => {
    if (real) return; // the session controls real media directly
    const v = videoRef.current;
    if (!v) return;
    v.volume = pb.volume;
    v.muted = pb.muted;
  }, [pb.volume, pb.muted]);

  useEffect(() => {
    if (real) return; // the session controls real media directly
    const v = videoRef.current;
    if (!v || !clipOk || !isLoaded) return;
    const d = v.duration;
    if (!d || Number.isNaN(d) || d === Infinity) return;
    const target = time % d;
    const diff = Math.abs(v.currentTime - target);
    if (diff > 0.9 && diff < d - 0.9) v.currentTime = target;
  }, [time, isLoaded, clipOk]);

  /* Actions — load the media into the session first when needed. */
  const ensure = useCallback(async () => {
    if (isLoaded) return true;
    return loadEnsured(media, source);
  }, [isLoaded, loadEnsured, media, source]);

  const togglePlay = async () => {
    if (!isLoaded) {
      const ok = await ensure();
      if (!ok) return;
      pb.play();
      return;
    }
    if (ended) {
      pb.seek(0);
      pb.play();
      return;
    }
    pb.togglePlay();
  };

  const seekTo = async (t: number) => {
    if (!isLoaded) {
      const ok = await ensure();
      if (!ok) return;
    }
    pb.seek(t);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const k = e.key.toLowerCase();
    if (k === " " || k === "k") {
      e.preventDefault();
      void togglePlay();
    } else if (k === "arrowleft" || k === "j") {
      e.preventDefault();
      void seekTo(time - 10);
    } else if (k === "arrowright" || k === "l") {
      e.preventDefault();
      void seekTo(time + 10);
    } else if (k === "m") {
      pb.setMuted(!pb.muted);
    } else if (k === "c") {
      updateConfig({ subtitlesOn: !config.subtitlesOn });
    } else if (k === "f" && onToggleMaximize) {
      onToggleMaximize();
    }
    wake();
  };

  const VolumeIcon = pb.muted || pb.volume === 0 ? VolumeX : pb.volume < 0.5 ? Volume1 : Volume2;
  const subsOn = config.subtitlesOn;

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      role="application"
      aria-label={`Video player: ${media.title}`}
      onKeyDown={onKey}
      onPointerMove={wake}
      onPointerLeave={() => playing && !menuOpen && setUiVisible(false)}
      className={cn("group/player relative overflow-hidden bg-black text-white outline-none select-none", className)}
    >
      {/* ── Picture ── */}
      {real ? (
        <>
          <video
            key={`${real.src}-${attempt}-${cors ? "c" : "n"}`}
            ref={videoRef}
            src={real.src}
            crossOrigin={real.kind === "server" && cors ? "anonymous" : real.kind === "file" ? "anonymous" : undefined}
            data-lt-cors-blocked={real.kind === "server" && !cors ? "1" : undefined}
            playsInline
            preload="metadata"
            onError={() => void onRealError()}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onCanPlay={() => setBuffering(false)}
            className="absolute inset-0 size-full object-contain"
            data-testid="real-video"
          >
            {(real.subtitles ?? []).map((t) => (
              <track key={t.url} kind="subtitles" src={t.url} label={t.label} srcLang={t.lang ?? undefined} />
            ))}
          </video>
          {mediaError && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-6" data-testid="media-error">
              <div className="max-w-sm text-center">
                <AlertTriangle className="mx-auto size-7 text-warn" />
                <p className="mt-2 text-[13.5px] font-semibold">Can't play {media.fileName || media.title}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-white/70">{mediaError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setMediaError(null);
                    setAttempt((a) => a + 1);
                  }}
                  className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/12 px-3 text-[12px] font-semibold hover:bg-white/20"
                >
                  <RefreshCw className="size-3.5" /> Try again
                </button>
              </div>
            </div>
          )}
        </>
      ) : media.clip && clipOk ? (
        <video
          ref={videoRef}
          src={media.clip}
          poster={media.thumbnail}
          loop
          muted={pb.muted}
          playsInline
          preload="metadata"
          onError={() => setClipOk(false)}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          className="absolute inset-0 size-full object-contain"
        />
      ) : (
        <img src={media.thumbnail} alt="" draggable={false} className={cn("absolute inset-0 size-full object-contain", playing && "anim-ken")} />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/5 to-black/35" />

      {/* Click surface: single click toggles play, double click maximises (stage only). */}
      <div
        className="absolute inset-0 z-[5] cursor-pointer"
        onClick={() => void togglePlay()}
        onDoubleClick={() => onToggleMaximize?.()}
        aria-hidden="true"
      />

      {/* ── Top bar ── */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 transition-opacity duration-300",
          uiVisible || !playing ? "opacity-100" : "opacity-0",
        )}
      >
        <div className="pointer-events-auto min-w-0">{topLeft}</div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          {topRight}
          {onOpenTranslator && (
            <Tip label="Open in Live Translator">
              <button
                type="button"
                onClick={onOpenTranslator}
                className="flex h-7 items-center gap-1.5 rounded-md bg-black/45 px-2 text-[11.5px] font-medium text-white/90 backdrop-blur transition-colors hover:bg-black/65"
              >
                <ExternalLink className="size-3.5" strokeWidth={2} />
                {!embedded && "Translator"}
              </button>
            </Tip>
          )}
          {onToggleMaximize && (
            <IconButton
              icon={maximized ? Minimize : Maximize}
              label={maximized ? "Exit maximized video (F)" : "Maximize video in this viewport (F)"}
              variant="secondary"
              size="sm"
              className="border-white/10 bg-black/45 text-white/90 backdrop-blur hover:bg-black/65 hover:text-white"
              onClick={onToggleMaximize}
            />
          )}
        </div>
      </div>

      {/* ── Centre state ── */}
      {(!playing || buffering || ended) && (
        <div className="pointer-events-none absolute inset-0 z-[15] flex items-center justify-center">
          {buffering && playing ? (
            <span className="flex size-14 items-center justify-center rounded-full bg-black/40 backdrop-blur">
              <span className="size-7 animate-spin rounded-full border-2 border-white/25 border-t-white" />
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label={ended ? "Replay" : isLoaded ? "Play" : "Load and play"}
              className="pointer-events-auto group/play flex h-16 items-center gap-2 rounded-full bg-white/14 pl-4 pr-5 text-white shadow-2xl shadow-black/40 backdrop-blur-md transition-all duration-200 hover:scale-105 hover:bg-white/22 active:scale-95"
            >
              {ended ? <RotateCcw className="size-6" strokeWidth={2} /> : <Play className="size-6 translate-x-px fill-white" strokeWidth={1.5} />}
              {!isLoaded && !embedded && <span className="pr-1 text-[12.5px] font-semibold">Load &amp; play</span>}
              {ended && <span className="pr-1 text-[12.5px] font-semibold">Replay</span>}
            </button>
          )}
        </div>
      )}

      {/* ── Subtitles ── */}
      <SubtitleOverlay />

      {/* ── Controls ── */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 px-3 pb-2.5 pt-12 transition-opacity duration-300",
          uiVisible || !playing ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <Timeline
          time={time}
          duration={duration}
          cues={media.cues}
          onSeek={(t) => void seekTo(t)}
          onScrub={(t) => pb.seek(t)}
          disabled={false}
        />

        <div className="mt-1.5 flex items-center gap-0.5">
          <IconButton
            icon={playing ? Pause : Play}
            label={playing ? "Pause (Space)" : "Play (Space)"}
            size="md"
            className="text-white hover:bg-white/14 hover:text-white"
            onClick={() => void togglePlay()}
          />
          <IconButton icon={SkipBack} label="Back 10 seconds (←)" size="sm" className="text-white/85 hover:bg-white/14 hover:text-white" onClick={() => void seekTo(time - 10)} />
          <IconButton icon={SkipForward} label="Forward 10 seconds (→)" size="sm" className="text-white/85 hover:bg-white/14 hover:text-white" onClick={() => void seekTo(time + 10)} />

          <div className="group/vol ml-1 flex items-center">
            <IconButton
              icon={VolumeIcon}
              label={pb.muted ? "Unmute (M)" : "Mute (M)"}
              size="sm"
              className="text-white/85 hover:bg-white/14 hover:text-white"
              onClick={() => pb.setMuted(!pb.muted)}
            />
            <div className="flex w-0 items-center overflow-hidden transition-[width] duration-200 group-hover/vol:w-[84px]">
              <Slider
                label="Volume"
                min={0}
                max={1}
                step={0.02}
                value={pb.muted ? 0 : pb.volume}
                onChange={(v) => {
                  pb.setVolume(v);
                  if (v > 0 && pb.muted) pb.setMuted(false);
                }}
                className="w-[80px] [&::-webkit-slider-runnable-track]:bg-white/25"
              />
            </div>
          </div>

          <span className="mono ml-2 whitespace-nowrap text-[12px] text-white/90">
            {fmtClock(time)} <span className="text-white/50">/ {fmtClock(duration)}</span>
          </span>

          {!embedded && isLoaded && status !== "idle" && (
            <span className="ml-3 hidden items-center gap-1.5 rounded-full bg-black/35 px-2 py-0.5 text-[11px] text-white/75 md:inline-flex">
              <Languages className="size-3" strokeWidth={2} /> {config.originalLang.toUpperCase()} → {config.targetLang.toUpperCase()}
            </span>
          )}

          <div className="flex-1" />

          <IconButton
            icon={subsOn ? Captions : CaptionsOff}
            label={subsOn ? "Hide subtitles (C)" : "Show subtitles (C)"}
            size="sm"
            active={subsOn}
            className={cn(!subsOn && "text-white/70 hover:bg-white/14 hover:text-white")}
            onClick={() => updateConfig({ subtitlesOn: !subsOn })}
          />
          <IconButton
            ref={subMenu.ref}
            icon={Settings2}
            label="Subtitle display"
            size="sm"
            active={subMenu.open}
            className={cn(!subMenu.open && "text-white/85 hover:bg-white/14 hover:text-white")}
            onClick={subMenu.toggle}
          />
          <button
            ref={speedMenu.ref}
            type="button"
            aria-label="Playback speed"
            onClick={speedMenu.toggle}
            className="mono ml-0.5 flex h-7 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-[12px] text-white/90 transition-colors hover:bg-white/14"
          >
            <Gauge className="size-3.5 text-white/70" strokeWidth={2} />
            {pb.rate}×
          </button>
        </div>
      </div>

      {/* Popovers render in a portal; clicks inside them stop at the player surface. */}
      <Popover anchor={speedMenu.ref} open={speedMenu.open} onClose={speedMenu.close} align="end" width={148} role="listbox" label="Playback speed">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            role="option"
            aria-selected={pb.rate === s}
            onClick={() => {
              pb.setRate(s);
              speedMenu.close();
            }}
            className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors", pb.rate === s ? "bg-accent/12 text-accent" : "text-ink hover:bg-hover")}
          >
            <span className="mono">{s === 1 ? "Normal (1×)" : `${s}×`}</span>
            {pb.rate === s && <Check className="size-3.5" strokeWidth={2.4} />}
          </button>
        ))}
      </Popover>

      <Popover anchor={subMenu.ref} open={subMenu.open} onClose={subMenu.close} align="end" width={252} role="dialog" label="Subtitle display">
        {real && (
          <div className="border-b border-stroke pb-1.5">
            <p className="px-2.5 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">Subtitle track</p>
            {[{ label: "Off", i: -1 }, ...(real.subtitles ?? []).map((t, i) => ({ label: t.label, i }))].map((o) => (
              <button
                key={o.i}
                type="button"
                role="menuitemradio"
                aria-checked={track === o.i}
                onClick={() => setTrack(o.i)}
                className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px]", track === o.i ? "bg-accent/12 text-accent" : "text-ink hover:bg-hover")}
              >
                <span className="truncate">{o.label}</span>
                {track === o.i && <Check className="size-3.5" />}
              </button>
            ))}
            {!(real.subtitles ?? []).length && <p className="px-2.5 py-1 text-[11px] text-ink-3">No subtitle files found next to this video.</p>}
          </div>
        )}
        <div className="px-2.5 pb-1 pt-1.5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">Display mode</p>
        </div>
        {MODE_OPTIONS.map((m) => (
          <button
            key={m.value}
            type="button"
            role="menuitemradio"
            aria-checked={config.mode === m.value}
            onClick={() => updateConfig({ mode: m.value })}
            className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left", config.mode === m.value ? "bg-accent/12" : "hover:bg-hover")}
          >
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[12.5px] font-medium", config.mode === m.value ? "text-accent" : "text-ink")}>{m.label}</span>
              <span className="block text-[11px] text-ink-3">{m.hint}</span>
            </span>
            {config.mode === m.value && <Check className="size-3.5 text-accent" strokeWidth={2.4} />}
          </button>
        ))}
        <div className="my-1.5 h-px bg-stroke" />
        <div className="flex items-center justify-between px-2.5 py-1.5">
          <span className="text-[12.5px] text-ink">Original subtitles</span>
          <Toggle checked={config.showOriginal} onChange={(v) => updateConfig({ showOriginal: v })} />
        </div>
        <div className="flex items-center justify-between px-2.5 py-1.5">
          <span className="text-[12.5px] text-ink">Translated subtitles</span>
          <Toggle checked={config.showTranslated} onChange={(v) => updateConfig({ showTranslated: v })} />
        </div>
        <div className="my-1.5 h-px bg-stroke" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            subMenu.close();
            navigate("settings");
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover hover:text-ink"
        >
          <Subtitles className="size-3.5" strokeWidth={2} />
          Appearance · font {prefs.subtitles.fontSize}px
        </button>
      </Popover>
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-[18px] w-8 items-center rounded-full border transition-colors", checked ? "border-accent bg-accent" : "border-stroke-strong bg-well")}
    >
      <span className={cn("absolute left-[2px] top-[2px] size-3 rounded-full bg-white shadow transition-transform", checked && "translate-x-[14px]")} />
    </button>
  );
}

/** Seek bar with cue presence segments, hover time preview and drag-to-scrub. */
function Timeline({
  time,
  duration,
  cues,
  onSeek,
  onScrub,
}: {
  time: number;
  duration: number;
  cues: MediaItem["cues"];
  onSeek: (t: number) => void;
  onScrub: (t: number) => void;
  disabled?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const pct = duration ? Math.min(100, (time / duration) * 100) : 0;

  const ratioFromEvent = (e: PointerEvent<HTMLDivElement>) => {
    const r = trackRef.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  const cueSegments = useMemo(
    () =>
      duration
        ? cues.map((c) => ({ id: c.id, left: (c.start / duration) * 100, width: Math.max(0.4, ((c.end - c.start) / duration) * 100) }))
        : [],
    [cues, duration],
  );

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Playback position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      className={cn("group/tl relative flex h-4 cursor-pointer touch-none items-center", dragging && "cursor-grabbing")}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        onScrub(ratioFromEvent(e) * duration);
      }}
      onPointerMove={(e) => {
        const ratio = ratioFromEvent(e);
        setHover(ratio * duration);
        if (dragging) onScrub(ratio * duration);
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        setDragging(false);
        onSeek(ratioFromEvent(e) * duration);
      }}
      onPointerLeave={() => setHover(null)}
    >
      <div className={cn("relative w-full rounded-full bg-white/22 transition-[height] duration-150", dragging || hover !== null ? "h-[5px]" : "h-[3px] group-hover/tl:h-[5px]")}>
        {cueSegments.map((s) => (
          <span key={s.id} className="absolute inset-y-0 rounded-full bg-white/30" style={{ left: `${s.left}%`, width: `${s.width}%` }} />
        ))}
        <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${pct}%` }} />
        <div
          className={cn(
            "absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow shadow-black/50 transition-opacity",
            dragging || hover !== null ? "opacity-100" : "opacity-0 group-hover/tl:opacity-100",
          )}
          style={{ left: `${pct}%` }}
        />
      </div>
      {hover !== null && (
        <span
          className="mono pointer-events-none absolute -top-6 -translate-x-1/2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] text-white"
          style={{ left: `${(hover / Math.max(duration, 1)) * 100}%` }}
        >
          {fmtClock(hover)}
        </span>
      )}
    </div>
  );
}

export { Languages };

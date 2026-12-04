import { useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import type { Cue, SubtitleStyle } from "../../types";
import { useApp } from "../../state/AppContext";
import { useSession, usePlayback } from "../../state/SessionContext";
import { getSubtitleState, revealText, translationFor, type SubtitleState } from "../../lib/subtitles";
import { langCode } from "../../data/languages";
import { cn } from "../../utils/cn";
import { Badge } from "../ui/primitives";

const FONT: Record<SubtitleStyle["font"], string> = {
  system: "var(--font-sans)",
  serif: "'Noto Serif JP', 'Yu Mincho', Georgia, serif",
  rounded: "'Nunito', 'Segoe UI', var(--font-sans)",
  mono: "var(--font-mono)",
};

const OUTLINE: Record<SubtitleStyle["outline"], string> = {
  none: "none",
  shadow: "0 2px 4px rgb(0 0 0 / 0.9), 0 0 14px rgb(0 0 0 / 0.55)",
  outline: "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 6px rgb(0 0 0 / 0.7)",
};

const STAGE_LABEL = ["voice activity model", "speech recognition model", "translation model"];

/**
 * Subtitle layer rendered over the video. Sample clips derive everything from their prepared cues
 * and the clock; real sessions show what the server sends (live words, then the translated phrase).
 * Floating mode is draggable inside the video frame.
 */
export function SubtitleOverlay() {
  const { media, status, config, stage, liveCaption, server, detectedLang } = useSession();
  const { time, playing } = usePlayback();
  const { prefs } = useApp();
  const st = prefs.subtitles;
  const rootRef = useRef<HTMLDivElement>(null);
  const [floatPos, setFloatPos] = useState({ x: 50, y: 82 });
  const dragRef = useRef<{ id: number } | null>(null);

  const sub = useMemo((): SubtitleState | null => {
    if (!media || (status !== "active" && status !== "paused")) return null;
    if (!media.real) return getSubtitleState(media.cues, time);
    if (!liveCaption) return null;
    const cue: Cue = {
      id: String(liveCaption.at),
      start: 0,
      end: 0,
      original: liveCaption.original,
      translations: { en: liveCaption.translation, [config.targetLang]: liveCaption.translation },
    };
    // Live words show with their quick translation; they firm up when the phrase is finished.
    return { index: liveCaption.at, cue, phase: liveCaption.partial && !liveCaption.translation ? "partial" : "final", reveal: 1, fading: liveCaption.partial };
  }, [media, status, time, liveCaption, config.targetLang]);

  if (!media || status === "idle") return null;

  const mode = config.mode;
  const showOrig = config.subtitlesOn && config.showOriginal && mode !== "translated" && mode !== "transcript";
  const showTr = config.subtitlesOn && config.showTranslated && mode !== "original" && mode !== "transcript";
  const both = showOrig && showTr;

  // Status chip describes what the pipeline is doing right now.
  const spoken = config.autoDetect ? detectedLang ?? config.originalLang : config.originalLang;
  const chip = media.real
    ? status === "starting"
      ? { tone: "gold" as const, text: "Connecting to the server…", spin: true }
      : status === "paused"
        ? { tone: "warn" as const, text: "Capture paused" }
        : server.speechEngine === "not_installed"
          ? { tone: "warn" as const, text: "Capturing audio · install the speech model in the Language Library for subtitles" }
          : server.speechEngine === "error"
            ? { tone: "warn" as const, text: server.message ?? "The speech engine couldn't start" }
            : liveCaption?.partial
              ? { tone: "accent" as const, text: "Transcribing…", spin: true }
              : { tone: "ok" as const, text: `Live · ${config.autoDetect && !detectedLang ? "Auto" : langCode(spoken)} → ${langCode(config.targetLang)}` }
    : status === "starting"
      ? { tone: "gold" as const, text: `Loading ${STAGE_LABEL[Math.min(stage, 2)]}…`, spin: true }
      : status === "paused"
        ? { tone: "warn" as const, text: "Translation paused" }
        : !playing
          ? { tone: "neutral" as const, text: "Standby · video paused" }
          : sub?.phase === "partial"
            ? { tone: "accent" as const, text: "Transcribing…", spin: true }
            : sub?.phase === "processing"
              ? { tone: "accent" as const, text: "Translating…", spin: true }
              : { tone: "ok" as const, text: `Live · ${langCode(config.originalLang)} → ${langCode(config.targetLang)}` };

  const translated = sub ? translationFor(sub.cue, config.targetLang) : null;
  const origText = sub ? (sub.phase === "partial" ? revealText(sub.cue.original, sub.reveal) : sub.cue.original) : "";

  const origSize = st.fontSize;
  const trSize = both ? st.fontSize * 0.78 : st.fontSize;

  const origLine: ReactNode = showOrig && sub && (
    <span key={`o-${sub.index}`} className="sub-line" style={{ color: st.textColor }}>
      {origText}
      {sub.phase === "partial" && <span className="anim-caret ml-0.5" />}
    </span>
  );

  const trLine: ReactNode =
    showTr &&
    sub &&
    translated &&
    (sub.phase === "final" ? (
      <span key={`t-${sub.index}`} className={cn("sub-line", sub.fading && "opacity-70")} style={{ color: st.translatedColor }}>
        {translated.text}
      </span>
    ) : (
      <span className="inline-flex items-center gap-2 font-medium" style={{ color: st.translatedColor, opacity: 0.7 }}>
        <span className="dot-loader">
          <span />
          <span />
          <span />
        </span>
        <span className="text-[0.72em] uppercase tracking-widest">translating</span>
      </span>
    ));

  const bg = st.bgOpacity > 0 ? `rgb(0 0 0 / ${st.bgOpacity / 100})` : "transparent";
  const textStyle: CSSProperties = {
    fontFamily: FONT[st.font],
    textShadow: OUTLINE[st.outline],
    fontWeight: 600,
    lineHeight: 1.32,
  };

  const block = (
    <div
      className={cn(
        "max-w-[88%] text-center",
        mode === "side" && "grid grid-cols-2 items-start gap-x-5 text-left",
      )}
      style={{ ...textStyle, WebkitLineClamp: st.maxLines, display: "-webkit-box", WebkitBoxOrient: "vertical", overflow: "hidden" } as CSSProperties}
    >
      {mode === "side" && both ? (
        <>
          <div className="min-w-0 border-r border-white/15 pr-5">
            <LangTag code={config.originalLang} />
            <div style={{ fontSize: origSize, color: st.textColor }}>{origLine}</div>
          </div>
          <div className="min-w-0">
            <LangTag code={config.targetLang} tone="tr" />
            <div style={{ fontSize: trSize }}>{trLine}</div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          {showOrig && <div style={{ fontSize: origSize }}>{origLine}</div>}
          {showTr && <div style={{ fontSize: trSize }}>{trLine}</div>}
        </div>
      )}
    </div>
  );

  const card = (
    <div
      className={cn(
        "anim-fade-in transition-opacity duration-300",
        sub?.fading && "opacity-80",
        mode === "floating" && "pointer-events-auto cursor-grab rounded-xl border border-white/10 px-4 py-2.5 shadow-2xl shadow-black/50 backdrop-blur-md active:cursor-grabbing",
      )}
      style={{ background: mode === "floating" ? "rgb(0 0 0 / 0.55)" : bg, borderRadius: st.bgOpacity > 0 ? 10 : 0, padding: st.bgOpacity > 0 && mode !== "floating" ? "6px 14px" : undefined }}
      onPointerDown={mode === "floating" ? (e) => onDown(e) : undefined}
      onPointerMove={mode === "floating" ? (e) => onMove(e) : undefined}
      onPointerUp={mode === "floating" ? (e) => onUp(e) : undefined}
      onPointerCancel={mode === "floating" ? (e) => onUp(e) : undefined}
    >
      {sub && (showOrig || showTr) ? block : null}
    </div>
  );

  function onDown(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    dragRef.current = { id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current || !rootRef.current) return;
    const r = rootRef.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    setFloatPos({ x: Math.min(95, Math.max(5, x)), y: Math.min(95, Math.max(8, y)) });
  }
  function onUp(e: PointerEvent<HTMLDivElement>) {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  const positionStyle: CSSProperties =
    mode === "floating"
      ? { left: `${floatPos.x}%`, top: `${floatPos.y}%`, transform: "translate(-50%, -50%)" }
      : st.position === "top"
        ? { top: 58, left: 0, right: 0 }
        : st.position === "middle"
          ? { top: "50%", left: 0, right: 0, transform: "translateY(-50%)" }
          : { bottom: 74, left: 0, right: 0 };

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-live="polite">
      {/* Status chip — always visible while translation is on. */}
      <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2">
        <div className="anim-fade-in flex items-center gap-2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1 text-[11.5px] font-medium text-white/90 shadow-lg shadow-black/30 backdrop-blur">
          <span
            className={cn(
              "size-1.5 rounded-full",
              chip.tone === "ok" && "bg-ok anim-live",
              chip.tone === "accent" && "bg-accent",
              chip.tone === "warn" && "bg-warn",
              chip.tone === "gold" && "bg-gold",
              chip.tone === "neutral" && "bg-white/40",
            )}
          />
          {chip.spin && (
            <span className="dot-loader text-white/80">
              <span />
              <span />
              <span />
            </span>
          )}
          {chip.text}
          {translated?.pivot && sub && status === "active" && <Badge tone="gold">via EN</Badge>}
        </div>
      </div>

      {mode === "transcript" && status !== "starting" && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black/55 px-3 py-1.5 text-[11.5px] text-white/80 backdrop-blur">
          Transcript mode · subtitles appear in the transcript panel
        </div>
      )}

      {sub && (status === "active" || status === "paused") && (showOrig || showTr) && (
        <div
          className={cn("absolute flex justify-center px-6", status === "paused" && "opacity-65", mode === "floating" && "px-0")}
          style={positionStyle}
        >
          {card}
        </div>
      )}
    </div>
  );
}

function LangTag({ code, tone }: { code: string; tone?: "tr" }) {
  return (
    <span
      className={cn(
        "mono mb-1 inline-block rounded px-1 text-[10px] font-bold tracking-wider",
        tone === "tr" ? "bg-sub-translated/18 text-sub-translated" : "bg-white/12 text-white/70",
      )}
      style={tone === "tr" ? { color: "var(--color-sub-translated)" } : undefined}
    >
      {code.toUpperCase()}
    </span>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Captions, ListFilter, Search, X } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useSession, usePlayback } from "../../state/SessionContext";
import { cueIndexAt, TIMING, translationFor } from "../../lib/subtitles";
import { fmtPrecise } from "../../lib/format";
import { cn } from "../../utils/cn";
import { EmptyState, IconButton, LangBadge, ToggleChip, Badge } from "../ui/primitives";

/** Live transcript: original and translated segments, synced to the simulated clock. Click a row to seek. */
export function TranscriptPanel({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { prefs } = useApp();
  const app = useApp();
  const { media, status, config } = useSession();
  const { time, seek } = usePlayback();
  const [autoScroll, setAutoScroll] = useState(true);
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const cues = useMemo(() => (media ? app.drafts[media.id] ?? media.cues : []), [media, app.drafts]);
  const activeIdx = cueIndexAt(cues, time);
  const translating = status === "active" || status === "paused";

  useEffect(() => {
    if (!autoScroll || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-cue="${activeIdx}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeIdx, autoScroll]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cues
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => !q || c.original.toLowerCase().includes(q) || translationFor(c, config.targetLang).text.toLowerCase().includes(q));
  }, [cues, query, config.targetLang]);

  // Real sessions only receive phrases once they're translated; sample clips reveal theirs over time.
  const processedCount = media?.real ? cues.length : translating ? cues.filter((c) => time >= c.start + TIMING.processing).length : 0;

  if (!media) {
    return (
      <div className={cn("flex h-full min-h-0 flex-col", className)}>
        <EmptyState icon={Captions} title="No transcript yet" description="Load a video to see its segments here. Translated lines appear once a translation session is running." />
      </div>
    );
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <div className="flex shrink-0 items-center gap-2 border-b border-stroke px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-[12.5px] font-semibold text-ink">Live transcript</h3>
            {translating && (
              <Badge tone="live" dot>
                Live
              </Badge>
            )}
          </div>
          <p className="mono text-[10.5px] text-ink-3">
            {processedCount}/{cues.length} translated · {config.originalLang.toUpperCase()} → {config.targetLang.toUpperCase()}
          </p>
        </div>
        <div className="flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-stroke bg-well px-2 focus-within:border-accent/50" style={{ width: compact ? 110 : 150 }}>
          <Search className="size-3 shrink-0 text-ink-3" strokeWidth={2} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find…"
            aria-label="Search transcript"
            className="min-w-0 flex-1 bg-transparent text-[11.5px] text-ink outline-none placeholder:text-ink-3"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-ink-3 hover:text-ink">
              <X className="size-3" />
            </button>
          )}
        </div>
        <ToggleChip active={autoScroll} onClick={() => setAutoScroll((v) => !v)} icon={ListFilter} className="h-7 px-2.5 text-[11.5px]">
          {compact ? "" : "Follow"}
        </ToggleChip>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5" role="list" aria-label="Transcript segments">
        {rows.length === 0 && <p className="px-3 py-8 text-center text-[12px] text-ink-3">No segments match “{query}”.</p>}
        {rows.map(({ c, i }) => {
          const current = i === activeIdx;
          const past = time >= c.end;
          const processing = translating && time >= c.start && time < c.start + TIMING.processing;
          const tr = translationFor(c, config.targetLang);
          const isDone = translating && time >= c.start + TIMING.processing;
          return (
            <button
              key={c.id}
              type="button"
              role="listitem"
              data-cue={i}
              onClick={() => seek(c.start)}
              className={cn(
                "group/row relative grid w-full grid-cols-[64px_1fr] gap-2.5 rounded-lg px-2.5 py-2 text-left transition-all duration-200",
                current ? "bg-accent/10" : "hover:bg-hover",
                !current && !past && !isDone && "opacity-65",
              )}
            >
              {current && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent" />}
              <span className="mono pt-0.5 text-[10.5px] leading-tight text-ink-3">
                {fmtPrecise(c.start).replace(/\.\d+$/, "")}
                <span className="block text-[9.5px] text-ink-3/70">#{i + 1}</span>
              </span>
              <span className="min-w-0 space-y-1">
                <span
                  className={cn("block text-[12.5px] leading-snug", current && "font-medium")}
                  style={{ color: prefs.subtitles.textColor }}
                >
                  {c.original}
                </span>
                {translating ? (
                  processing ? (
                    <span className="flex items-center gap-1.5 text-[11.5px]" style={{ color: prefs.subtitles.translatedColor, opacity: 0.6 }}>
                      <span className="dot-loader">
                        <span />
                        <span />
                        <span />
                      </span>
                      translating
                    </span>
                  ) : (
                    <span className="block text-[12px] leading-snug" style={{ color: prefs.subtitles.translatedColor }}>
                      {tr.text}
                      {tr.pivot && <span className="ml-1.5 align-middle"><LangBadge code="en" /></span>}
                    </span>
                  )
                ) : (
                  <span className="block text-[11.5px] italic text-ink-3">Translation not started</span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-stroke px-3 py-1.5 text-[10.5px] text-ink-3">
        <span className="mono">{fmtPrecise(time).replace(/\.\d+$/, "")}</span>
        <span className="flex items-center gap-1">
          {!autoScroll && <IconButton icon={ListFilter} label="Jump to current segment" size="xs" onClick={() => setAutoScroll(true)} />}
          <span>Click a segment to seek</span>
        </span>
      </div>
    </div>
  );
}

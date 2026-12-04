import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  AlertTriangle,
  Eye,
  FileText,
  Merge,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  SkipBack,
  Trash2,
  Undo2,
  Clock,
} from "lucide-react";
import type { Cue, ExportFormat, LangCode } from "../types";
import { useApp } from "../state/AppContext";
import { useSession } from "../state/SessionContext";
import { MEDIA, getMedia } from "../data/media";
import { buildSubtitleFile, cueIndexAt, getSubtitleState, linesFor, mergeCues, newCueId, splitCue, translationFor, type ExportContent } from "../lib/subtitles";
import { fmtPrecise, parsePrecise, fmtClock } from "../lib/format";
import { cn } from "../utils/cn";
import { Badge, Button, IconButton, Segmented, LangBadge } from "../components/ui/primitives";
import { Modal } from "../components/ui/Modal";
import { Select } from "../components/ui/Popover";
import { ExportMenu, useExporter, FORMAT_INFO } from "../components/translation/ExportMenu";
import { MODE_OPTIONS } from "../components/player/VideoPlayer";

type TextMode = "original" | "translated";
const round2 = (n: number) => Math.round(n * 100) / 100;
const cpsOf = (c: Cue) => (c.end > c.start ? Array.from(c.original).length / (c.end - c.start) : 0);

export function SubtitleEditorPage() {
  const app = useApp();
  const session = useSession();
  const exportFile = useExporter();
  const [mediaId, setMediaId] = useState<string>(() => app.editorMediaId ?? session.media?.id ?? MEDIA[0].id);
  const media = getMedia(mediaId) ?? MEDIA[0];
  const cues: Cue[] = app.drafts[media.id] ?? media.cues;
  const editLang = session.config.targetLang;

  const [past, setPast] = useState<Cue[][]>([]);
  const [future, setFuture] = useState<Cue[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => cues[0]?.id ?? null);
  const [textMode, setTextMode] = useState<TextMode>("translated");
  const [content, setContent] = useState<ExportContent>("dual");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [stopAt, setStopAt] = useState<number | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewFormat, setPreviewFormat] = useState<ExportFormat>("srt");
  const [selectionRange, setSelectionRange] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: string; x: number; start: number; end: number; prev: number; next: number } | null>(null);

  const sel = cues.find((c) => c.id === selectedId) ?? null;
  const selIdx = sel ? cues.findIndex((c) => c.id === sel.id) : -1;
  const dur = media.durationSec;

  // Switching media resets the editor's local state.
  useEffect(() => {
    const first = (app.drafts[mediaId] ?? getMedia(mediaId)?.cues ?? [])[0];
    setPast([]);
    setFuture([]);
    setSelectedId(first?.id ?? null);
    setT(0);
    setPlaying(false);
    setStopAt(null);
    // Only when the selected media changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId]);

  /* ── Edit primitives ── */
  const setCues = useCallback((next: Cue[]) => app.setDraft(media.id, [...next].sort((a, b) => a.start - b.start)), [app, media.id]);

  const snapshot = useCallback(() => {
    setPast((p) => [...p.slice(-60), cues]);
    setFuture([]);
  }, [cues]);

  const commit = useCallback(
    (next: Cue[]) => {
      snapshot();
      setCues(next);
    },
    [snapshot, setCues],
  );

  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [cues, ...f]);
    setCues(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, cues]);
    setCues(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey && !typing) {
        e.preventDefault();
        undo();
      } else if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")) {
        if (!typing) {
          e.preventDefault();
          redo();
        }
      } else if (e.key === " " && !typing) {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const updateCue = (id: string, patch: Partial<Cue>) => setCues(cues.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const setStart = (c: Cue, value: number) => {
    const prev = cues[cues.findIndex((x) => x.id === c.id) - 1];
    const min = prev ? prev.end : 0;
    const v = Math.min(Math.max(value, min), c.end - 0.2);
    if (Number.isNaN(v)) return;
    snapshot();
    updateCue(c.id, { start: round2(v) });
  };
  const setEnd = (c: Cue, value: number) => {
    const next = cues[cues.findIndex((x) => x.id === c.id) + 1];
    const max = next ? next.start : dur;
    const v = Math.max(Math.min(value, max), c.start + 0.2);
    if (Number.isNaN(v)) return;
    snapshot();
    updateCue(c.id, { end: round2(v) });
  };

  const nudge = (c: Cue, delta: number) => {
    const prev = cues[cues.findIndex((x) => x.id === c.id) - 1];
    const next = cues[cues.findIndex((x) => x.id === c.id) + 1];
    const lo = prev ? prev.end : 0;
    const hi = next ? next.start : dur;
    const d = Math.max(lo - c.start, Math.min(hi - c.end, delta));
    commit(cues.map((x) => (x.id === c.id ? { ...x, start: round2(x.start + d), end: round2(x.end + d) } : x)));
  };

  const shiftAll = (delta: number) => {
    commit(
      cues.map((c) => {
        const s = Math.min(Math.max(0, c.start + delta), dur - 0.5);
        const e = Math.min(dur, Math.max(s + 0.2, c.end + delta));
        return { ...c, start: round2(s), end: round2(e) };
      }),
    );
  };

  const addCue = () => {
    const start = Math.min(Math.max(0, t), dur - 3);
    const cue: Cue = { id: newCueId(), start: round2(start), end: round2(Math.min(dur, start + 3)), original: "新しい字幕", translations: { en: "New subtitle" } };
    commit([...cues, cue]);
    setSelectedId(cue.id);
  };

  const splitSel = () => {
    if (!sel) return;
    const parts = splitCue(sel);
    if (!parts) return app.toast("This segment is too short to split.", "warning");
    commit([...cues.filter((c) => c.id !== sel.id), ...parts]);
    setSelectedId(parts[0].id);
  };

  const mergeSel = () => {
    if (!sel) return;
    const next = cues[selIdx + 1];
    if (!next) return app.toast("Select a segment that has a following segment.", "warning");
    const merged = mergeCues(sel, next);
    commit([...cues.filter((c) => c.id !== sel.id && c.id !== next.id), merged]);
    setSelectedId(merged.id);
  };

  const deleteSel = () => {
    if (!sel) return;
    const neighbour = cues[selIdx + 1] ?? cues[selIdx - 1];
    commit(cues.filter((c) => c.id !== sel.id));
    setSelectedId(neighbour?.id ?? null);
    app.toast("Subtitle deleted", "info");
  };

  const resetDraft = async () => {
    const ok = await app.confirm({ title: "Discard subtitle edits?", message: `Restore the original ${cues.length} segments for "${media.title}". This can't be undone.`, confirmLabel: "Discard edits", danger: true });
    if (!ok) return;
    app.resetDraft(media.id);
    setPast([]);
    setFuture([]);
    app.toast("Edits discarded", "info");
  };

  /* ── Preview playback ── */
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setT((p) => {
        const limit = stopAt ?? dur;
        const n = p + dt;
        if (n >= limit) {
          queueMicrotask(() => setPlaying(false));
          return limit;
        }
        return n;
      });
    }, 80);
    return () => window.clearInterval(id);
  }, [playing, stopAt, dur]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !media.clip) return;
    if (playing) v.play().catch(() => undefined);
    else v.pause();
  }, [playing, media.clip]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !media.clip || !v.duration || Number.isNaN(v.duration)) return;
    const target = t % v.duration;
    if (Math.abs(v.currentTime - target) > 0.6) v.currentTime = target;
  }, [t, media.clip]);

  const seek = (time: number) => {
    setStopAt(null);
    setT(Math.min(dur, Math.max(0, time)));
  };
  const selectCue = (c: Cue) => {
    setSelectedId(c.id);
    seek(c.start);
  };

  /* ── Timeline drag ── */
  const onBlockDown = (e: PointerEvent<HTMLDivElement>, c: Cue) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const idx = cues.findIndex((x) => x.id === c.id);
    dragRef.current = {
      id: c.id,
      x: e.clientX,
      start: c.start,
      end: c.end,
      prev: cues[idx - 1]?.end ?? 0,
      next: cues[idx + 1]?.start ?? dur,
    };
    setSelectedId(c.id);
    snapshot();
  };
  const onBlockMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const track = trackRef.current;
    if (!d || !track) return;
    const width = track.getBoundingClientRect().width;
    const deltaSec = ((e.clientX - d.x) / width) * dur;
    const len = d.end - d.start;
    const s = Math.min(Math.max(d.prev, d.start + deltaSec), d.next - len);
    setCues(cues.map((c) => (c.id === d.id ? { ...c, start: round2(s), end: round2(s + len) } : c)));
  };
  const onBlockUp = (e: PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const onTrackClick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * dur);
  };

  /* ── Derived preview state ── */
  const previewSub = getSubtitleState(cues, t);
  const previewIdx = cueIndexAt(cues, t);
  const previewText = previewSub ? previewSub.cue : null;
  const previewTr = previewText ? translationFor(previewText, editLang) : null;
  const ticks = useMemo(() => Array.from({ length: Math.floor(dur / 30) + 1 }, (_, i) => i * 30), [dur]);
  const issues = cues.reduce((n, c, i) => n + (cpsOf(c) > 19 ? 1 : 0) + (i > 0 && c.start < cues[i - 1].end ? 1 : 0), 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar 1 */}
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-stroke px-3">
        <Select
          label="Video to edit"
          width={280}
          size="md"
          value={media.id}
          onChange={(id) => {
            setMediaId(id);
            app.setEditorMediaId(id);
          }}
          options={MEDIA.map((m) => ({ value: m.id, label: m.title, hint: m.sourceLang.toUpperCase() }))}
          icon={Pencil}
        />
        <div className="mx-1 h-5 w-px bg-stroke" />
        <IconButton icon={Undo2} label="Undo (Ctrl+Z)" size="sm" disabled={past.length === 0} onClick={undo} />
        <IconButton icon={Redo2} label="Redo (Ctrl+Y)" size="sm" disabled={future.length === 0} onClick={redo} />
        <div className="mx-1 h-5 w-px bg-stroke" />
        <span className="text-[11.5px] text-ink-3">Editing</span>
        <Segmented<TextMode>
          size="sm"
          ariaLabel="Text to edit"
          value={textMode}
          onChange={setTextMode}
          options={[
            { value: "original", label: `Original · ${media.sourceLang.toUpperCase()}` },
            { value: "translated", label: `Translated · ${editLang.toUpperCase()}` },
          ]}
        />
        <div className="flex-1" />
        {issues > 0 && (
          <Badge tone="warn" icon={AlertTriangle} title="Overlaps or segments that read too fast">
            {issues} timing {issues === 1 ? "issue" : "issues"}
          </Badge>
        )}
        <Segmented<ExportContent>
          size="sm"
          ariaLabel="Export content"
          value={content}
          onChange={setContent}
          options={[
            { value: "dual", label: "Dual" },
            { value: "original", label: "Original" },
            { value: "translated", label: "Translated" },
          ]}
        />
        <Button variant="secondary" size="sm" icon={Eye} onClick={() => setPreviewOpen(true)}>
          Preview output
        </Button>
        <ExportMenu cues={cues} title={media.title} target={editLang} content={content} label="Export" size="sm" variant="primary" />
      </div>

      {/* Toolbar 2 */}
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-stroke bg-mica/50 px-3">
        <Button size="sm" variant="ghost" icon={Plus} onClick={addCue}>
          Add subtitle
        </Button>
        <Button size="sm" variant="ghost" icon={Scissors} disabled={!sel} onClick={splitSel}>
          Split
        </Button>
        <Button size="sm" variant="ghost" icon={Merge} disabled={!sel || selIdx >= cues.length - 1} onClick={mergeSel}>
          Merge with next
        </Button>
        <Button size="sm" variant="danger" icon={Trash2} disabled={!sel} onClick={deleteSel}>
          Delete
        </Button>
        <div className="mx-1 h-5 w-px bg-stroke" />
        <span className="text-[11.5px] text-ink-3">Shift all</span>
        <Button size="xs" variant="secondary" icon={Minus} onClick={() => shiftAll(-0.5)}>0.5s earlier</Button>
        <Button size="xs" variant="secondary" icon={Plus} onClick={() => shiftAll(0.5)}>0.5s later</Button>
        <div className="flex-1" />
        <span className="hidden text-[11px] text-ink-3 md:inline">Saved automatically on this server · {cues.length} segments</span>
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={resetDraft} disabled={!app.drafts[media.id]}>
          Reset
        </Button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_368px]">
        {/* Left: preview, timeline, table */}
        <div className="flex min-h-0 min-w-0 flex-col border-r border-stroke">
          <div className="relative aspect-video max-h-[42vh] w-full shrink-0 bg-black">
            {media.clip ? (
              <video ref={videoRef} src={media.clip} poster={media.thumbnail} muted playsInline loop className="absolute inset-0 size-full object-contain" />
            ) : (
              <img src={media.thumbnail} alt="" className="absolute inset-0 size-full object-contain" />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
            <span className="mono absolute left-3 top-3 rounded bg-black/65 px-1.5 py-0.5 text-[11px] text-white/90">Preview · {fmtPrecise(t)}</span>
            <div className="absolute inset-x-0 bottom-[18%] flex flex-col items-center gap-1.5 px-6 text-center">
              {previewText && (content !== "translated") && (
                <span className={cn("rounded-md bg-black/55 px-3 py-1 text-[clamp(14px,2vw,22px)] font-semibold leading-snug", textMode === "original" ? "text-sub-original" : "text-sub-original/85")}>
                  {previewText.original}
                </span>
              )}
              {previewText && previewTr && content !== "original" && (
                <span className={cn("rounded-md bg-black/55 px-3 py-1 text-[clamp(13px,1.7vw,19px)] font-semibold leading-snug", textMode === "translated" ? "text-sub-translated" : "text-sub-translated/80")}>
                  {previewTr.text}
                </span>
              )}
            </div>
          </div>

          {/* Transport */}
          <div className="flex shrink-0 items-center gap-2 border-b border-stroke bg-panel px-3 py-2">
            <IconButton icon={SkipBack} label="Back to start" size="sm" onClick={() => seek(0)} />
            <IconButton icon={playing ? Pause : Play} label={playing ? "Pause preview (Space)" : "Play preview (Space)"} size="md" active={playing} onClick={() => setPlaying((p) => !p)} />
            <input
              type="range"
              aria-label="Preview position"
              min={0}
              max={dur}
              step={0.05}
              value={t}
              onChange={(e) => seek(Number(e.target.value))}
              className="lt-range mx-2 min-w-0 flex-1"
              style={{ "--fill": `${(t / dur) * 100}%` } as React.CSSProperties}
            />
            <span className="mono w-[118px] text-right text-[11.5px] text-ink-2">
              {fmtPrecise(t)} <span className="text-ink-3">/ {fmtClock(dur)}</span>
            </span>
            <Button
              size="sm"
              variant="subtle"
              disabled={!sel}
              onClick={() => {
                if (!sel) return;
                setStopAt(sel.end);
                setT(sel.start);
                setPlaying(true);
              }}
            >
              Play selected
            </Button>
          </div>

          {/* Timeline */}
          <div className="shrink-0 border-b border-stroke bg-well/60 px-3 py-2">
            <div className="relative h-[84px] select-none">
              <div className="relative h-4">
                {ticks.map((s) => (
                  <span key={s} className="mono absolute top-0 -translate-x-1/2 text-[9.5px] text-ink-3" style={{ left: `${(s / dur) * 100}%` }}>
                    {fmtClock(s)}
                  </span>
                ))}
              </div>
              <div
                ref={trackRef}
                className="relative mt-1 h-[58px] cursor-text rounded-md bg-panel ring-1 ring-inset ring-stroke"
                onPointerDown={onTrackClick}
                role="presentation"
              >
                {cues.map((c, i) => {
                  const isSel = c.id === selectedId;
                  const left = (c.start / dur) * 100;
                  const width = Math.max(0.6, ((c.end - c.start) / dur) * 100);
                  const fast = cpsOf(c) > 19;
                  const overlap = i > 0 && c.start < cues[i - 1].end;
                  return (
                    <div
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Segment ${i + 1}: ${c.original}`}
                      onPointerDown={(e) => onBlockDown(e, c)}
                      onPointerMove={onBlockMove}
                      onPointerUp={onBlockUp}
                      onPointerCancel={onBlockUp}
                      onKeyDown={(e) => e.key === "Enter" && selectCue(c)}
                      className={cn(
                        "absolute inset-y-1.5 cursor-grab touch-none overflow-hidden rounded-[5px] border px-1.5 py-1 text-[10.5px] leading-tight transition-colors active:cursor-grabbing",
                        isSel ? "border-accent bg-accent/45 text-ink shadow-[0_0_0_2px_color-mix(in_srgb,var(--color-accent)_30%,transparent)]" : "border-accent/35 bg-accent/16 text-ink-2 hover:bg-accent/28",
                        (fast || overlap) && "border-warn/70 bg-warn/20",
                      )}
                      style={{ left: `${left}%`, width: `${width}%` }}
                    >
                      <span className="mono font-semibold">{i + 1}</span>
                      <span className="ml-1 truncate">{c.original}</span>
                    </div>
                  );
                })}
                <div className="pointer-events-none absolute inset-y-0 w-px bg-live" style={{ left: `${(t / dur) * 100}%` }}>
                  <span className="absolute -left-[4px] -top-[1px] size-2 rounded-b-sm bg-live" />
                </div>
              </div>
            </div>
          </div>

          {/* Cue table */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <table className="w-full table-fixed border-collapse text-left text-[12px]">
              <thead className="sticky top-0 z-10 bg-mica text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                <tr className="border-b border-stroke">
                  <th className="w-10 px-2 py-2">#</th>
                  <th className="w-[108px] px-2 py-2">Start</th>
                  <th className="w-[108px] px-2 py-2">End</th>
                  <th className="w-16 px-2 py-2">CPS</th>
                  <th className="px-2 py-2">{textMode === "original" ? `Original · ${media.sourceLang.toUpperCase()}` : `Translated · ${editLang.toUpperCase()}`}</th>
                </tr>
              </thead>
              <tbody>
                {cues.map((c, i) => {
                  const isSel = c.id === selectedId;
                  const cps = cpsOf(c);
                  const overlap = i > 0 && c.start < cues[i - 1].end;
                  const text = textMode === "original" ? c.original : translationFor(c, editLang).text;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => selectCue(c)}
                      aria-selected={isSel}
                      className={cn("cursor-pointer border-b border-stroke/60 transition-colors", isSel ? "bg-accent/10" : "hover:bg-hover/60", previewIdx === i && !isSel && "bg-ink/[0.03]")}
                    >
                      <td className="mono px-2 py-2 align-top text-ink-3">{i + 1}</td>
                      <td className={cn("mono px-2 py-2 align-top text-ink-2", overlap && "text-warn")}>{fmtPrecise(c.start)}</td>
                      <td className="mono px-2 py-2 align-top text-ink-2">{fmtPrecise(c.end)}</td>
                      <td className={cn("mono px-2 py-2 align-top", cps > 19 ? "text-warn" : "text-ink-3")}>{cps.toFixed(1)}</td>
                      <td className={cn("truncate px-2 py-2", textMode === "original" ? "text-sub-original" : "text-sub-translated")}>{text}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {cues.length === 0 && <p className="px-4 py-10 text-center text-[12.5px] text-ink-3">No segments yet. Add one at the playhead.</p>}
          </div>
        </div>

        {/* Right: inspector */}
        <aside className="flex min-h-0 flex-col overflow-y-auto bg-mica/40">
          {!sel ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <span className="flex size-11 items-center justify-center rounded-xl bg-accent/12 text-accent">
                <Pencil className="size-5" strokeWidth={1.8} />
              </span>
              <p className="text-[13px] font-semibold text-ink">Select a segment</p>
              <p className="max-w-[260px] text-[12px] text-ink-3">Click a row or a block on the timeline to edit its text and timing. Drag blocks to move them.</p>
            </div>
          ) : (
            <Inspector
              key={sel.id}
              cue={sel}
              index={selIdx}
              total={cues.length}
              textMode={textMode}
              editLang={editLang}
              sourceLang={media.sourceLang}
              playhead={t}
              onStart={(v) => setStart(sel, v)}
              onEnd={(v) => setEnd(sel, v)}
              onNudge={(d) => nudge(sel, d)}
              onFocusEdit={snapshot}
              onText={(field, value) => {
                if (field === "original") updateCue(sel.id, { original: value });
                else updateCue(sel.id, { translations: { ...sel.translations, [editLang]: value } as Cue["translations"] });
              }}
              onPlayhead={(edge) => {
                if (edge === "start") setStart(sel, t);
                else setEnd(sel, t);
              }}
              setSelectionRange={setSelectionRange}
            />
          )}
          {selectionRange && null}
        </aside>
      </div>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Preview output"
        subtitle={`${FORMAT_INFO[previewFormat].label} · ${content === "dual" ? "dual language" : content} · ${cues.length} segments`}
        width="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              icon={FileText}
              onClick={() => {
                exportFile(previewFormat, { cues, title: media.title, target: editLang, content });
                setPreviewOpen(false);
              }}
            >
              Download {FORMAT_INFO[previewFormat].ext}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Segmented<ExportFormat>
            size="sm"
            ariaLabel="Preview format"
            value={previewFormat}
            onChange={setPreviewFormat}
            options={[
              { value: "srt", label: "SRT" },
              { value: "vtt", label: "VTT" },
              { value: "ass", label: "ASS / SSA" },
            ]}
          />
          <pre className="mono max-h-[52vh] overflow-auto rounded-lg border border-stroke bg-well p-4 text-[11.5px] leading-relaxed text-ink-2">
            {buildSubtitleFile(previewFormat, cues, { content, target: editLang, title: media.title }).body}
          </pre>
          <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
            <Clock className="size-3" /> Preview is generated from the current edits. Timing is written in {previewFormat === "ass" ? "centiseconds" : "milliseconds"}.
          </p>
        </div>
      </Modal>
    </div>
  );
}

function Inspector({
  cue,
  index,
  total,
  textMode,
  editLang,
  sourceLang,
  playhead,
  onStart,
  onEnd,
  onNudge,
  onFocusEdit,
  onText,
  onPlayhead,
  setSelectionRange,
}: {
  cue: Cue;
  index: number;
  total: number;
  textMode: TextMode;
  editLang: LangCode;
  sourceLang: LangCode;
  playhead: number;
  onStart: (v: number) => void;
  onEnd: (v: number) => void;
  onNudge: (d: number) => void;
  onFocusEdit: () => void;
  onText: (field: "original" | "translated", value: string) => void;
  onPlayhead: (edge: "start" | "end") => void;
  setSelectionRange: (v: boolean) => void;
}) {
  const [startTxt, setStartTxt] = useState(fmtPrecise(cue.start));
  const [endTxt, setEndTxt] = useState(fmtPrecise(cue.end));
  const [err, setErr] = useState<string | null>(null);
  const duration = cue.end - cue.start;
  const cps = cpsOf(cue);
  const tr = translationFor(cue, editLang).text;

  useEffect(() => {
    setStartTxt(fmtPrecise(cue.start));
    setEndTxt(fmtPrecise(cue.end));
  }, [cue.start, cue.end]);

  const commitTime = (which: "start" | "end", txt: string) => {
    const v = parsePrecise(txt);
    if (Number.isNaN(v)) {
      setErr("Use mm:ss.mmm, for example 01:12.500");
      return;
    }
    setErr(null);
    which === "start" ? onStart(v) : onEnd(v);
  };

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[13px] font-semibold text-ink">Segment {index + 1} <span className="font-normal text-ink-3">of {total}</span></p>
          <p className="mono text-[10.5px] text-ink-3">{cue.id}</p>
        </div>
        <div className="flex items-center gap-1">
          <IconButton icon={Minus} label="Nudge 0.1 s earlier" size="xs" onClick={() => onNudge(-0.1)} />
          <IconButton icon={Plus} label="Nudge 0.1 s later" size="xs" onClick={() => onNudge(0.1)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-ink-3">Start</span>
          <input
            value={startTxt}
            onChange={(e) => setStartTxt(e.target.value)}
            onBlur={() => commitTime("start", startTxt)}
            onKeyDown={(e) => e.key === "Enter" && commitTime("start", startTxt)}
            className="mono h-8 w-full rounded-lg border border-stroke bg-well px-2.5 text-[12px] text-ink outline-none focus:border-accent/60"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-ink-3">End</span>
          <input
            value={endTxt}
            onChange={(e) => setEndTxt(e.target.value)}
            onBlur={() => commitTime("end", endTxt)}
            onKeyDown={(e) => e.key === "Enter" && commitTime("end", endTxt)}
            className="mono h-8 w-full rounded-lg border border-stroke bg-well px-2.5 text-[12px] text-ink outline-none focus:border-accent/60"
          />
        </label>
      </div>
      {err && <p className="text-[11px] text-danger">{err}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="xs" variant="secondary" onClick={() => onPlayhead("start")}>Start ← playhead ({fmtPrecise(playhead)})</Button>
        <Button size="xs" variant="secondary" onClick={() => onPlayhead("end")}>End ← playhead</Button>
        <Button size="xs" variant="ghost" onClick={() => onNudge(-0.5)}>−0.5 s</Button>
        <Button size="xs" variant="ghost" onClick={() => onNudge(0.5)}>+0.5 s</Button>
      </div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-ink-3">Duration {duration.toFixed(2)} s</span>
        <span className={cn("mono", cps > 19 ? "text-warn" : "text-ink-3")}>{cps.toFixed(1)} chars/s{cps > 19 ? " · fast" : ""}</span>
      </div>

      <div className="space-y-3 border-t border-stroke pt-4">
        <TextField
          label={`Original · ${sourceLang.toUpperCase()}`}
          value={cue.original}
          active={textMode === "original"}
          onFocus={onFocusEdit}
          onChange={(v) => onText("original", v)}
          tone="original"
          lang={sourceLang}
        />
        <TextField
          label={`Translated · ${editLang.toUpperCase()}`}
          value={tr}
          active={textMode === "translated"}
          onFocus={onFocusEdit}
          onChange={(v) => onText("translated", v)}
          tone="translated"
          lang={editLang}
        />
      </div>
      <button type="button" onClick={() => setSelectionRange(false)} className="sr-only">
        ignore
      </button>
      <p className="text-[11px] leading-relaxed text-ink-3">Edits apply to the working copy immediately. Undo with Ctrl+Z.</p>
    </div>
  );
}

function TextField({
  label,
  value,
  active,
  onFocus,
  onChange,
  tone,
  lang,
}: {
  label: string;
  value: string;
  active: boolean;
  onFocus: () => void;
  onChange: (v: string) => void;
  tone: "original" | "translated";
  lang: string;
}) {
  return (
    <div className={cn("space-y-1.5 rounded-lg p-2 transition-colors", active ? "bg-accent/6 ring-1 ring-accent/30" : "opacity-75")}>
      <div className="flex items-center justify-between">
        <span className={cn("text-[11px] font-semibold", tone === "original" ? "text-sub-original" : "text-sub-translated")}>{label}</span>
        <LangBadge code={lang} />
      </div>
      <textarea
        rows={2}
        value={value}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
        className="w-full resize-none rounded-md border border-stroke bg-well px-2.5 py-2 text-[13px] leading-snug text-ink outline-none focus:border-accent/60"
      />
    </div>
  );
}

export { linesFor, getSubtitleState, MODE_OPTIONS, Cue };

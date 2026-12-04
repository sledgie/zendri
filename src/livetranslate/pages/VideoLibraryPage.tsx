import { useMemo, useState } from "react";
import { Check, Clock, FolderOpen, Info, LayoutGrid, List, Pencil, Play, Search, Subtitles, Languages, Upload, Trash2, Film } from "lucide-react";
import type { LangCode, MediaItem, SubtitleTrack } from "../types";
import { useApp } from "../state/AppContext";
import { useSession } from "../state/SessionContext";
import { useOpenInTranslator } from "../state/useOpenInTranslator";
import { MEDIA } from "../data/media";
import { LANGUAGES, langName } from "../data/languages";
import { fmtBytes, fmtClock, fmtDate, fmtDateTime, fmtDuration, fmtRelative } from "../lib/format";
import { Badge, Button, EmptyState, IconButton, LangBadge, Segmented, Switch } from "../components/ui/primitives";
import { Modal } from "../components/ui/Modal";
import { RealVideoPanel } from "../components/library/RealVideoPanel";
import { Select } from "../components/ui/Popover";

type ShowFilter = "all" | "recent" | "translated";
type DurationFilter = "any" | "short" | "medium" | "long";

const DURATION_RANGE: Record<DurationFilter, [number, number]> = {
  any: [0, Infinity],
  short: [0, 180],
  medium: [180, 300],
  long: [300, Infinity],
};

export function VideoLibraryPage() {
  const app = useApp();
  const session = useSession();
  const openInTranslator = useOpenInTranslator();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [lang, setLang] = useState<"all" | LangCode>("all");
  const [show, setShow] = useState<ShowFilter>("all");
  const [duration, setDuration] = useState<DurationFilter>("any");
  const [sort, setSort] = useState<"added" | "title" | "duration" | "size">("added");
  const [detail, setDetail] = useState<MediaItem | null>(null);
  const [manage, setManage] = useState<MediaItem | null>(null);

  const translatedCount = (id: string) => app.records.filter((r) => r.mediaId === id && r.status === "completed").length;
  const lastTranslated = (id: string) => app.records.find((r) => r.mediaId === id)?.startedAt;
  const langOptions = Array.from(new Set(MEDIA.map((m) => m.sourceLang)));

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const [min, max] = DURATION_RANGE[duration];
    return MEDIA.filter((m) => {
      if (q && !(m.title.toLowerCase().includes(q) || m.fileName.toLowerCase().includes(q) || m.tags.some((t) => t.includes(q)))) return false;
      if (lang !== "all" && m.sourceLang !== lang) return false;
      if (m.durationSec < min || m.durationSec >= max) return false;
      if (show === "translated" && translatedCount(m.id) === 0) return false;
      if (show === "recent" && Date.now() - new Date(m.uploadedAt).getTime() > 14 * 86_400_000) return false;
      return true;
    }).sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "duration") return b.durationSec - a.durationSec;
      if (sort === "size") return b.sizeBytes - a.sizeBytes;
      return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
    });
    // translatedCount depends on records; re-evaluated when records change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, lang, show, duration, sort, app.records]);

  const totalBytes = items.reduce((s, m) => s + m.sizeBytes, 0);

  const play = async (m: MediaItem) => {
    await openInTranslator(m, { type: "local", origin: "Family Videos" }, { play: true });
  };
  const translate = async (m: MediaItem) => {
    const ok = await openInTranslator(m, { type: "local", origin: "Family Videos" });
    if (ok) session.startTranslation();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-stroke px-4 py-2.5">
        <div className="flex h-8 w-60 items-center gap-2 rounded-lg border border-stroke bg-well px-2.5 focus-within:border-accent/60">
          <Search className="size-3.5 text-ink-3" strokeWidth={2} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search library…" aria-label="Search library" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-3" />
        </div>
        <Select
          label="Filter by language"
          size="sm"
          width={150}
          value={lang}
          onChange={setLang}
          icon={Languages}
          options={[{ value: "all", label: "All languages" }, ...langOptions.map((c) => ({ value: c, label: `${langName(c)} (${c.toUpperCase()})` }))]}
        />
        <Select
          label="Video duration"
          size="sm"
          width={150}
          value={duration}
          onChange={setDuration}
          icon={Clock}
          options={[
            { value: "any", label: "Any duration" },
            { value: "short", label: "Under 3 min" },
            { value: "medium", label: "3–5 min" },
            { value: "long", label: "Over 5 min" },
          ]}
        />
        <Select
          label="Sort videos"
          size="sm"
          width={140}
          value={sort}
          onChange={setSort}
          options={[
            { value: "added", label: "Recently added" },
            { value: "title", label: "Name" },
            { value: "duration", label: "Longest first" },
            { value: "size", label: "Largest first" },
          ]}
        />
        <Segmented<ShowFilter>
          size="sm"
          ariaLabel="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: "All" },
            { value: "recent", label: "Recently added" },
            { value: "translated", label: "Previously translated" },
          ]}
        />
        <div className="ml-auto flex items-center gap-2">
          <span className="mono hidden text-[11.5px] text-ink-3 xl:inline">
            {items.length} videos · {fmtBytes(totalBytes)}
          </span>
          <Segmented<"grid" | "list">
            size="sm"
            ariaLabel="View"
            value={view}
            onChange={setView}
            options={[
              { value: "grid", label: "Grid", icon: LayoutGrid },
              { value: "list", label: "List", icon: List },
            ]}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <section className="mb-6 rounded-xl border border-stroke bg-panel/60 p-4">
          <h2 className="text-[13.5px] font-semibold text-ink">Your videos</h2>
          <p className="mb-3 text-[12px] text-ink-3">Real files: on this computer (desktop app) or stored on the Family Cloud Server. Duration, size and thumbnails are read from the files.</p>
          <RealVideoPanel />
        </section>
        <h2 className="mb-1 text-[13.5px] font-semibold text-ink">Sample clips</h2>
        <p className="mb-3 text-[12px] text-ink-3">Demo videos with prepared subtitles that show how live translation will look.</p>
        {items.length === 0 ? (
          <EmptyState
            icon={Film}
            title="No videos match these filters"
            description="Try a different language, duration or search term. Every video on the server is listed in the library."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setLang("all");
                  setShow("all");
                  setDuration("any");
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : view === "grid" ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3 min-[1700px]:grid-cols-4">
            {items.map((m) => (
              <VideoCard
                key={m.id}
                m={m}
                translated={translatedCount(m.id)}
                onPlay={() => void play(m)}
                onTranslate={() => void translate(m)}
                onDetails={() => setDetail(m)}
                onManage={() => setManage(m)}
              />
            ))}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-stroke bg-panel">
            <div className="grid grid-cols-[minmax(0,1fr)_96px_80px_96px_110px_120px_150px] gap-3 border-b border-stroke bg-mica/60 px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">
              <span>Video</span>
              <span>Language</span>
              <span>Length</span>
              <span>Size</span>
              <span>Uploaded</span>
              <span>Translated</span>
              <span className="text-right">Actions</span>
            </div>
            <ul className="divide-y divide-stroke/60">
              {items.map((m) => {
                const n = translatedCount(m.id);
                return (
                  <li key={m.id} className="group/row grid grid-cols-[minmax(0,1fr)_96px_80px_96px_110px_120px_150px] items-center gap-3 px-3 py-2 transition-colors hover:bg-hover/60">
                    <div className="flex min-w-0 items-center gap-3">
                      <img src={m.thumbnail} alt="" className="aspect-video w-20 shrink-0 rounded-md object-cover" />
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-ink">{m.title}</p>
                        <p className="mono truncate text-[10.5px] text-ink-3">{m.folder}/{m.fileName}</p>
                      </div>
                    </div>
                    <span className="flex items-center gap-1.5"><LangBadge code={m.sourceLang} /><span className="truncate text-[11.5px] text-ink-2">{langName(m.sourceLang)}</span></span>
                    <span className="mono text-[12px] text-ink-2">{fmtClock(m.durationSec)}</span>
                    <span className="text-[12px] text-ink-2">{fmtBytes(m.sizeBytes)}</span>
                    <span className="text-[12px] text-ink-2">{fmtRelative(m.uploadedAt)}</span>
                    <span>{n > 0 ? <Badge tone="ok" icon={Check}>{n}× translated</Badge> : <span className="text-[11.5px] text-ink-3">Never</span>}</span>
                    <div className="flex items-center justify-end gap-0.5">
                      <IconButton icon={Play} label="Play in translator" size="sm" onClick={() => void play(m)} />
                      <IconButton icon={Languages} label="Translate" size="sm" onClick={() => void translate(m)} />
                      <IconButton icon={Info} label="View details" size="sm" onClick={() => setDetail(m)} />
                      <IconButton icon={Subtitles} label="Manage subtitles" size="sm" onClick={() => setManage(m)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <DetailModal media={detail} onClose={() => setDetail(null)} onPlay={(m) => void play(m)} onTranslate={(m) => void translate(m)} onManage={(m) => { setDetail(null); setManage(m); }} records={(id) => app.records.filter((r) => r.mediaId === id)} lastTranslated={lastTranslated} />
      {manage && <ManageSubtitles key={manage.id} media={manage} onClose={() => setManage(null)} />}
    </div>
  );
}

function VideoCard({
  m,
  translated,
  onPlay,
  onTranslate,
  onDetails,
  onManage,
}: {
  m: MediaItem;
  translated: number;
  onPlay: () => void;
  onTranslate: () => void;
  onDetails: () => void;
  onManage: () => void;
}) {
  return (
    <article className="group/vid flex min-w-0 flex-col overflow-hidden rounded-xl border border-stroke bg-panel transition-all duration-200 hover:-translate-y-px hover:border-stroke-strong hover:shadow-xl hover:shadow-black/25">
      <div className="relative aspect-video overflow-hidden bg-black">
        <img src={m.thumbnail} alt="" className="size-full object-cover transition-transform duration-500 group-hover/vid:scale-[1.03]" />
        <div className="absolute left-2 top-2 flex items-center gap-1.5">
          <span className="rounded bg-black/70 px-1 py-0.5"><LangBadge code={m.sourceLang} className="bg-white/12 text-white ring-0" /></span>
          {translated > 0 && (
            <span className="flex items-center gap-1 rounded bg-ok/90 px-1.5 py-0.5 text-[10.5px] font-semibold text-canvas">
              <Check className="size-3" strokeWidth={2.6} /> {translated}×
            </span>
          )}
        </div>
        <span className="mono absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] text-white">{fmtClock(m.durationSec)}</span>
        <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 opacity-0 transition-opacity duration-200 group-focus-within/vid:opacity-100 group-hover/vid:opacity-100">
          <Button size="sm" variant="primary" icon={Play} onClick={onPlay}>Play</Button>
          <Button size="sm" variant="secondary" icon={Languages} onClick={onTranslate}>Translate</Button>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="line-clamp-2 min-h-[2.6em] text-[13px] font-semibold leading-snug text-ink">{m.title}</h3>
        <p className="flex items-center gap-1.5 truncate text-[11px] text-ink-3">
          <FolderOpen className="size-3 shrink-0" strokeWidth={2} />
          <span className="truncate">{m.folder}</span>
        </p>
        <div className="mt-auto flex items-center justify-between pt-1.5">
          <span className="text-[11px] text-ink-3">
            {fmtBytes(m.sizeBytes)} · {fmtDate(m.uploadedAt)}
          </span>
          <div className="flex items-center -mr-1">
            <IconButton icon={Info} label="View details" size="xs" onClick={onDetails} />
            <IconButton icon={Subtitles} label="Manage subtitles" size="xs" onClick={onManage} />
          </div>
        </div>
      </div>
    </article>
  );
}

function DetailModal({
  media,
  onClose,
  onPlay,
  onTranslate,
  onManage,
  records,
  lastTranslated,
}: {
  media: MediaItem | null;
  onClose: () => void;
  onPlay: (m: MediaItem) => void;
  onTranslate: (m: MediaItem) => void;
  onManage: (m: MediaItem) => void;
  records: (id: string) => { id: string; targetLang: LangCode; startedAt: string; status: string }[];
  lastTranslated: (id: string) => string | undefined;
}) {
  const app = useApp();
  if (!media) return <Modal open={false} onClose={onClose} title="" children={null} />;
  const hist = records(media.id);
  const last = lastTranslated(media.id);
  const rows: [string, string][] = [
    ["File name", media.fileName],
    ["Folder", media.folder],
    ["Resolution", media.resolution],
    ["File size", fmtBytes(media.sizeBytes)],
    ["Duration", fmtDuration(media.durationSec)],
    ["Uploaded", fmtDateTime(media.uploadedAt)],
    ["Original language", `${langName(media.sourceLang)} (${media.sourceLang.toUpperCase()})`],
    ["Last translated", last ? fmtRelative(last) : "Never"],
  ];
  return (
    <Modal
      open
      onClose={onClose}
      title={media.title}
      subtitle={`${media.channel} · ${media.tags.join(", ")}`}
      width="max-w-3xl"
      footer={
        <>
          <Button variant="ghost" onClick={() => { onClose(); onManage(media); }} icon={Subtitles}>Manage subtitles</Button>
          <Button variant="secondary" icon={Languages} onClick={() => { onClose(); onTranslate(media); }}>Translate</Button>
          <Button variant="primary" icon={Play} onClick={() => { onClose(); onPlay(media); }}>Play</Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <img src={media.thumbnail} alt="" className="aspect-video w-full object-cover" />
          </div>
          <p className="text-[12.5px] leading-relaxed text-ink-2">{media.description}</p>
          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Subtitle tracks</h4>
            <div className="flex flex-wrap gap-1.5">
              {media.tracks.map((t) => (
                <Badge key={t.id} tone={t.kind === "translated" ? "accent" : "neutral"}>
                  {t.lang.toUpperCase()} · {t.kind}
                </Badge>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <dl className="divide-y divide-stroke/70 rounded-lg border border-stroke">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 px-3 py-2">
                <dt className="text-[11.5px] text-ink-3">{k}</dt>
                <dd className="mono truncate text-right text-[11.5px] text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Translation history</h4>
            {hist.length === 0 ? (
              <p className="rounded-lg bg-well/60 px-3 py-3 text-[12px] text-ink-3">Not translated yet. Use Translate to create the first subtitles.</p>
            ) : (
              <ul className="space-y-1">
                {hist.slice(0, 4).map((h) => (
                  <li key={h.id} className="flex items-center justify-between rounded-md bg-well/60 px-2.5 py-1.5 text-[11.5px]">
                    <span className="flex items-center gap-2 text-ink-2">
                      <Badge tone={h.status === "completed" ? "ok" : h.status === "failed" ? "danger" : "neutral"}>{h.status}</Badge>
                      {media.sourceLang.toUpperCase()} → {h.targetLang.toUpperCase()}
                    </span>
                    <span className="text-ink-3">{fmtRelative(h.startedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => { onClose(); app.navigate("history"); }} className="mt-2 text-[11.5px] font-medium text-accent hover:underline">
              Open in Translation History
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ManageSubtitles({ media, onClose }: { media: MediaItem; onClose: () => void }) {
  const app = useApp();
  const [tracks, setTracks] = useState<(SubtitleTrack & { enabled: boolean })[]>(() => media.tracks.map((t) => ({ ...t, enabled: true })));
  const [newLang, setNewLang] = useState<LangCode>("en");
  const removeTrack = (id: string) => {
    setTracks((ts) => ts.filter((t) => t.id !== id));
    app.toast("Subtitle track removed", "info");
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Manage subtitles"
      subtitle={media.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button
            variant="primary"
            icon={Pencil}
            onClick={() => {
              app.setEditorMediaId(media.id);
              app.navigate("editor");
              onClose();
            }}
          >
            Open in Subtitle Editor
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="divide-y divide-stroke/70 overflow-hidden rounded-lg border border-stroke">
          {tracks.map((t) => (
            <li key={t.id} className="flex items-center gap-3 bg-panel px-3 py-2.5">
              <LangBadge code={t.lang} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-ink">{t.label || `${langName(t.lang)} track`}</p>
                <p className="text-[11px] text-ink-3">
                  {t.kind === "embedded" ? "Embedded in file" : t.kind === "translated" ? "Created by Live Translate" : "External file"} · {t.cueCount} segments
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11.5px] text-ink-3">
                Default
                <Switch checked={t.isDefault} onChange={(v) => setTracks((ts) => ts.map((x) => (x.id === t.id ? { ...x, isDefault: v, enabled: true } : { ...x, isDefault: v ? false : x.isDefault })))} label={`Make ${t.lang} default`} />
              </div>
              {t.kind !== "embedded" ? (
                <IconButton icon={Trash2} label="Remove track" size="sm" variant="danger" onClick={() => removeTrack(t.id)} />
              ) : (
                <span className="w-7" />
              )}
            </li>
          ))}
        </ul>

        <div className="rounded-lg border border-dashed border-stroke-strong bg-well/50 p-4">
          <p className="text-[12.5px] font-medium text-ink">Add a subtitle file</p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">SRT, VTT or ASS files are checked for timing before they are added to the library.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Select
              label="Subtitle language"
              size="sm"
              width={170}
              value={newLang}
              onChange={setNewLang}
              options={LANGUAGES.map((l) => ({ value: l.code, label: `${l.name} (${l.code.toUpperCase()})` }))}
            />
            <Button
              size="sm"
              variant="secondary"
              icon={Upload}
              onClick={() => {
                setTracks((ts) => [
                  ...ts,
                  { id: `up-${Date.now()}`, lang: newLang, kind: "external", label: `${newLang.toUpperCase()} · uploaded`, isDefault: false, cueCount: media.cues.length, enabled: true },
                ]);
                app.toast(`Subtitle track (${newLang.toUpperCase()}) added`, "success");
              }}
            >
              Choose file…
            </Button>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
          <Info className="size-3" /> Changes to sample clips are kept for this session only.
        </p>
      </div>
    </Modal>
  );
}



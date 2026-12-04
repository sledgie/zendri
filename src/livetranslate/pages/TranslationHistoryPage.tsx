import { useMemo, useState } from "react";
import { ArrowRight, Download, FileText, History, Pencil, Play, Search, Trash2, Clock, Languages } from "lucide-react";
import type { SourceType, TranslationRecord } from "../types";
import { useApp } from "../state/AppContext";
import { useSession } from "../state/SessionContext";
import { useOpenInTranslator } from "../state/useOpenInTranslator";
import { getMedia } from "../data/media";
import { fmtBytes, fmtClock, fmtDateTime, fmtDuration, fmtHours, fmtRelative } from "../lib/format";
import { translationFor } from "../lib/subtitles";
import { cn } from "../utils/cn";
import { Badge, Button, EmptyState, IconButton, LangBadge, Segmented } from "../components/ui/primitives";
import { Modal } from "../components/ui/Modal";
import { Select } from "../components/ui/Popover";
import { ExportMenu, FORMAT_INFO } from "../components/translation/ExportMenu";
import { langName } from "../data/languages";

type Status = "all" | TranslationRecord["status"];
type SourceF = "all" | SourceType;
type Sort = "newest" | "oldest" | "longest" | "title";

const STATUS_TONE: Record<TranslationRecord["status"], { tone: "ok" | "neutral" | "danger"; label: string }> = {
  completed: { tone: "ok", label: "Completed" },
  stopped: { tone: "neutral", label: "Stopped early" },
  failed: { tone: "danger", label: "Failed" },
};

const SOURCE_LABEL: Record<SourceType, string> = { local: "Local video", browser: "Browser", online: "Online" };

export function TranslationHistoryPage() {
  const app = useApp();
  const session = useSession();
  const openInTranslator = useOpenInTranslator();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [source, setSource] = useState<SourceF>("all");
  const [pair, setPair] = useState<string>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [transcriptFor, setTranscriptFor] = useState<TranslationRecord | null>(null);

  const pairs = useMemo(() => Array.from(new Set(app.records.map((r) => `${r.sourceLang}-${r.targetLang}`))), [app.records]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return app.records
      .filter((r) => {
        if (q && !(r.title.toLowerCase().includes(q) || r.origin.toLowerCase().includes(q))) return false;
        if (status !== "all" && r.status !== status) return false;
        if (source !== "all" && r.sourceType !== source) return false;
        if (pair !== "all" && `${r.sourceLang}-${r.targetLang}` !== pair) return false;
        return true;
      })
      .sort((a, b) => {
        if (sort === "oldest") return new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime();
        if (sort === "longest") return b.activeSeconds - a.activeSeconds;
        if (sort === "title") return a.title.localeCompare(b.title);
        return new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime();
      });
  }, [app.records, query, status, source, pair, sort]);

  const completed = app.records.filter((r) => r.status === "completed").length;
  const totalSec = app.records.reduce((s, r) => s + r.activeSeconds, 0);
  const cuesFor = (mediaId: string) => app.drafts[mediaId] ?? getMedia(mediaId)?.cues ?? [];

  const reopen = async (r: TranslationRecord) => {
    const m = getMedia(r.mediaId);
    if (!m) return app.toast("This video is no longer in the library.", "warning");
    const ok = await openInTranslator(m, { type: r.sourceType, origin: r.origin });
    if (ok) session.updateConfig({ originalLang: r.sourceLang, targetLang: r.targetLang });
  };

  const editSubs = (r: TranslationRecord) => {
    app.setEditorMediaId(r.mediaId);
    app.navigate("editor");
  };

  const remove = async (r: TranslationRecord) => {
    const ok = await app.confirm({
      title: "Delete this translation record?",
      message: `"${r.title}" will be removed from history. Subtitle files you already exported are not affected.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    app.deleteRecord(r.id);
    app.toast("Translation removed from history", "info");
  };

  const clearAll = async () => {
    const ok = await app.confirm({
      title: "Clear all translation history?",
      message: `All ${app.records.length} saved translation sessions will be deleted. This can't be undone.`,
      confirmLabel: "Clear history",
      danger: true,
    });
    if (ok) {
      app.clearRecords();
      app.toast("Translation history cleared", "info");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Summary */}
      <div className="grid shrink-0 grid-cols-2 gap-3 border-b border-stroke px-4 py-3 md:grid-cols-4">
        {[
          { label: "Saved sessions", value: String(app.records.length) },
          { label: "Completed", value: String(completed) },
          { label: "Total translation time", value: fmtHours(totalSec) },
          { label: "Language pairs", value: String(pairs.length) },
        ].map((s) => (
          <div key={s.label} className="flex items-baseline justify-between gap-3 rounded-lg bg-well/60 px-3 py-2">
            <span className="text-[11.5px] text-ink-3">{s.label}</span>
            <span className="mono text-[15px] font-semibold text-ink">{s.value}</span>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-stroke px-4 py-2.5">
        <div className="flex h-8 w-64 items-center gap-2 rounded-lg border border-stroke bg-well px-2.5 focus-within:border-accent/60">
          <Search className="size-3.5 text-ink-3" strokeWidth={2} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search history…" aria-label="Search history" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-3" />
        </div>
        <Segmented<Status>
          size="sm"
          ariaLabel="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: "All" },
            { value: "completed", label: "Completed" },
            { value: "stopped", label: "Stopped" },
            { value: "failed", label: "Failed" },
          ]}
        />
        <Select
          label="Source"
          size="sm"
          width={140}
          value={source}
          onChange={setSource}
          options={[
            { value: "all", label: "All sources" },
            { value: "local", label: "Local videos" },
            { value: "browser", label: "Browser" },
            { value: "online", label: "Online streaming" },
          ]}
        />
        <Select
          label="Language pair"
          size="sm"
          width={160}
          value={pair}
          onChange={setPair}
          icon={Languages}
          options={[{ value: "all", label: "All language pairs" }, ...pairs.map((p) => {
            const [s, t] = p.split("-");
            return { value: p, label: `${langName(s as never)} → ${langName(t as never)}` };
          })]}
        />
        <Select
          label="Sort"
          size="sm"
          width={130}
          value={sort}
          onChange={setSort}
          options={[
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
            { value: "longest", label: "Longest session" },
            { value: "title", label: "Title A–Z" },
          ]}
        />
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[11.5px] text-ink-3">{rows.length} of {app.records.length}</span>
          <Button size="sm" variant="danger" icon={Trash2} disabled={app.records.length === 0} onClick={clearAll}>
            Clear all
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {app.records.length === 0 ? (
          <EmptyState
            icon={History}
            title="No translation history yet"
            description="Each translation session you run is saved here with its subtitles, so you can reopen, review or export it later."
            action={
              <Button variant="primary" icon={Play} onClick={() => app.navigate("translator")}>
                Open Live Translator
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState icon={Search} title="Nothing matches these filters" description="Try another status, source or language pair." action={<Button variant="secondary" onClick={() => { setQuery(""); setStatus("all"); setSource("all"); setPair("all"); }}>Reset filters</Button>} />
        ) : (
          <div className="min-w-[1040px] overflow-hidden rounded-xl border border-stroke bg-panel">
            <div className="grid grid-cols-[minmax(0,1.5fr)_120px_140px_100px_120px_minmax(0,1fr)_230px] gap-3 border-b border-stroke bg-mica/70 px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">
              <span>Video</span>
              <span>Languages</span>
              <span>Date</span>
              <span>Duration</span>
              <span>Status</span>
              <span>Subtitles</span>
              <span className="text-right">Actions</span>
            </div>
            <ul className="divide-y divide-stroke/60">
              {rows.map((r) => {
                const media = getMedia(r.mediaId);
                const st = STATUS_TONE[r.status];
                return (
                  <li key={r.id} className="group/hist grid grid-cols-[minmax(0,1.5fr)_120px_140px_100px_120px_minmax(0,1fr)_230px] items-center gap-3 px-3 py-2.5 transition-colors hover:bg-hover/50">
                    <div className="flex min-w-0 items-center gap-3">
                      <img src={r.thumbnail} alt="" className="aspect-video w-20 shrink-0 rounded-md object-cover" />
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-ink">{r.title}</p>
                        <p className="truncate text-[11px] text-ink-3">
                          {SOURCE_LABEL[r.sourceType]} · {r.origin}
                        </p>
                      </div>
                    </div>
                    <span className="flex items-center gap-1.5">
                      <LangBadge code={r.sourceLang} />
                      <ArrowRight className="size-3 text-ink-3" />
                      <LangBadge code={r.targetLang} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[12px] text-ink-2">{fmtDateTime(r.startedAt)}</span>
                      <span className="text-[10.5px] text-ink-3">{fmtRelative(r.startedAt)}</span>
                    </span>
                    <span className="mono text-[12px] text-ink-2">
                      {fmtDuration(r.activeSeconds)}
                      <span className="block text-[10px] text-ink-3">of {fmtClock(r.mediaDurationSec)}</span>
                    </span>
                    <span className="flex flex-col items-start gap-1">
                      <Badge tone={st.tone} dot>{st.label}</Badge>
                      <span className="text-[10.5px] text-ink-3">{r.cueCount} segments</span>
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      {r.cueCount > 0 ? <Badge tone="accent">Subtitles ready</Badge> : <span className="text-[11.5px] text-ink-3">No subtitles</span>}
                      {r.exports.map((f) => (
                        <span key={f} className="mono rounded bg-raised px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-2 ring-1 ring-inset ring-stroke">
                          {f}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center justify-end gap-0.5">
                      <IconButton icon={Play} label="Reopen in Live Translator" size="sm" onClick={() => void reopen(r)} />
                      <IconButton icon={FileText} label="View transcript" size="sm" onClick={() => setTranscriptFor(r)} disabled={r.cueCount === 0} />
                      <IconButton icon={Pencil} label="Edit subtitles" size="sm" onClick={() => editSubs(r)} disabled={!media} />
                      {media && (
                        <ExportMenu
                          cues={cuesFor(r.mediaId)}
                          title={r.title}
                          target={r.targetLang}
                          content="dual"
                          recordId={r.id}
                          label=""
                          size="xs"
                          variant="ghost"
                          className="px-1.5"
                          disabled={r.cueCount === 0}
                        />
                      )}
                      <IconButton icon={Trash2} label="Delete from history" size="sm" variant="danger" onClick={() => void remove(r)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-3">
          <Clock className="size-3" /> Retention: translations {app.prefs.translation.translationRetention === "forever" ? "kept forever" : `kept ${app.prefs.translation.translationRetention}`} · transcripts {app.prefs.translation.transcriptRetention === "never" ? "not stored" : `kept ${app.prefs.translation.transcriptRetention}`} (Settings → Translation)
        </p>
      </div>

      <TranscriptModal record={transcriptFor} onClose={() => setTranscriptFor(null)} />
    </div>
  );
}

function TranscriptModal({ record, onClose }: { record: TranslationRecord | null; onClose: () => void }) {
  const app = useApp();
  if (!record) return <Modal open={false} onClose={onClose} title="" children={null} />;
  const media = getMedia(record.mediaId);
  const cues = app.drafts[record.mediaId] ?? media?.cues ?? [];
  return (
    <Modal
      open
      variant="drawer"
      onClose={onClose}
      title="Transcript"
      subtitle={`${record.title} · ${record.sourceLang.toUpperCase()} → ${record.targetLang.toUpperCase()} · ${fmtBytes(record.mediaDurationSec * 1024)} session`}
      footer={
        <>
          <Button variant="ghost" icon={Pencil} onClick={() => { onClose(); app.setEditorMediaId(record.mediaId); app.navigate("editor"); }}>
            Edit subtitles
          </Button>
          {media && (
            <ExportMenu cues={cues} title={record.title} target={record.targetLang} content="dual" recordId={record.id} label="Export" variant="primary" />
          )}
        </>
      }
      bodyClassName="space-y-2.5 p-4"
    >
      {cues.map((c, i) => (
        <div key={c.id} className="rounded-lg border border-stroke bg-panel p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="mono text-[10.5px] text-ink-3">
              #{i + 1} · {fmtClock(c.start)} – {fmtClock(c.end)}
            </span>
            <Download className="size-3 text-ink-3 opacity-0" />
          </div>
          <p className="text-[13px] text-sub-original">{c.original}</p>
          <p className="mt-1 text-[12.5px] text-sub-translated">{translationFor(c, record.targetLang).text}</p>
        </div>
      ))}
      <p className="pt-1 text-[11px] text-ink-3">
        Exports include {Object.keys(FORMAT_INFO).length} formats: SRT, VTT and ASS. Translated lines use the {langName(record.targetLang)} track.
      </p>
    </Modal>
  );
}

export { cn };

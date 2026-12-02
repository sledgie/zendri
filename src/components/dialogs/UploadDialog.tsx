import { CheckCircle2, FolderOpen, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../../state/AppContext";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { ProgressBar } from "../shared/Controls";
import { FileIcon } from "../file-cards/FileIcon";
import { formatBytes, kindFromName, KB, MB, pathString } from "../../utils/format";
import { cn } from "../../utils/cn";

interface Entry {
  name: string;
  size: number;
  progress: number;
}

const SAMPLES = [
  { name: "IMG_2041.jpg", size: 3.2 * MB },
  { name: "Grocery Receipt.pdf", size: 182 * KB },
  { name: "Birthday Video.mp4", size: 148 * MB },
  { name: "Notes from Parent Night.docx", size: 64 * KB },
  { name: "Allowance Tracker.xlsx", size: 38 * KB },
];

export function UploadDialog({ initial }: { initial?: { name: string; size: number }[] }) {
  const app = useApp();
  const [entries, setEntries] = useState<Entry[]>((initial ?? []).map((e) => ({ ...e, progress: 0 })));
  const [phase, setPhase] = useState<"pick" | "uploading" | "done">("pick");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dest = pathString(app.files, app.currentFolderId);

  useEffect(() => {
    if (phase !== "uploading") return;
    const t = setInterval(() => {
      setEntries((es) => {
        const next = es.map((e) => ({ ...e, progress: Math.min(100, e.progress + 6 + Math.random() * 14) }));
        if (next.every((e) => e.progress >= 100)) setPhase("done");
        return next;
      });
    }, 160);
    return () => clearInterval(t);
  }, [phase]);

  const add = (list: { name: string; size: number }[]) => setEntries((es) => [...es, ...list.map((e) => ({ ...e, progress: 0 }))]);
  const total = entries.reduce((a, e) => a + e.size, 0);
  const overall = entries.length ? entries.reduce((a, e) => a + e.progress, 0) / entries.length : 0;

  return (
    <Modal
      title="Upload files"
      subtitle={`To ${dest}`}
      icon={UploadCloud}
      onClose={app.closeDialog}
      width={520}
      footer={
        phase === "done" ? (
          <Button
            variant="primary"
            onClick={() => {
              app.uploadFiles(entries.map((e) => ({ name: e.name, size: Math.round(e.size) })));
              app.closeDialog();
            }}
          >
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
            <Button variant="primary" disabled={!entries.length || phase === "uploading"} onClick={() => setPhase("uploading")}>
              {phase === "uploading" ? `Uploading… ${Math.round(overall)}%` : entries.length ? `Upload ${entries.length} file${entries.length > 1 ? "s" : ""}` : "Upload"}
            </Button>
          </>
        )
      }
    >
      {phase === "pick" && (
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            add(Array.from(e.dataTransfer.files).map((f) => ({ name: f.name, size: f.size })));
          }}
          className={cn("flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-all", over ? "border-brand bg-brand-soft" : "border-line-strong bg-subtle/60")}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <UploadCloud size={24} />
          </span>
          <p className="mt-3 text-[14px] font-semibold text-ink">Drag files here to upload</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">or pick them from your computer</p>
          <div className="mt-4 flex gap-2">
            <Button variant="primary" size="sm" icon={FolderOpen} onClick={() => input.current?.click()}>Browse files</Button>
            <Button size="sm" onClick={() => add(SAMPLES.filter((s) => !entries.some((e) => e.name === s.name)).slice(0, 3))}>Add sample files</Button>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              add(Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size })));
              e.target.value = "";
            }}
          />
        </div>
      )}

      {phase === "uploading" && <ProgressBar value={overall / 100} className="mb-3" />}
      {phase === "done" && (
        <div className="anim-pop mb-3 flex items-center gap-2 rounded-xl bg-ok-soft px-3.5 py-2.5 text-[13px] font-medium text-ok">
          <CheckCircle2 size={17} /> All {entries.length} files uploaded successfully
        </div>
      )}

      {entries.length > 0 && (
        <>
          <div className={cn("mb-1.5 flex items-center justify-between text-[12px] text-ink-3", phase === "pick" && "mt-4")}>
            <span>{entries.length} file{entries.length > 1 ? "s" : ""} · {formatBytes(total)}</span>
          </div>
          <ul className="max-h-[210px] space-y-1 overflow-y-auto">
            {entries.map((e) => (
              <li key={e.name} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
                <FileIcon kind={kindFromName(e.name)} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink">{e.name}</p>
                  {phase === "pick" ? (
                    <p className="text-[12px] text-ink-3">{formatBytes(e.size)}</p>
                  ) : (
                    <ProgressBar value={e.progress / 100} className="mt-1.5 h-1.5" color={e.progress >= 100 ? "var(--c-ok)" : undefined} />
                  )}
                </div>
                {phase === "pick" ? (
                  <button onClick={() => setEntries(entries.filter((x) => x !== e))} className="text-ink-3 hover:text-danger" aria-label="Remove">
                    <X size={16} />
                  </button>
                ) : e.progress >= 100 ? (
                  <CheckCircle2 size={17} className="text-ok" />
                ) : (
                  <span className="w-9 text-right text-[12px] text-ink-2 tabular-nums">{Math.round(e.progress)}%</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

import { AlertCircle, CheckCircle2, FolderOpen, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../../state/AppContext";
import { useFamily } from "../../state/FamilyContext";
import { supabase } from "../../lib/supabase";
import { uploadFile } from "../../lib/agent";
import { toFileItem } from "../../lib/files";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { ProgressBar } from "../shared/Controls";
import { FileIcon } from "../file-cards/FileIcon";
import { formatBytes, kindFromName, pathString } from "../../utils/format";
import { errorMessage } from "../../utils/errorMessage";
import { cn } from "../../utils/cn";

interface Entry {
  key: number;
  file: File;
  progress: number; // 0–1
  status: "queued" | "uploading" | "done" | "error";
  error?: string;
}

let nextKey = 1;
const toEntries = (files: File[]): Entry[] => files.map((file) => ({ key: nextKey++, file, progress: 0, status: "queued" }));

export function UploadDialog({ initial }: { initial?: File[] }) {
  const app = useApp();
  const { reloadStorage } = useFamily();
  const [entries, setEntries] = useState<Entry[]>(() => toEntries(initial ?? []));
  const [phase, setPhase] = useState<"pick" | "uploading" | "done">("pick");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  // Where the files go is fixed when the dialog opens.
  const [destId] = useState(app.currentFolderId);
  const dest = pathString(app.files, destId);

  // Closing the dialog mid-upload cancels it.
  useEffect(() => () => abort.current?.abort(), []);

  const add = (files: File[]) => setEntries((es) => [...es, ...toEntries(files)]);
  const patch = (key: number, p: Partial<Entry>) => setEntries((es) => es.map((e) => (e.key === key ? { ...e, ...p } : e)));
  const totalBytes = entries.reduce((a, e) => a + e.file.size, 0);
  const sentBytes = entries.reduce((a, e) => a + e.file.size * (e.status === "done" ? 1 : e.progress), 0);
  const overall = totalBytes ? sentBytes / totalBytes : entries.length && entries.every((e) => e.status === "done") ? 1 : 0;
  const succeeded = entries.filter((e) => e.status === "done").length;
  const failed = entries.filter((e) => e.status === "error").length;

  const start = async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return app.toast("You're signed out. Please sign in again.", "error");
    const token = data.session.access_token;
    const controller = new AbortController();
    abort.current = controller;
    setPhase("uploading");

    const uploaded = [];
    // One at a time: keeps the home connection responsive and progress easy to follow.
    for (const e of entries) {
      if (controller.signal.aborted) break;
      if (e.status === "done") continue;
      patch(e.key, { status: "uploading", progress: 0, error: undefined });
      try {
        const row = await uploadFile(token, e.file, destId, (progress) => patch(e.key, { progress }), controller.signal);
        uploaded.push(toFileItem(row));
        patch(e.key, { status: "done", progress: 1 });
      } catch (err) {
        if (controller.signal.aborted) {
          patch(e.key, { status: "queued", progress: 0 });
          break;
        }
        patch(e.key, { status: "error", error: errorMessage(err, "Upload failed") });
      }
    }

    app.addFiles(uploaded);
    reloadStorage();
    if (uploaded.length) app.toast(`Uploaded ${uploaded.length} file${uploaded.length > 1 ? "s" : ""} to ${dest}`);
    abort.current = null;
    setPhase(controller.signal.aborted ? "pick" : "done");
  };

  const cancel = () => {
    if (phase === "uploading") abort.current?.abort();
    else app.closeDialog();
  };

  const retryFailed = () => {
    setEntries((es) => es.map((e) => (e.status === "error" ? { ...e, status: "queued", progress: 0, error: undefined } : e)));
    setPhase("pick");
  };

  return (
    <Modal
      title="Upload files"
      subtitle={`To ${dest}`}
      icon={UploadCloud}
      onClose={app.closeDialog}
      width={520}
      footer={
        phase === "done" ? (
          <>
            {failed > 0 && <Button variant="ghost" onClick={retryFailed}>Retry failed</Button>}
            <Button variant="primary" onClick={app.closeDialog}>Done</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={cancel}>{phase === "uploading" ? "Stop" : "Cancel"}</Button>
            <Button variant="primary" disabled={!entries.some((e) => e.status !== "done") || phase === "uploading"} onClick={() => void start()}>
              {phase === "uploading"
                ? `Uploading… ${Math.round(overall * 100)}%`
                : entries.length
                  ? `Upload ${entries.filter((e) => e.status !== "done").length} file${entries.length > 1 ? "s" : ""}`
                  : "Upload"}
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
            add(Array.from(e.dataTransfer.files));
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
          </div>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              add(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
      )}

      {phase !== "pick" && <ProgressBar value={overall} className="mb-3" />}
      {phase === "done" && (
        <div className={cn("anim-pop mb-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[13px] font-medium", failed ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")}>
          {failed ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
          {failed
            ? `${succeeded} uploaded, ${failed} failed`
            : `All ${succeeded} file${succeeded > 1 ? "s" : ""} uploaded to your home drive`}
        </div>
      )}

      {entries.length > 0 && (
        <>
          <div className={cn("mb-1.5 flex items-center justify-between text-[12px] text-ink-3", phase === "pick" && "mt-4")}>
            <span>{entries.length} file{entries.length > 1 ? "s" : ""} · {formatBytes(totalBytes)}</span>
          </div>
          <ul className="max-h-[210px] space-y-1 overflow-y-auto">
            {entries.map((e) => (
              <li key={e.key} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
                <FileIcon kind={kindFromName(e.file.name)} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink">{e.file.name}</p>
                  {e.status === "error" ? (
                    <p className="truncate text-[12px] text-danger">{e.error}</p>
                  ) : e.status === "uploading" || (phase !== "pick" && e.status === "done") ? (
                    <ProgressBar value={e.progress} className="mt-1.5 h-1.5" color={e.status === "done" ? "var(--c-ok)" : undefined} />
                  ) : (
                    <p className="text-[12px] text-ink-3">{formatBytes(e.file.size)}</p>
                  )}
                </div>
                {e.status === "done" ? (
                  <CheckCircle2 size={17} className="text-ok" />
                ) : e.status === "error" ? (
                  <AlertCircle size={17} className="text-danger" />
                ) : e.status === "uploading" ? (
                  <span className="w-9 text-right text-[12px] text-ink-2 tabular-nums">{Math.round(e.progress * 100)}%</span>
                ) : phase === "pick" ? (
                  <button onClick={() => setEntries(entries.filter((x) => x !== e))} className="text-ink-3 hover:text-danger" aria-label={`Remove ${e.file.name}`}>
                    <X size={16} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

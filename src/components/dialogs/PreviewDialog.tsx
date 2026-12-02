import { Download, Maximize2, Play, Share2, Star, X } from "lucide-react";
import { useEffect } from "react";
import { useApp } from "../../state/AppContext";
import type { FileItem } from "../../types";
import { FileIcon } from "../file-cards/FileIcon";
import { Button, IconButton } from "../shared/Button";
import { memberById } from "../../data/members";
import { formatBytes, formatModified, KIND_COLOR, KIND_LABEL } from "../../utils/format";

function Lines({ n, w = [100, 92, 96, 70, 88, 60] }: { n: number; w?: number[] }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="h-2 rounded-full bg-[#e6ebf3]" style={{ width: `${w[i % w.length]}%` }} />
      ))}
    </div>
  );
}

function Body({ file }: { file: FileItem }) {
  const color = KIND_COLOR[file.kind];
  if ((file.kind === "image" || file.kind === "video") && file.image) {
    return (
      <div className="relative flex h-full items-center justify-center bg-[#0d1220] p-4">
        <img src={file.image.replace(/h=\d+&w=\d+/, "h=900&w=1400")} alt={file.name} className="max-h-full max-w-full rounded-lg object-contain shadow-pop" />
        {file.kind === "video" && (
          <>
            <span className="absolute flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-pop">
              <Play size={26} fill="currentColor" className="ml-1" />
            </span>
            <div className="absolute inset-x-8 bottom-6 flex items-center gap-3 rounded-full bg-black/55 px-4 py-2 text-xs text-white backdrop-blur">
              <Play size={14} fill="currentColor" /> 0:00
              <div className="h-1 flex-1 rounded-full bg-white/30"><div className="h-full w-1/5 rounded-full bg-white" /></div>
              2:14
            </div>
          </>
        )}
      </div>
    );
  }
  if (file.kind === "xlsx") {
    return (
      <div className="flex h-full justify-center overflow-auto bg-subtle p-6">
        <div className="h-fit w-full max-w-[640px] overflow-hidden rounded-lg border border-line bg-white shadow-card">
          <div className="grid grid-cols-4 text-[11px] font-semibold text-slate-500">
            {["Category", "Planned", "Actual", "Left"].map((h) => (
              <div key={h} className="border-b border-r border-slate-200 bg-slate-50 px-3 py-2 last:border-r-0">{h}</div>
            ))}
          </div>
          {["Groceries", "Utilities", "Transport", "School", "Savings", "Fun", "Health", "Other"].map((r, i) => (
            <div key={r} className="grid grid-cols-4 text-[12px] text-slate-700">
              <div className="border-b border-r border-slate-100 px-3 py-2 font-medium">{r}</div>
              {[600 + i * 40, 540 + i * 55, 60 - i * 7].map((n, j) => (
                <div key={j} className="border-b border-r border-slate-100 px-3 py-2 tabular-nums last:border-r-0">${n}</div>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (file.kind === "zip") {
    return (
      <div className="flex h-full items-center justify-center bg-subtle p-6">
        <div className="w-full max-w-[420px] rounded-xl border border-line bg-surface p-4 shadow-card">
          {["Documents/", "Photos/", "Videos/", "settings.json"].map((n) => (
            <div key={n} className="flex items-center gap-2 border-b border-line py-2 text-[13px] text-ink last:border-0">
              <FileIcon kind={n.endsWith("/") ? "folder" : "txt"} size={20} /> {n}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-full justify-center overflow-auto bg-subtle p-6">
      <div className="h-fit min-h-[420px] w-full max-w-[560px] rounded-lg border border-line bg-white p-9 shadow-lift">
        <div className="mb-1 h-1.5 w-12 rounded-full" style={{ background: color }} />
        <h3 className="mt-3 mb-5 text-[19px] font-bold text-slate-800">{file.name.replace(/\.[^.]+$/, "")}</h3>
        <Lines n={5} />
        <div className="my-6 rounded-lg p-4" style={{ background: `${color}12` }}>
          <Lines n={3} w={[90, 80, 50]} />
        </div>
        <Lines n={7} />
      </div>
    </div>
  );
}

export function PreviewDialog({ id }: { id: string }) {
  const app = useApp();
  const file = app.getFile(id);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && app.closeDialog();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [app]);
  if (!file) return null;
  return (
    <div className="anim-fade fixed inset-0 z-[80] flex items-center justify-center bg-[#0b1220]/50 p-4 backdrop-blur-sm" onMouseDown={app.closeDialog}>
      <div onMouseDown={(e) => e.stopPropagation()} className="anim-pop flex h-[min(86vh,720px)] w-full max-w-[920px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4">
          <FileIcon kind={file.kind} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-ink">{file.name}</p>
            <p className="truncate text-[12px] text-ink-2">
              {KIND_LABEL[file.kind]} · {formatBytes(file.size)} · {memberById(file.ownerId).name} · {formatModified(file.modified)}
            </p>
          </div>
          <IconButton icon={Star} label="Favorite" active={file.starred} onClick={() => app.toggleStar(file.id)} />
          <Button size="sm" icon={Share2} onClick={() => app.openDialog({ type: "share", id: file.id })}>Share</Button>
          <Button size="sm" variant="primary" icon={Download} onClick={() => app.downloadItems([file.id])}>Download</Button>
          <IconButton icon={Maximize2} label="Full screen" onClick={() => app.toast("Full screen is not part of the prototype", "info")} />
          <IconButton icon={X} label="Close" onClick={app.closeDialog} />
        </div>
        <div className="min-h-0 flex-1">
          <Body file={file} />
        </div>
      </div>
    </div>
  );
}

import { Check, Info, RotateCcw, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../state/AppContext";
import { FileIcon } from "../../components/file-cards/FileIcon";
import { Avatar } from "../../components/shared/Avatar";
import { Button, IconButton } from "../../components/shared/Button";
import { EmptyState } from "../../components/shared/EmptyState";
import { PageHeader } from "../../components/shared/SectionHeader";
import { memberName } from "../../data/members";
import { formatBytes, formatModified, KIND_LABEL, pluralize } from "../../utils/format";
import { cn } from "../../utils/cn";

const COLS = "28px minmax(220px,1fr) 220px 170px 120px 110px 92px";

export default function RecycleBinPage() {
  const app = useApp();
  const { trash } = app;
  const [sel, setSel] = useState<string[]>([]);
  const valid = sel.filter((id) => trash.some((t) => t.file.id === id));
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const all = valid.length === trash.length && trash.length > 0;
  const totalSize = trash.reduce((a, t) => a + t.file.size + t.descendants.reduce((x, d) => x + d.size, 0), 0);

  const purge = (ids: string[], label: string) =>
    app.openDialog({
      type: "confirm",
      title: `Permanently delete ${label}?`,
      message: "This can't be undone. The files will be removed from HOMEROOM for everyone in your family.",
      confirmLabel: "Delete permanently",
      danger: true,
      onConfirm: () => {
        app.purgeItems(ids);
        setSel([]);
      },
    });

  return (
    <div className="flex h-full flex-col bg-surface">
      <PageHeader
        title="Recycle Bin"
        subtitle={trash.length ? `${pluralize(trash.length, "item")} · ${formatBytes(totalSize)} · automatically deleted after 30 days` : "Deleted items will appear here"}
        icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger-soft text-danger"><Trash2 size={20} /></span>}
      >
        {valid.length > 0 ? (
          <>
            <Button icon={RotateCcw} onClick={() => { valid.forEach((id) => app.restoreItem(id)); setSel([]); }}>Restore {valid.length}</Button>
            <Button variant="danger" icon={XCircle} onClick={() => purge(valid, pluralize(valid.length, "item"))}>Delete {valid.length}</Button>
          </>
        ) : (
          <>
            <Button icon={RotateCcw} disabled={!trash.length} onClick={() => app.openDialog({ type: "confirm", title: "Restore everything?", message: `All ${trash.length} items will return to their original locations.`, confirmLabel: "Restore all", onConfirm: () => [...trash].forEach((t) => app.restoreItem(t.file.id)) })}>
              Restore all
            </Button>
            <Button variant="danger" icon={Trash2} disabled={!trash.length} onClick={() => app.openDialog({ type: "confirm", title: "Empty the Recycle Bin?", message: `${pluralize(trash.length, "item")} will be permanently deleted. This can't be undone.`, confirmLabel: "Empty Recycle Bin", danger: true, onConfirm: app.emptyTrash })}>
              Empty Recycle Bin
            </Button>
          </>
        )}
      </PageHeader>

      {trash.length > 0 && (
        <div className="mx-6 mb-3 flex items-center gap-2.5 rounded-xl bg-brand-soft px-3.5 py-2.5 text-[13px] text-brand-ink">
          <Info size={16} className="shrink-0" /> Restoring an item puts it back where it was. If its folder no longer exists, it goes to My Files.
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto px-3 pb-4">
        {trash.length === 0 ? (
          <EmptyState icon={Trash2} title="The Recycle Bin is empty" description="When you delete files or folders they wait here for 30 days, so nothing is lost by accident." action={<Button variant="primary" onClick={() => app.navigate({ page: "files" })}>Back to My Files</Button>} />
        ) : (
          <div className="min-w-[900px]">
            <div style={{ gridTemplateColumns: COLS }} className="sticky top-0 z-10 grid h-9 items-center gap-3 border-b border-line bg-surface/95 px-2 text-[12px] font-medium text-ink-2 backdrop-blur">
              <button onClick={() => setSel(all ? [] : trash.map((t) => t.file.id))} aria-label="Select all" className={cn("flex h-[18px] w-[18px] items-center justify-center rounded-md border", all ? "border-brand bg-brand text-white" : "border-line-strong")}>
                {all && <Check size={12} strokeWidth={3.5} />}
              </button>
              <span>Name</span>
              <span>Original location</span>
              <span>Date deleted</span>
              <span>Original owner</span>
              <span>Size</span>
              <span />
            </div>
            <ul className="mt-1 space-y-px">
              {trash.map((t) => {
                const f = t.file;
                const selected = valid.includes(f.id);
                const daysLeft = Math.max(1, 30 - Math.floor((Date.now() - +new Date(t.deletedAt)) / 86400000));
                return (
                  <li
                    key={f.id}
                    onClick={() => toggle(f.id)}
                    onContextMenu={(e) => e.preventDefault()}
                    style={{ gridTemplateColumns: COLS }}
                    className={cn("anim-fade group grid h-[48px] cursor-default items-center gap-3 rounded-lg border px-2 text-[13px] transition-colors", selected ? "border-brand/30 bg-brand-soft" : "border-transparent hover:bg-subtle")}
                  >
                    <span className={cn("flex h-[18px] w-[18px] items-center justify-center rounded-md border transition-all", selected ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-transparent group-hover:text-transparent")}>
                      <Check size={12} strokeWidth={3.5} />
                    </span>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileIcon kind={f.kind} size={28} />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{f.name}</p>
                        <p className="text-[11.5px] text-ink-3">{KIND_LABEL[f.kind]}{t.descendants.length > 0 && ` · ${pluralize(t.descendants.length, "item")} inside`}</p>
                      </div>
                    </div>
                    <span className="truncate text-ink-2">{t.originalPath}</span>
                    <div>
                      <p className="text-ink-2">{formatModified(t.deletedAt)}</p>
                      <p className="text-[11.5px] text-ink-3">{daysLeft} days left</p>
                    </div>
                    <span className="flex items-center gap-2 text-ink-2"><Avatar id={f.ownerId} size={20} />{memberName(f.ownerId)}</span>
                    <span className="text-ink-2">{f.kind === "folder" ? "—" : formatBytes(f.size)}</span>
                    <div className="flex justify-end gap-0.5 opacity-70 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                      <IconButton icon={RotateCcw} label="Restore" tone="brand" onClick={() => app.restoreItem(f.id)} />
                      <IconButton icon={XCircle} label="Delete permanently" tone="danger" onClick={() => purge([f.id], `“${f.name}”`)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

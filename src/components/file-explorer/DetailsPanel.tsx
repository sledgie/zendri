import { Download, ExternalLink, Info, Link2, MousePointerClick, MoreHorizontal, Share2, X } from "lucide-react";
import type { ReactNode } from "react";
import { useApp } from "../../state/AppContext";
import { FileIcon } from "../file-cards/FileIcon";
import { FileThumb } from "../file-cards/FileThumb";
import { Avatar } from "../shared/Avatar";
import { Badge } from "../shared/Controls";
import { IconButton } from "../shared/Button";
import { memberById, memberName } from "../../data/members";
import { formatBytes, formatModified, KIND_LABEL, pathString, pluralize, descendantsOf } from "../../utils/format";

export function DetailsPanel() {
  const app = useApp();
  const { selection, files, setDetailsOpen, loc } = app;
  const selected = selection.map((id) => files.find((f) => f.id === id)).filter(Boolean) as typeof files;

  return (
    <aside className="anim-slide-r flex h-full w-[316px] shrink-0 flex-col border-l border-line bg-surface max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:shadow-pop">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
          <Info size={16} className="text-ink-3" /> Details
        </div>
        <IconButton icon={X} label="Close details" size={28} iconSize={16} onClick={() => setDetailsOpen(false)} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {selected.length === 1 ? (
          <Single file={selected[0]} />
        ) : selected.length > 1 ? (
          <Multi items={selected} />
        ) : (
          <NothingSelected folderId={loc.page === "files" ? loc.folderId : undefined} />
        )}
      </div>
    </aside>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-[13px]">
      <span className="shrink-0 text-ink-3">{label}</span>
      <span className="min-w-0 text-right font-medium break-words text-ink">{children}</span>
    </div>
  );
}

function Single({ file }: { file: import("../../types").FileItem }) {
  const app = useApp();
  const { files } = app;
  const isFolder = file.kind === "folder";
  const count = isFolder ? files.filter((f) => f.parentId === file.id).length : 0;
  const total = isFolder ? descendantsOf(files, file.id).reduce((a, f) => a + f.size, 0) : file.size;
  const actions = [
    { label: "Open", icon: ExternalLink, run: () => app.openItem(file.id) },
    { label: "Share", icon: Share2, run: () => app.openDialog({ type: "share", id: file.id }) },
    { label: "Download", icon: Download, run: () => app.downloadItems([file.id]) },
    { label: "Properties", icon: Info, run: () => app.openDialog({ type: "properties", id: file.id }) },
  ];
  return (
    <div key={file.id} className="anim-fade p-4">
      <div className="group relative h-[188px] overflow-hidden rounded-2xl border border-line bg-subtle">
        <FileThumb file={file} iconSize={isFolder ? 108 : 92} />
      </div>
      <div className="mt-4">
        <h3 className="text-[15px] leading-snug font-semibold break-words text-ink">{file.name}</h3>
        <p className="mt-0.5 text-[13px] text-ink-2">
          {KIND_LABEL[file.kind]}
          {isFolder ? ` · ${pluralize(count, "item")}` : ` · ${formatBytes(file.size)}`}
        </p>
      </div>

      <div className="mt-4 grid grid-cols-5 gap-1">
        {actions.map((a) => (
          <button key={a.label} onClick={a.run} className="focus-ring flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface px-0 py-2.5 text-[10px] font-medium tracking-tight text-ink-2 transition-all hover:-translate-y-px hover:border-brand/40 hover:bg-brand-soft hover:text-brand-ink hover:shadow-card">
            <a.icon size={17} />
            {a.label}
          </button>
        ))}
        <button
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            app.openContextMenu({ clientX: r.left - 120, clientY: r.bottom + 6, preventDefault() {}, stopPropagation() {} }, [file.id]);
          }}
          className="focus-ring flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface px-0 py-2.5 text-[10px] font-medium tracking-tight text-ink-2 transition-all hover:-translate-y-px hover:border-brand/40 hover:bg-brand-soft hover:text-brand-ink hover:shadow-card"
        >
          <MoreHorizontal size={17} />
          More
        </button>
      </div>

      <Section title="Sharing">
        <div className="flex items-center justify-between">
          {file.shares.length === 0 ? <Badge>Private · only you</Badge> : <Badge tone="brand">Shared with {pluralize(file.shares.length, "person", "people")}</Badge>}
          <button onClick={() => app.openDialog({ type: "share", id: file.id })} className="text-[12.5px] font-medium text-brand hover:underline">
            Manage
          </button>
        </div>
        <ul className="mt-3 space-y-2">
          <li className="flex items-center gap-2.5 text-[13px]">
            <Avatar id={file.ownerId} size={26} status />
            <span className="flex-1 font-medium text-ink">{memberName(file.ownerId)}</span>
            <span className="text-[12px] text-ink-3">Owner</span>
          </li>
          {file.shares.map((s) => (
            <li key={s.memberId} className="flex items-center gap-2.5 text-[13px]">
              <Avatar id={s.memberId} size={26} />
              <span className="flex-1 text-ink">{memberById(s.memberId).name}</span>
              <span className="text-[12px] text-ink-3">{s.role === "edit" ? "Can edit" : "Can view"}</span>
            </li>
          ))}
        </ul>
        {file.link && file.link.enabled && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-subtle px-2.5 py-2 text-[12px] text-ink-2">
            <Link2 size={14} className="shrink-0 text-brand" />
            <span className="truncate">{file.link.url.replace("https://", "")}</span>
          </div>
        )}
      </Section>

      <Section title="Information">
        <Row label="Type">{KIND_LABEL[file.kind]}</Row>
        <Row label="Size">{formatBytes(total)}</Row>
        <Row label="Owner">{memberById(file.ownerId).fullName}</Row>
        <Row label="Modified">{formatModified(file.modified)}</Row>
        <Row label="Created">{formatModified(file.created)}</Row>
        <Row label="Location">{pathString(files, file.parentId)}</Row>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-5 border-t border-line pt-4">
      <h4 className="mb-2 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">{title}</h4>
      {children}
    </div>
  );
}

function Multi({ items }: { items: import("../../types").FileItem[] }) {
  const app = useApp();
  const total = items.reduce((a, f) => a + f.size, 0);
  const ids = items.map((i) => i.id);
  return (
    <div className="anim-fade p-4">
      <div className="relative flex h-[170px] items-center justify-center rounded-2xl border border-line bg-subtle">
        {items.slice(0, 3).map((f, i) => (
          <div key={f.id} className="absolute rounded-xl bg-surface p-3 shadow-lift" style={{ transform: `translate(${(i - 1) * 26}px, ${(i - 1) * 6}px) rotate(${(i - 1) * 7}deg)`, zIndex: i }}>
            <FileIcon kind={f.kind} size={64} />
          </div>
        ))}
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-ink">{items.length} items selected</h3>
      <p className="text-[13px] text-ink-2">{formatBytes(total)} total</p>
      <div className="mt-4 space-y-1.5">
        <button onClick={() => app.downloadItems(ids)} className="flex w-full items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[13px] font-medium text-ink hover:bg-subtle">
          <Download size={16} className="text-ink-2" /> Download as .zip
        </button>
        <button onClick={() => app.openDialog({ type: "move", ids })} className="flex w-full items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[13px] font-medium text-ink hover:bg-subtle">
          <ExternalLink size={16} className="text-ink-2" /> Move to…
        </button>
        <button onClick={() => app.openDialog({ type: "delete", ids })} className="flex w-full items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[13px] font-medium text-danger hover:bg-danger-soft">
          <X size={16} /> Delete
        </button>
      </div>
      <ul className="mt-4 space-y-1 border-t border-line pt-3">
        {items.slice(0, 8).map((f) => (
          <li key={f.id} className="flex items-center gap-2 text-[12.5px] text-ink-2">
            <FileIcon kind={f.kind} size={18} />
            <span className="truncate">{f.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NothingSelected({ folderId }: { folderId?: string | null }) {
  const { files } = useApp();
  const folder = folderId ? files.find((f) => f.id === folderId) : null;
  return (
    <div className="anim-fade flex h-full flex-col items-center px-6 pt-14 text-center">
      <div className="relative">
        <FileIcon kind="folder" size={88} shared={!!folder && folder.shares.length > 0} />
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-ink">{folder ? folder.name : folderId === null ? "My Files" : "Nothing selected"}</h3>
      {folderId !== undefined && (
        <p className="mt-0.5 text-[13px] text-ink-2">{pluralize(files.filter((f) => f.parentId === (folderId ?? null)).length, "item")}</p>
      )}
      <div className="mt-8 flex items-center gap-2 rounded-xl bg-subtle px-3.5 py-2.5 text-[12.5px] text-ink-2">
        <MousePointerClick size={15} className="text-brand" />
        Select a file or folder to see its details
      </div>
    </div>
  );
}

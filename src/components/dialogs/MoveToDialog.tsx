import { ChevronRight, FolderInput, Home } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { FileIcon } from "../file-cards/FileIcon";
import { cn } from "../../utils/cn";
import { ancestorsOf, descendantsOf, pluralize } from "../../utils/format";

export function MoveToDialog({ ids }: { ids: string[] }) {
  const app = useApp();
  const { files } = app;
  const first = files.find((f) => f.id === ids[0]);
  const [dest, setDest] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState<Set<string>>(() => new Set(ancestorsOf(files, first?.parentId ?? null).map((f) => f.id)));

  const blocked = useMemo(() => {
    const s = new Set<string>();
    ids.forEach((id) => {
      s.add(id);
      descendantsOf(files, id).forEach((d) => s.add(d.id));
    });
    return s;
  }, [ids, files]);

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const renderLevel = (parentId: string | null, depth: number) => {
    const folders = files.filter((f) => f.parentId === parentId && f.kind === "folder" && !blocked.has(f.id)).sort((a, b) => a.name.localeCompare(b.name));
    return folders.map((f) => {
      const hasKids = files.some((c) => c.parentId === f.id && c.kind === "folder" && !blocked.has(c.id));
      const isOpen = open.has(f.id);
      return (
        <div key={f.id}>
          <div
            onClick={() => setDest(f.id)}
            onDoubleClick={() => hasKids && toggle(f.id)}
            className={cn("flex h-9 cursor-default items-center gap-1.5 rounded-lg pr-2 text-[13px] transition-colors", dest === f.id ? "bg-brand-soft text-brand-ink" : "text-ink hover:bg-subtle")}
            style={{ paddingLeft: 8 + depth * 18 }}
          >
            <button
              onClick={(e) => { e.stopPropagation(); toggle(f.id); }}
              className={cn("flex h-5 w-5 items-center justify-center rounded text-ink-3 hover:bg-sunken", !hasKids && "invisible")}
              aria-label="Expand"
            >
              <ChevronRight size={14} className={cn("transition-transform", isOpen && "rotate-90")} />
            </button>
            <FileIcon kind="folder" size={22} />
            <span className="truncate font-medium">{f.name}</span>
          </div>
          {isOpen && renderLevel(f.id, depth + 1)}
        </div>
      );
    });
  };

  const destName = dest === undefined ? null : dest === null ? "My Files" : files.find((f) => f.id === dest)?.name;
  const label = ids.length === 1 && first ? `“${first.name}”` : pluralize(ids.length, "item");

  return (
    <Modal
      title="Move to…"
      subtitle={`Choose a destination for ${label}`}
      icon={FolderInput}
      onClose={app.closeDialog}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
          <Button
            variant="primary"
            disabled={dest === undefined}
            onClick={() => {
              app.moveFiles(ids, dest ?? null);
              app.closeDialog();
            }}
          >
            {destName ? `Move to ${destName}` : "Move here"}
          </Button>
        </>
      }
    >
      <div className="h-[300px] overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
        <div
          onClick={() => setDest(null)}
          className={cn("flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-semibold transition-colors", dest === null ? "bg-brand-soft text-brand-ink" : "text-ink hover:bg-subtle")}
        >
          <Home size={17} className="text-brand" /> My Files
        </div>
        {renderLevel(null, 1)}
      </div>
    </Modal>
  );
}

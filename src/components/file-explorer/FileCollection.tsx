import { ArrowDown, ArrowUp, UploadCloud } from "lucide-react";
import { Fragment, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { useApp } from "../../state/AppContext";
import type { FileItem, SortKey, SortState, ViewMode } from "../../types";
import { FileGridItem, type DndState } from "../file-cards/FileGridItem";
import { COLUMN_META, FileListRow, gridTemplate, type ColumnKey } from "../file-cards/FileListRow";
import { cn } from "../../utils/cn";

interface Props {
  items: FileItem[];
  view: ViewMode;
  columns?: ColumnKey[];
  sort?: SortState;
  onSort?: (s: SortState) => void;
  backgroundMenu?: boolean;
  acceptUploads?: boolean;
  empty?: ReactNode;
  compact?: boolean;
  groupBy?: (f: FileItem) => string;
}

const COLUMN_SORT: Record<ColumnKey, SortKey> = {
  modified: "modified",
  opened: "opened",
  type: "type",
  size: "size",
  owner: "owner",
  location: "location",
};

export function FileCollection({
  items,
  view,
  columns = ["modified", "type", "size", "owner"],
  sort,
  onSort,
  backgroundMenu,
  acceptUploads,
  empty,
  compact,
  groupBy,
}: Props) {
  const app = useApp();
  const { selection, clickItem, toggleSelected, setSelection, openItem, openContextMenu, toggleStar, dragIds, setDragIds, moveFiles, files } = app;
  const [dropId, setDropId] = useState<string | null>(null);
  const [external, setExternal] = useState(false);
  const ordered = useMemo(() => items.map((i) => i.id), [items]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    files.forEach((f) => f.parentId && m.set(f.parentId, (m.get(f.parentId) ?? 0) + 1));
    return m;
  }, [files]);

  const dndFor = (file: FileItem): DndState => ({
    dragging: dragIds.includes(file.id),
    dropTarget: dropId === file.id,
    handlers: {
      draggable: true,
      onDragStart: (e: DragEvent) => {
        const ids = selection.includes(file.id) ? selection : [file.id];
        if (!selection.includes(file.id)) setSelection([file.id]);
        e.dataTransfer.setData("text/homeroom", ids.join(","));
        e.dataTransfer.effectAllowed = "move";
        setTimeout(() => setDragIds(ids), 0);
      },
      onDragEnd: () => {
        setDragIds([]);
        setDropId(null);
      },
      onDragOver: (e: DragEvent) => {
        if (file.kind === "folder" && dragIds.length && !dragIds.includes(file.id)) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          setDropId(file.id);
        }
      },
      onDragLeave: () => setDropId((d) => (d === file.id ? null : d)),
      onDrop: (e: DragEvent) => {
        if (file.kind !== "folder" || !dragIds.length) return;
        e.preventDefault();
        e.stopPropagation();
        moveFiles(dragIds, file.id);
        setDragIds([]);
        setDropId(null);
      },
    },
  });

  const common = (f: FileItem) => ({
    file: f,
    selected: selection.includes(f.id),
    dnd: dndFor(f),
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      clickItem(e, f.id, ordered);
    },
    onDoubleClick: () => openItem(f.id),
    onContextMenu: (e: React.MouseEvent) => openContextMenu(e, [f.id]),
    onCheck: () => toggleSelected(f.id),
    onStar: () => toggleStar(f.id),
  });

  const bgHandlers = {
    onClick: (e: React.MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-file-item]")) setSelection([]);
    },
    onContextMenu: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-file-item]")) return;
      if (backgroundMenu) openContextMenu(e, []);
    },
    onDragOver: (e: DragEvent) => {
      if (acceptUploads && e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        setExternal(true);
      }
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setExternal(false);
    },
    onDrop: (e: DragEvent) => {
      if (acceptUploads && e.dataTransfer.files.length) {
        e.preventDefault();
        setExternal(false);
        const initial = Array.from(e.dataTransfer.files).map((f) => ({ name: f.name, size: f.size }));
        app.openDialog({ type: "upload", initial });
      }
    },
  };

  return (
    <div className="relative min-h-full" {...bgHandlers}>
      {items.length === 0 ? (
        empty
      ) : view === "grid" ? (
        <div className={cn("grid gap-1 p-3", compact ? "grid-cols-[repeat(auto-fill,minmax(150px,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(168px,1fr))]")}>
          {items.map((f, i) => (
            <div key={f.id} className="anim-up" style={{ animationDelay: `${Math.min(i, 12) * 18}ms` }}>
              <FileGridItem {...common(f)} childCount={f.kind === "folder" ? counts.get(f.id) ?? 0 : undefined} />
            </div>
          ))}
        </div>
      ) : (
        <div className="min-w-[760px] px-3 pb-3">
          <div
            style={{ gridTemplateColumns: gridTemplate(columns) }}
            className="sticky top-0 z-10 grid h-9 items-center gap-3 border-b border-line bg-surface/95 px-2 text-[12px] font-medium text-ink-2 backdrop-blur"
          >
            <HeaderCell label="Name" active={sort?.key === "name"} dir={sort?.dir} onClick={() => onSort?.(toggle(sort, "name"))} />
            {columns.map((c) => (
              <HeaderCell key={c} label={COLUMN_META[c].label} active={sort?.key === COLUMN_SORT[c]} dir={sort?.dir} onClick={() => onSort?.(toggle(sort, COLUMN_SORT[c]))} />
            ))}
          </div>
          <div className="mt-1 space-y-px">
            {items.map((f, i) => {
              const g = groupBy?.(f);
              const showLabel = groupBy && (i === 0 || groupBy(items[i - 1]) !== g);
              return (
                <Fragment key={f.id}>
                  {showLabel && <div className="px-2 pt-4 pb-1.5 text-[12px] font-semibold text-ink-3">{g}</div>}
                  <FileListRow {...common(f)} files={files} columns={columns} />
                </Fragment>
              );
            })}
          </div>
        </div>
      )}
      {external && (
        <div className="anim-fade pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand bg-brand-soft/90 backdrop-blur-sm">
          <UploadCloud size={40} className="text-brand" />
          <p className="mt-2 text-[15px] font-semibold text-brand-ink">Drop files to upload</p>
          <p className="text-[13px] text-ink-2">They'll be added to this folder</p>
        </div>
      )}
    </div>
  );
}

function toggle(sort: SortState | undefined, key: SortKey): SortState {
  if (sort?.key === key) return { key, dir: sort.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "modified" || key === "opened" || key === "size" ? "desc" : "asc" };
}

function HeaderCell({ label, active, dir, onClick }: { label: string; active: boolean; dir?: "asc" | "desc"; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn("flex items-center gap-1 truncate text-left transition-colors hover:text-ink", active && "text-ink")}>
      {label}
      {active && (dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </button>
  );
}

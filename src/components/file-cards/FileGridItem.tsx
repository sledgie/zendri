import { Check, Star, Users } from "lucide-react";
import type { DragEvent, MouseEvent } from "react";
import type { FileItem } from "../../types";
import { cn } from "../../utils/cn";
import { memberName } from "../../data/members";
import { formatBytes, formatRelative, pluralize } from "../../utils/format";
import { FileThumb } from "./FileThumb";

export interface DndState {
  dragging: boolean;
  dropTarget: boolean;
  handlers: {
    draggable: boolean;
    onDragStart: (e: DragEvent) => void;
    onDragEnd: () => void;
    onDragOver: (e: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (e: DragEvent) => void;
  };
}

interface Props {
  file: FileItem;
  selected: boolean;
  childCount?: number;
  dnd: DndState;
  onClick: (e: MouseEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: MouseEvent) => void;
  onCheck: () => void;
  onStar: () => void;
}

export function FileGridItem({ file, selected, childCount, dnd, onClick, onDoubleClick, onContextMenu, onCheck, onStar }: Props) {
  const isFolder = file.kind === "folder";
  return (
    <div
      data-file-item
      {...dnd.handlers}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={cn(
        "group relative cursor-default rounded-xl border p-2 transition-all duration-150",
        selected ? "border-brand/60 bg-brand-soft/70 shadow-card" : "border-transparent hover:border-line hover:bg-surface hover:shadow-card",
        dnd.dragging && "scale-[.97] opacity-40",
        dnd.dropTarget && "border-brand bg-brand-soft ring-2 ring-brand/40"
      )}
    >
      <div className={cn("relative h-[108px] overflow-hidden rounded-lg", file.image ? "" : "bg-subtle", isFolder && "bg-transparent")}>
        <FileThumb file={file} iconSize={isFolder ? 76 : 60} />
        {dnd.dropTarget && (
          <span className="absolute inset-x-0 bottom-1 mx-auto w-fit rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-lift">Move here</span>
        )}
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onCheck();
        }}
        aria-label={selected ? "Deselect" : "Select"}
        className={cn(
          "absolute top-3.5 left-3.5 flex h-5 w-5 items-center justify-center rounded-full border-2 shadow-sm transition-all",
          selected ? "border-brand bg-brand text-white" : "border-white/90 bg-black/20 text-transparent opacity-0 group-hover:opacity-100 hover:bg-black/30"
        )}
      >
        <Check size={12} strokeWidth={3.5} />
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onStar();
        }}
        aria-label="Toggle favorite"
        className={cn(
          "absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full transition-all",
          file.starred ? "bg-white/95 text-amber-500 shadow-sm" : "bg-white/80 text-ink-3 opacity-0 shadow-sm group-hover:opacity-100 hover:text-amber-500"
        )}
      >
        <Star size={13} fill={file.starred ? "currentColor" : "none"} />
      </button>
      <div className="mt-2 px-1 pb-0.5">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-[13px] font-medium text-ink" title={file.name}>
            {file.name}
          </p>
          {file.shares.length > 0 && !isFolder && <Users size={12} className="shrink-0 text-ink-3" />}
        </div>
        <p className="mt-0.5 truncate text-[11.5px] text-ink-2">
          {memberName(file.ownerId)} · {isFolder ? (childCount !== undefined ? pluralize(childCount, "item") : "Folder") : formatBytes(file.size)}
        </p>
        <p className="truncate text-[11.5px] text-ink-3">Modified {formatRelative(file.modified)}</p>
      </div>
    </div>
  );
}

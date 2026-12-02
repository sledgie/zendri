import { Check, Star, Users } from "lucide-react";
import type { MouseEvent } from "react";
import type { FileItem } from "../../types";
import { cn } from "../../utils/cn";
import { memberName } from "../../data/members";
import { Avatar } from "../shared/Avatar";
import { formatBytes, formatModified, KIND_LABEL, pathString } from "../../utils/format";
import { FileIcon } from "./FileIcon";
import type { DndState } from "./FileGridItem";

export type ColumnKey = "modified" | "opened" | "type" | "size" | "owner" | "location";

export const COLUMN_META: Record<ColumnKey, { label: string; width: string }> = {
  modified: { label: "Date modified", width: "168px" },
  opened: { label: "Last opened", width: "168px" },
  type: { label: "Type", width: "140px" },
  size: { label: "Size", width: "84px" },
  owner: { label: "Owner", width: "116px" },
  location: { label: "Location", width: "200px" },
};

export const gridTemplate = (cols: ColumnKey[]) => `minmax(240px,1fr) ${cols.map((c) => COLUMN_META[c].width).join(" ")}`;

interface Props {
  file: FileItem;
  files: FileItem[];
  columns: ColumnKey[];
  selected: boolean;
  dnd: DndState;
  onClick: (e: MouseEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: MouseEvent) => void;
  onCheck: () => void;
  onStar: () => void;
}

export function FileListRow({ file, files, columns, selected, dnd, onClick, onDoubleClick, onContextMenu, onCheck, onStar }: Props) {
  const cell = (c: ColumnKey) => {
    switch (c) {
      case "modified":
        return <span className="truncate text-ink-2">{formatModified(file.modified)}</span>;
      case "opened":
        return <span className="truncate text-ink-2">{formatModified(file.lastOpened ?? file.modified)}</span>;
      case "type":
        return <span className="truncate text-ink-2">{KIND_LABEL[file.kind]}</span>;
      case "size":
        return <span className="truncate text-ink-2">{file.kind === "folder" ? "" : formatBytes(file.size)}</span>;
      case "owner":
        return (
          <span className="flex items-center gap-2 truncate text-ink-2">
            <Avatar id={file.ownerId} size={20} />
            {memberName(file.ownerId)}
          </span>
        );
      case "location":
        return <span className="truncate text-ink-2">{pathString(files, file.parentId)}</span>;
    }
  };
  return (
    <div
      data-file-item
      {...dnd.handlers}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      style={{ gridTemplateColumns: gridTemplate(columns) }}
      className={cn(
        "group grid h-[42px] cursor-default items-center gap-3 rounded-lg border px-2 text-[13px] transition-colors duration-100",
        selected ? "border-brand/30 bg-brand-soft" : "border-transparent hover:bg-subtle",
        dnd.dragging && "opacity-40",
        dnd.dropTarget && "border-brand bg-brand-soft ring-2 ring-brand/40"
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onCheck();
          }}
          aria-label="Select"
          className={cn(
            "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition-all",
            selected ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-transparent opacity-0 group-hover:opacity-100"
          )}
        >
          <Check size={12} strokeWidth={3.5} />
        </button>
        <FileIcon kind={file.kind} size={26} shared={file.kind === "folder" && file.shares.length > 0} className="shrink-0" />
        <span className="truncate font-medium text-ink" title={file.name}>
          {file.name}
        </span>
        {file.shares.length > 0 && file.kind !== "folder" && <Users size={13} className="shrink-0 text-ink-3" />}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onStar();
          }}
          aria-label="Toggle favorite"
          className={cn("shrink-0 transition-opacity", file.starred ? "text-amber-500" : "text-ink-3 opacity-0 group-hover:opacity-100 hover:text-amber-500")}
        >
          <Star size={14} fill={file.starred ? "currentColor" : "none"} />
        </button>
      </div>
      {columns.map((c) => (
        <div key={c} className="min-w-0">
          {cell(c)}
        </div>
      ))}
    </div>
  );
}

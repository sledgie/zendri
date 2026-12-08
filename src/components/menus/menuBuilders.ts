import {
  ArrowDownAZ,
  ArrowUpAZ,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  FilePen,
  FolderInput,
  FolderPlus,
  Info,
  LayoutGrid,
  List,
  Pencil,
  RefreshCw,
  Share2,
  Star,
  StarOff,
  Trash2,
  Upload,
  Images,
  FilePlus2,
  type LucideIcon,
} from "lucide-react";
import type { MenuEntry } from "./MenuList";
import type { SortKey, SortState, ViewMode } from "../../types";

type A = ReturnType<typeof import("../../state/AppContext").useApp>;

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "modified", label: "Date modified" },
  { key: "type", label: "Type" },
  { key: "size", label: "Size" },
  { key: "owner", label: "Owner" },
];

export function sortEntries(sort: SortState, setSort: (s: SortState) => void): MenuEntry[] {
  return [
    ...SORT_OPTIONS.map((o) => ({
      label: o.label,
      checked: sort.key === o.key,
      onSelect: () => setSort({ ...sort, key: o.key }),
    })),
    "divider" as const,
    { label: "Ascending", icon: ArrowUpAZ as LucideIcon, checked: sort.dir === "asc", onSelect: () => setSort({ ...sort, dir: "asc" }) },
    { label: "Descending", icon: ArrowDownAZ as LucideIcon, checked: sort.dir === "desc", onSelect: () => setSort({ ...sort, dir: "desc" }) },
  ];
}

export function itemEntries(app: A, ids: string[]): MenuEntry[] {
  const files = ids.map((id) => app.getFile(id)).filter(Boolean) as NonNullable<ReturnType<A["getFile"]>>[];
  if (!files.length) return [];
  const single = files.length === 1 ? files[0] : null;
  const allStarred = files.every((f) => f.starred);
  const entries: MenuEntry[] = [];
  if (single) {
    entries.push({ label: single.kind === "folder" ? "Open folder" : "Open", icon: ExternalLink, shortcut: "Enter", onSelect: () => app.openItem(single.id) });
    if (single.kind === "pdf") entries.push({ label: "Edit PDF", icon: FilePen, onSelect: () => app.openDialog({ type: "editPdf", id: single.id }) });
  }
  entries.push(
    { label: single ? (single.kind === "folder" ? "Share folder…" : "Share…") : "Share…", icon: Share2, onSelect: () => app.openDialog({ type: "share", id: files[0].id }), disabled: !single },
    { label: "Download", icon: Download, onSelect: () => app.downloadItems(ids) },
    "divider",
    { label: "Copy", icon: Copy, shortcut: "Ctrl+C", onSelect: () => app.copyToClipboard(ids, "copy") },
    { label: "Move to…", icon: FolderInput, shortcut: "Ctrl+X", onSelect: () => app.openDialog({ type: "move", ids }) },
    { label: "Rename", icon: Pencil, shortcut: "F2", disabled: !single, onSelect: () => single && app.openDialog({ type: "rename", id: single.id }) },
    { label: allStarred ? "Remove from Favorites" : "Add to Favorites", icon: allStarred ? StarOff : Star, onSelect: () => files.forEach((f) => (allStarred || !f.starred) && app.toggleStar(f.id)) },
    "divider",
    { label: "Delete", icon: Trash2, shortcut: "Del", danger: true, onSelect: () => app.openDialog({ type: "delete", ids }) },
    "divider",
    { label: "Properties", icon: Info, shortcut: "Alt+Enter", disabled: !single, onSelect: () => single && app.openDialog({ type: "properties", id: single.id }) }
  );
  return entries;
}

export function backgroundEntries(app: A): MenuEntry[] {
  const view = (v: ViewMode) => app.setViewMode(v);
  return [
    { label: "View", icon: LayoutGrid, children: [
      { label: "Grid view", icon: LayoutGrid, checked: app.viewMode === "grid", onSelect: () => view("grid") },
      { label: "List view", icon: List, checked: app.viewMode === "list", onSelect: () => view("list") },
    ] },
    { label: "Sort by", icon: ArrowDownAZ, children: sortEntries(app.sort, app.setSort) },
    { label: "Refresh", icon: RefreshCw, shortcut: "F5", onSelect: () => app.toast("Everything is up to date", "info") },
    "divider",
    { label: "Paste", icon: Clipboard, shortcut: "Ctrl+V", disabled: !app.clipboard, onSelect: () => app.paste() },
    "divider",
    { label: "New folder", icon: FolderPlus, onSelect: () => app.openDialog({ type: "newFolder" }) },
    { label: "New document", icon: FilePlus2, onSelect: () => app.createFile("docx") },
    { label: "Upload files…", icon: Upload, onSelect: () => app.openDialog({ type: "upload" }) },
    { label: "Import from Google Photos…", icon: Images, onSelect: () => app.openDialog({ type: "googleImport" }) },
  ];
}

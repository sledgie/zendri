import type { FileItem, FileKind, SortState, TypeCategory } from "../types";

export const KB = 1024;
export const MB = KB * 1024;
export const GB = MB * 1024;
export const TB = GB * 1024;
export const HOUR = 3600e3;
export const DAY = 24 * HOUR;

export function formatBytes(n: number): string {
  if (n <= 0) return "0 KB";
  if (n < KB) return `${n} B`;
  if (n < MB) return `${Math.max(1, Math.round(n / KB)).toLocaleString()} KB`;
  if (n < GB) return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
  if (n < TB) return `${(n / GB).toFixed(n < 10 * GB ? 2 : 1)} GB`;
  return `${(n / TB).toFixed(2)} TB`;
}

function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

export function formatTime(d: Date) {
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function formatModified(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return `Today, ${formatTime(d)}`;
  const y = new Date(now.getTime() - DAY);
  if (sameDay(d, y)) return `Yesterday, ${formatTime(d)}`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + ", " + formatTime(d);
}

export function formatDateLong(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 30) return `${Math.round(d / 7)} week${Math.round(d / 7) > 1 ? "s" : ""} ago`;
  if (d < 365) return `${Math.round(d / 30)} month${Math.round(d / 30) > 1 ? "s" : ""} ago`;
  return `${Math.round(d / 365)} year ago`;
}

export function dateGroup(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / DAY;
  const d = new Date(iso);
  if (sameDay(d, new Date())) return "Today";
  if (diff < 2) return "Yesterday";
  if (diff < 7) return "Earlier this week";
  if (diff < 14) return "Last week";
  if (diff < 31) return "Earlier this month";
  return "Older";
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export const KIND_LABEL: Record<FileKind, string> = {
  folder: "File folder",
  pdf: "PDF document",
  xlsx: "Spreadsheet",
  docx: "Document",
  pptx: "Presentation",
  txt: "Text document",
  image: "Image",
  video: "Video",
  zip: "Compressed archive",
};

export const KIND_COLOR: Record<FileKind, string> = {
  folder: "#f5b335",
  pdf: "#e5484d",
  xlsx: "#1f9d55",
  docx: "#2f6fed",
  pptx: "#ee7d25",
  txt: "#6b7686",
  image: "#14a3a8",
  video: "#7c4dff",
  zip: "#8b5cf6",
};

export function category(kind: FileKind): TypeCategory {
  switch (kind) {
    case "folder":
      return "folder";
    case "pdf":
      return "pdf";
    case "xlsx":
      return "spreadsheet";
    case "image":
      return "image";
    case "video":
      return "video";
    case "zip":
      return "archive";
    default:
      return "document";
  }
}

export const TYPE_FILTERS: { id: TypeCategory | "all"; label: string }[] = [
  { id: "all", label: "All types" },
  { id: "folder", label: "Folders" },
  { id: "document", label: "Documents" },
  { id: "pdf", label: "PDFs" },
  { id: "spreadsheet", label: "Spreadsheets" },
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
  { id: "archive", label: "Archives" },
];

export function kindFromName(name: string): FileKind {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["pdf"].includes(ext)) return "pdf";
  if (["xls", "xlsx", "csv"].includes(ext)) return "xlsx";
  if (["doc", "docx", "rtf"].includes(ext)) return "docx";
  if (["ppt", "pptx", "key"].includes(ext)) return "pptx";
  if (["txt", "md"].includes(ext)) return "txt";
  if (["jpg", "jpeg", "png", "gif", "webp", "heic", "svg"].includes(ext)) return "image";
  if (["mp4", "mov", "avi", "mkv", "webm"].includes(ext)) return "video";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "zip";
  return "txt";
}

/* ---------- tree helpers ---------- */
export function childrenOf(files: FileItem[], parentId: string | null) {
  return files.filter((f) => f.parentId === parentId);
}

export function ancestorsOf(files: FileItem[], folderId: string | null): FileItem[] {
  const out: FileItem[] = [];
  let cur = folderId;
  while (cur) {
    const f = files.find((x) => x.id === cur);
    if (!f) break;
    out.unshift(f);
    cur = f.parentId;
  }
  return out;
}

export function pathString(files: FileItem[], parentId: string | null): string {
  return ["My Files", ...ancestorsOf(files, parentId).map((f) => f.name)].join(" / ");
}

export function descendantsOf(files: FileItem[], id: string): FileItem[] {
  const out: FileItem[] = [];
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const c of files) {
      if (c.parentId === cur) {
        out.push(c);
        if (c.kind === "folder") stack.push(c.id);
      }
    }
  }
  return out;
}

export function topLevelId(files: FileItem[], f: FileItem): string {
  const chain = ancestorsOf(files, f.parentId);
  return chain[0]?.id ?? "root";
}

export function sortFiles(
  items: FileItem[],
  sort: SortState,
  files: FileItem[],
  memberName: (id: string) => string,
  foldersFirst = true
) {
  const dir = sort.dir === "asc" ? 1 : -1;
  const cmp = (a: FileItem, b: FileItem) => {
    switch (sort.key) {
      case "modified":
        return (new Date(a.modified).getTime() - new Date(b.modified).getTime()) * dir;
      case "opened":
        return (new Date(a.lastOpened ?? a.modified).getTime() - new Date(b.lastOpened ?? b.modified).getTime()) * dir;
      case "type":
        return KIND_LABEL[a.kind].localeCompare(KIND_LABEL[b.kind]) * dir || a.name.localeCompare(b.name);
      case "size":
        return (a.size - b.size) * dir;
      case "owner":
        return memberName(a.ownerId).localeCompare(memberName(b.ownerId)) * dir || a.name.localeCompare(b.name);
      case "location":
        return pathString(files, a.parentId).localeCompare(pathString(files, b.parentId)) * dir;
      default:
        return a.name.localeCompare(b.name, undefined, { numeric: true }) * dir;
    }
  };
  return [...items].sort((a, b) => {
    if (foldersFirst && (a.kind === "folder") !== (b.kind === "folder")) return a.kind === "folder" ? -1 : 1;
    return cmp(a, b);
  });
}

export function pluralize(n: number, one: string, many = one + "s") {
  return `${n} ${n === 1 ? one : many}`;
}

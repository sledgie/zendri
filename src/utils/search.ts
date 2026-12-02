import type { FileItem } from "../types";
import type { SearchFilters } from "../state/AppContext";
import { memberName } from "../data/members";
import { category, KIND_LABEL, topLevelId } from "./format";

export function runSearch(files: FileItem[], query: string, filters: SearchFilters): FileItem[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const q = query.trim().toLowerCase();
  const out = files.filter((f) => {
    if (filters.type !== "all" && category(f.kind) !== filters.type) return false;
    if (filters.owner !== "all" && f.ownerId !== filters.owner) return false;
    if (filters.location !== "all" && topLevelId(files, f) !== filters.location) return false;
    if (!tokens.length) return true;
    const hay = `${f.name} ${memberName(f.ownerId)} ${KIND_LABEL[f.kind]}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  return out.sort((a, b) => {
    const as = a.name.toLowerCase().startsWith(q) ? 0 : 1;
    const bs = b.name.toLowerCase().startsWith(q) ? 0 : 1;
    if (as !== bs) return as - bs;
    return new Date(b.modified).getTime() - new Date(a.modified).getTime();
  });
}

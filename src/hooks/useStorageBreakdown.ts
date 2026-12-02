import { useMemo } from "react";
import { useApp } from "../state/AppContext";
import { useFamily } from "../state/FamilyContext";
import type { FileKind } from "../types";

export interface StorageCategory {
  id: string;
  label: string;
  bytes: number;
  color: string;
}

const CATEGORIES: { id: string; label: string; color: string; kinds: FileKind[] }[] = [
  { id: "photos", label: "Photos", color: "#3b82f6", kinds: ["image"] },
  { id: "videos", label: "Videos", color: "#8b5cf6", kinds: ["video"] },
  { id: "documents", label: "Documents", color: "#14b8a6", kinds: ["pdf", "docx", "xlsx", "pptx", "txt"] },
  { id: "archives", label: "Archives", color: "#f59e0b", kinds: ["zip"] },
];

/**
 * Drive usage split by file type. Sizes come from the files you can see; whatever else
 * is on the drive (other programs, other people's private files) is "Other data on drive".
 * Returns null when the drive (agent) can't be reached.
 */
export function useStorageBreakdown() {
  const { files } = useApp();
  const { storage } = useFamily();
  return useMemo(() => {
    if (!storage) return null;
    const categories: StorageCategory[] = CATEGORIES.map((c) => ({
      id: c.id,
      label: c.label,
      color: c.color,
      bytes: files.filter((f) => c.kinds.includes(f.kind)).reduce((s, f) => s + f.size, 0),
    }));
    const homeroom = categories.reduce((s, c) => s + c.bytes, 0);
    const used = storage.total - storage.free;
    categories.push({ id: "other", label: "Other data on drive", color: "#94a3b8", bytes: Math.max(0, used - homeroom) });
    return { categories, total: storage.total, free: storage.free, used };
  }, [files, storage]);
}

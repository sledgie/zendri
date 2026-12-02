import type { FileItem, FileKind, TrashItem } from "../types";
import { pathString } from "../utils/format";
import { supabase } from "./supabase";

/** A row of the `files` table. */
export interface DbFile {
  id: string;
  family_id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  kind: string;
  size: number;
  storage_path: string | null;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
  deleted_at: string | null;
  /** set on items deleted together with a folder: that folder's id */
  trashed_with: string | null;
}

const KINDS: FileKind[] = ["folder", "pdf", "xlsx", "docx", "pptx", "txt", "image", "video", "zip"];

/** Database row → the shape the UI components use. */
export function toFileItem(row: DbFile): FileItem {
  return {
    id: row.id,
    name: row.name,
    kind: (KINDS as string[]).includes(row.kind) ? (row.kind as FileKind) : "txt",
    parentId: row.parent_id,
    ownerId: row.owner_id,
    modified: row.updated_at,
    created: row.created_at,
    lastOpened: row.last_opened_at ?? undefined,
    size: row.size,
    starred: false,
    shares: [],
  };
}

/** Everything the signed-in user can see that isn't in the Recycle Bin. */
export async function loadFiles(): Promise<FileItem[]> {
  const { data, error } = await supabase.from("files").select("*").is("deleted_at", null);
  if (error) throw error;
  return (data as DbFile[]).map(toFileItem);
}

/**
 * The Recycle Bin: each item the user deleted, with whatever was deleted along with it.
 * `live` (the current file list) is used to describe where things were.
 */
export async function loadTrash(live: FileItem[]): Promise<TrashItem[]> {
  const { data, error } = await supabase.from("files").select("*").not("deleted_at", "is", null);
  if (error) throw error;
  const rows = data as DbFile[];
  const all = [...live, ...rows.map(toFileItem)];
  return rows
    .filter((r) => !r.trashed_with)
    .sort((a, b) => +new Date(b.deleted_at!) - +new Date(a.deleted_at!))
    .map((top) => ({
      file: toFileItem(top),
      descendants: rows.filter((r) => r.trashed_with === top.id).map(toFileItem),
      originalParentId: top.parent_id,
      originalPath: pathString(all, top.parent_id),
      deletedAt: top.deleted_at!,
    }));
}

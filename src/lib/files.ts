import type { FileItem, FileKind } from "../types";
import { CURRENT_USER } from "../data/members";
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
}

const KINDS: FileKind[] = ["folder", "pdf", "xlsx", "docx", "pptx", "txt", "image", "video", "zip"];

/** Database row → the shape the UI components use. */
export function toFileItem(row: DbFile): FileItem {
  return {
    id: row.id,
    name: row.name,
    kind: (KINDS as string[]).includes(row.kind) ? (row.kind as FileKind) : "txt",
    parentId: row.parent_id,
    // Members are still sample data, so every owner shows as the signed-in user for now.
    // Fine while each family has one member; replaced when real family members land.
    ownerId: CURRENT_USER,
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

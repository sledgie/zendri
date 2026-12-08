import { supabase } from "./supabase";

export type ActivityAction =
  | "file_created"
  | "file_renamed"
  | "file_trashed"
  | "file_restored"
  | "file_edited"
  | "family_created"
  | "family_renamed"
  | "member_removed";

/** A row of the `activity` table (written by database triggers). */
export interface ActivityEntry {
  id: number;
  actor_id: string | null;
  action: ActivityAction;
  file_id: string | null;
  file_kind: string | null;
  target_name: string;
  old_name: string | null;
  place: string | null;
  created_at: string;
}

export async function loadActivity(limit = 12): Promise<ActivityEntry[]> {
  const { data, error } = await supabase
    .from("activity")
    .select("id, actor_id, action, file_id, file_kind, target_name, old_name, place, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data as ActivityEntry[];
}

/** The words between the actor and the target, e.g. "created folder". */
export function activityVerb(a: ActivityEntry): string {
  const folder = a.file_kind === "folder";
  switch (a.action) {
    case "file_created":
      return folder ? "created folder" : "added";
    case "file_renamed":
      return `renamed ${folder ? "folder " : ""}"${a.old_name}" to`;
    case "file_trashed":
      return "deleted";
    case "file_restored":
      return "restored";
    case "file_edited":
      return "edited";
    case "family_created":
      return "created the family";
    case "family_renamed":
      return "renamed the family to";
    case "member_removed":
      return "removed";
  }
}

/** Trailing context, e.g. "in Photos" or "from the family". */
export function activityContext(a: ActivityEntry): string | null {
  if (a.action.startsWith("file_")) return `in ${a.place ?? "My Files"}`;
  if (a.action === "member_removed") return "from the family";
  return null;
}

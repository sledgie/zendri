import { supabase } from "./supabase";

export interface FamilyMember {
  id: string;
  full_name: string;
  display_name: string;
  role_title: string;
  avatar_from: string;
  avatar_to: string;
  email: string;
  joined_at: string;
  is_organizer: boolean;
}

export interface Family {
  id: string;
  name: string;
  created_by: string;
}

export async function loadFamily(): Promise<Family> {
  const { data, error } = await supabase.from("families").select("id, name, created_by").single();
  if (error) throw error;
  return data;
}

export async function renameFamily(id: string, name: string) {
  const { error } = await supabase.from("families").update({ name }).eq("id", id);
  if (error) throw error;
}

export async function loadFamilyMembers(): Promise<FamilyMember[]> {
  const { data, error } = await supabase.rpc("family_members");
  if (error) throw error;
  return data as FamilyMember[];
}

export async function removeFamilyMember(memberId: string) {
  const { error } = await supabase.rpc("remove_family_member", { member: memberId });
  if (error) throw error;
}

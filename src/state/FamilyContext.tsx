import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "./AuthContext";
import { supabase } from "../lib/supabase";
import { agentConfigured, getStorage, type DriveStorage } from "../lib/agent";
import {
  loadFamily,
  loadFamilyMembers,
  removeFamilyMember,
  renameFamily as renameFamilyApi,
  type Family,
  type FamilyMember,
} from "../lib/family";

interface FamilyCtx {
  family: Family | null;
  /** null while loading */
  members: FamilyMember[] | null;
  membersError: string | null;
  /** The signed-in user's own entry, built from their profile until the list loads. */
  me: Pick<FamilyMember, "id" | "full_name" | "display_name" | "email" | "avatar_from" | "avatar_to" | "role_title" | "is_organizer"> | null;
  iAmOrganizer: boolean;
  /** Size of the drive holding the files; null if the agent can't be reached. */
  storage: DriveStorage | null;
  reloadMembers: () => void;
  removeMember: (id: string) => Promise<void>;
  renameFamily: (name: string) => Promise<void>;
  reloadStorage: () => void;
}

const Ctx = createContext<FamilyCtx | null>(null);

function msg(e: unknown) {
  return e && typeof e === "object" && "message" in e ? String(e.message) : "Something went wrong";
}

export function FamilyProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const [family, setFamily] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[] | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [storage, setStorage] = useState<DriveStorage | null>(null);
  const familyId = profile?.family_id;
  const userId = session?.user.id;

  const reloadMembers = useCallback(() => {
    setMembersError(null);
    loadFamilyMembers()
      .then(setMembers)
      .catch((e) => setMembersError(msg(e)));
  }, []);

  const reloadStorage = useCallback(() => {
    if (!agentConfigured) return;
    supabase.auth
      .getSession()
      .then(({ data }) => (data.session ? getStorage(data.session.access_token) : null))
      .then(setStorage)
      .catch((e) => {
        console.error("Agent: storage lookup failed", e);
        setStorage(null);
      });
  }, []);

  useEffect(() => {
    if (!familyId) return;
    loadFamily().then(setFamily).catch((e) => console.error("Loading family failed", e));
    reloadMembers();
    reloadStorage();
  }, [familyId, reloadMembers, reloadStorage]);

  // Keep my own entry in sync with profile edits (e.g. a name change in Settings).
  useEffect(() => {
    if (!profile) return;
    setMembers((ms) => ms?.map((m) => (m.id === profile.id ? { ...m, full_name: profile.full_name, display_name: profile.display_name, role_title: profile.role_title } : m)) ?? null);
  }, [profile]);

  const removeMember = useCallback(async (id: string) => {
    await removeFamilyMember(id);
    setMembers((ms) => ms?.filter((m) => m.id !== id) ?? null);
  }, []);

  const renameFamily = useCallback(
    async (name: string) => {
      if (!family) throw new Error("Family not loaded yet");
      await renameFamilyApi(family.id, name);
      setFamily({ ...family, name });
    },
    [family]
  );

  const me = useMemo<FamilyCtx["me"]>(() => {
    if (!profile || !userId) return null;
    const listed = members?.find((m) => m.id === userId);
    return {
      id: userId,
      full_name: profile.full_name,
      display_name: profile.display_name,
      role_title: profile.role_title,
      avatar_from: profile.avatar_from,
      avatar_to: profile.avatar_to,
      email: session?.user.email ?? listed?.email ?? "",
      is_organizer: listed?.is_organizer ?? family?.created_by === userId,
    };
  }, [profile, userId, members, session, family]);

  const value = useMemo(
    () => ({
      family,
      members,
      membersError,
      me,
      iAmOrganizer: !!me?.is_organizer,
      storage,
      reloadMembers,
      removeMember,
      renameFamily,
      reloadStorage,
    }),
    [family, members, membersError, me, storage, reloadMembers, removeMember, renameFamily, reloadStorage]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFamily() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFamily must be used inside <FamilyProvider>");
  return v;
}

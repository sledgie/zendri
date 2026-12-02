import type { Member, MemberId } from "../types";
import { GB } from "../utils/format";

/**
 * The signed-in user's id. Starts as the sample user and is replaced with the real Supabase
 * id once the family loads (see setFamilyRoster). An `export let`, so importers see updates.
 */
export let CURRENT_USER: MemberId = "alex";

/** Real family members (from Supabase), consulted before the sample data below. */
let roster: Member[] = [];

/** Called by FamilyProvider whenever the family or the signed-in user changes. */
export function setFamilyRoster(members: Member[], meId: string) {
  roster = members;
  CURRENT_USER = meId;
}

const UNKNOWN: Member = {
  id: "unknown",
  name: "Former member",
  fullName: "Former member",
  role: "",
  email: "",
  from: "#a3acbd",
  to: "#7d879a",
  status: "offline",
  used: 0,
  lastSeen: "",
};

export const MEMBERS: Member[] = [
  {
    id: "alex",
    name: "Alex",
    fullName: "Alex Morgan",
    role: "Family organizer",
    email: "alex@morgan.family",
    from: "#4f8cff",
    to: "#2f5fe0",
    status: "online",
    used: 921 * GB,
    lastSeen: "Active now",
  },
  {
    id: "jamie",
    name: "Jamie",
    fullName: "Jamie Morgan",
    role: "Student",
    email: "jamie@morgan.family",
    from: "#ff7eb6",
    to: "#e1458f",
    status: "online",
    used: 612 * GB,
    lastSeen: "Active now",
  },
  {
    id: "taylor",
    name: "Taylor",
    fullName: "Taylor Morgan",
    role: "Parent",
    email: "taylor@morgan.family",
    from: "#34d399",
    to: "#0f9f74",
    status: "away",
    used: 540 * GB,
    lastSeen: "Away · 25 min ago",
  },
  {
    id: "david",
    name: "David",
    fullName: "David Morgan",
    role: "Parent",
    email: "david@morgan.family",
    from: "#fbbf24",
    to: "#e08a0b",
    status: "offline",
    used: 387 * GB,
    lastSeen: "Last seen yesterday",
  },
];

export const memberById = (id: string): Member => roster.find((m) => m.id === id) ?? MEMBERS.find((m) => m.id === id) ?? { ...UNKNOWN, id };
export const memberName = (id: string) => memberById(id).name;

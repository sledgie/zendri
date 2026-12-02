import type { Activity, AppNotification } from "../types";
import { GB, HOUR, TB } from "../utils/format";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

export const STORAGE = {
  total: 4 * TB,
  used: 2.4 * TB,
  breakdown: [
    { id: "photos", label: "Photos", bytes: 1.1 * TB, color: "#3b82f6" },
    { id: "videos", label: "Videos", bytes: 0.62 * TB, color: "#8b5cf6" },
    { id: "documents", label: "Documents", bytes: 0.31 * TB, color: "#14b8a6" },
    { id: "backups", label: "Backups", bytes: 0.25 * TB, color: "#f59e0b" },
    { id: "other", label: "Other", bytes: 0.12 * TB, color: "#94a3b8" },
  ],
  trash: 3.4 * GB,
};

export const ACTIVITY: Activity[] = [
  { id: "ac1", memberId: "jamie", verb: "edited", target: "Science Fair Project.pptx", place: "School", time: ago(3 * HOUR), kind: "pptx" },
  { id: "ac2", memberId: "taylor", verb: "uploaded 3 photos to", target: "Family Picnics", place: "Family Photos", time: ago(5 * HOUR), kind: "image" },
  { id: "ac3", memberId: "david", verb: "shared", target: "Flight Confirmation.pdf", place: "Travel Plans", time: ago(26 * HOUR), kind: "pdf" },
  { id: "ac4", memberId: "taylor", verb: "created folder", target: "Italy 2026", place: "Travel Plans", time: ago(2 * 24 * HOUR), kind: "folder" },
  { id: "ac5", memberId: "jamie", verb: "added", target: "Field Trip Permission.pdf", place: "School", time: ago(3 * 24 * HOUR), kind: "pdf" },
  { id: "ac6", memberId: "david", verb: "updated", target: "Maintenance Schedule.xlsx", place: "Household", time: ago(5 * 24 * HOUR), kind: "xlsx" },
];

export const NOTIFICATIONS: AppNotification[] = [
  { id: "n1", memberId: "jamie", text: "Jamie edited Science Fair Project.pptx", time: ago(3 * HOUR), unread: true },
  { id: "n2", memberId: "taylor", text: "Taylor shared \"Summer Vacation.pdf\" with you", time: ago(26 * HOUR), unread: true },
  { id: "n3", memberId: "david", text: "David uploaded Graduation Day.mp4", time: ago(2 * 24 * HOUR), unread: false },
  { id: "n4", memberId: "alex", text: "Your weekly backup finished successfully", time: ago(4 * 24 * HOUR), unread: false },
];

export const RECENT_SEARCHES_INIT = ["budget", "vacation", "insurance", "recipes"];
export const SEARCH_SUGGESTIONS = [
  { label: "Tax returns", query: "tax" },
  { label: "Birthday photos", query: "birthday" },
  { label: "Travel documents", query: "travel" },
  { label: "Videos", query: "mp4" },
];

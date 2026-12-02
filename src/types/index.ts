export type FileKind = "folder" | "pdf" | "xlsx" | "docx" | "pptx" | "txt" | "image" | "video" | "zip";
/** A family member's id: a Supabase user uuid (or a sample id like "alex" in leftover sample data). */
export type MemberId = string;
export type Role = "view" | "edit";
export type TypeCategory = "folder" | "pdf" | "spreadsheet" | "document" | "image" | "video" | "archive";

export interface Member {
  id: MemberId;
  name: string;
  fullName: string;
  role: string;
  email: string;
  from: string;
  to: string;
  status: "online" | "away" | "offline";
  used: number;
  lastSeen: string;
}

export interface Share {
  memberId: MemberId;
  role: Role;
}

export interface FileLink {
  url: string;
  access: Role;
  expires: string | null;
  views: number;
  enabled: boolean;
}

export interface FileItem {
  id: string;
  name: string;
  kind: FileKind;
  parentId: string | null;
  ownerId: MemberId;
  modified: string;
  created: string;
  lastOpened?: string;
  size: number;
  starred: boolean;
  shares: Share[];
  link?: FileLink;
  image?: string;
}

export interface TrashItem {
  file: FileItem;
  descendants: FileItem[];
  originalParentId: string | null;
  originalPath: string;
  deletedAt: string;
}

export interface Photo {
  id: string;
  imgId: number;
  title: string;
  date: string;
  addedAt: string;
  albumId: string;
  ownerId: MemberId;
  place: string;
  w: number;
  h: number;
}

export interface Album {
  id: string;
  title: string;
  description: string;
  coverId: string;
}

export interface Activity {
  id: string;
  memberId: MemberId;
  verb: string;
  target: string;
  place: string;
  time: string;
  kind: FileKind;
}

export interface AppNotification {
  id: string;
  memberId: MemberId;
  text: string;
  time: string;
  unread: boolean;
}

export type PageId =
  | "home"
  | "files"
  | "shared"
  | "photos"
  | "recent"
  | "favorites"
  | "trash"
  | "settings"
  | "member"
  | "search";

export interface Loc {
  page: PageId;
  folderId: string | null;
  memberId?: string;
}

export type SortKey = "name" | "modified" | "type" | "size" | "owner" | "opened" | "location";
export interface SortState {
  key: SortKey;
  dir: "asc" | "desc";
}

export type ViewMode = "grid" | "list";
export type ThemeMode = "light" | "dark" | "system";

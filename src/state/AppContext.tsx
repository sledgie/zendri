import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  FileItem,
  FileKind,
  Loc,
  MemberId,
  PageId,
  Share,
  SortState,
  ThemeMode,
  TrashItem,
  ViewMode,
  FileLink,
} from "../types";
import { supabase } from "../lib/supabase";
import {
  createFolder as agentCreateFolder,
  getFileLinks,
  purgeItem as agentPurge,
  renameItem as agentRename,
  restoreItem as agentRestore,
  trashItem as agentTrash,
} from "../lib/agent";
import { loadFiles, loadTrash, toFileItem } from "../lib/files";
import { RECENT_SEARCHES_INIT } from "../data/misc";
import { CURRENT_USER } from "../data/members";
import { ancestorsOf, descendantsOf } from "../utils/format";

export type DialogState =
  | { type: "newFolder" }
  | { type: "rename"; id: string }
  | { type: "share"; id: string }
  | { type: "move"; ids: string[] }
  | { type: "delete"; ids: string[] }
  | { type: "properties"; id: string }
  | { type: "upload"; initial?: File[] }
  | { type: "googleImport" }
  | { type: "preview"; id: string }
  | { type: "editPdf"; id: string }
  | {
      type: "confirm";
      title: string;
      message: string;
      confirmLabel: string;
      danger?: boolean;
      onConfirm: () => void;
    };

export interface ToastItem {
  id: number;
  message: string;
  kind: "success" | "info" | "error";
  action?: { label: string; run: () => void };
}

export interface SearchFilters {
  type: string;
  owner: string;
  location: string;
}

export type WindowState = "normal" | "max" | "min" | "closed";

interface Ctx {
  files: FileItem[];
  trash: TrashItem[];
  loc: Loc;
  navigate: (l: Partial<Loc> & { page: PageId }) => void;
  back: () => void;
  forward: () => void;
  up: () => void;
  canBack: boolean;
  canForward: boolean;
  selection: string[];
  setSelection: (ids: string[]) => void;
  clickItem: (e: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }, id: string, ordered: string[]) => void;
  toggleSelected: (id: string) => void;
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  sort: SortState;
  setSort: (s: SortState) => void;
  detailsOpen: boolean;
  setDetailsOpen: (v: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  accent: string;
  setAccent: (a: string) => void;
  dialog: DialogState | null;
  openDialog: (d: DialogState) => void;
  closeDialog: () => void;
  ctxMenu: { x: number; y: number; ids: string[] } | null;
  openContextMenu: (e: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, ids: string[]) => void;
  closeContextMenu: () => void;
  toasts: ToastItem[];
  toast: (message: string, kind?: ToastItem["kind"], action?: ToastItem["action"]) => void;
  dismissToast: (id: number) => void;
  clipboard: { ids: string[]; mode: "copy" | "cut" } | null;
  dragIds: string[];
  setDragIds: (ids: string[]) => void;
  search: { query: string; filters: SearchFilters; recent: string[] };
  setQuery: (q: string) => void;
  setFilters: (f: SearchFilters) => void;
  commitSearch: (q: string) => void;
  removeRecentSearch: (q: string) => void;
  clearRecentSearches: () => void;
  windowState: WindowState;
  setWindowState: (w: WindowState) => void;
  settingsTab: string;
  setSettingsTab: (t: string) => void;
  // file actions
  currentFolderId: string | null;
  getFile: (id: string) => FileItem | undefined;
  /** Creates the folder for real (database + drive). Rejects with a readable error. */
  createFolder: (name: string, parentId?: string | null) => Promise<void>;
  /** Replace the file list with what the server returned. */
  replaceFiles: (files: FileItem[]) => void;
  /** Apply changes made elsewhere (another device, another member) without touching the selection. */
  syncFiles: (changes: { upsert?: FileItem[]; removeIds?: string[] }) => void;
  createFile: (kind: FileKind, parentId?: string | null) => void;
  /** Rename on the server; rejects with a readable error (the dialog shows it). */
  renameFile: (id: string, name: string) => Promise<void>;
  /** Move to the Recycle Bin on the server (errors are shown as toasts). */
  deleteFiles: (ids: string[]) => Promise<void>;
  restoreItem: (id: string) => Promise<void>;
  purgeItems: (ids: string[]) => Promise<void>;
  emptyTrash: () => void;
  /** Reload files and the Recycle Bin from the server. */
  refreshFiles: () => Promise<void>;
  moveFiles: (ids: string[], destId: string | null) => void;
  copyToClipboard: (ids: string[], mode: "copy" | "cut") => void;
  paste: (destId?: string | null) => void;
  toggleStar: (id: string) => void;
  setShares: (id: string, shares: Share[], link?: FileLink | null) => void;
  updateLink: (id: string, patch: Partial<FileLink> | null) => void;
  /** Add files the server just created (e.g. after an upload) to the list. */
  addFiles: (items: FileItem[]) => void;
  openItem: (id: string) => void;
  downloadItems: (ids: string[]) => void;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

const HOME: Loc = { page: "home", folderId: null };
let toastId = 1;
let idSeq = 1000;
const newId = () => `n-${idSeq++}`;

export function AppProvider({ children }: { children: ReactNode }) {
  // Real files come from Supabase (loaded once signed in); the Recycle Bin is still local-only.
  const [files, setFiles] = useState<FileItem[]>([]);
  const [trash, setTrash] = useState<TrashItem[]>([]);
  const [hist, setHist] = useState<{ stack: Loc[]; i: number }>({ stack: [HOME], i: 0 });
  const [selection, setSelectionState] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [sort, setSort] = useState<SortState>({ key: "name", dir: "asc" });
  const [detailsOpen, setDetailsOpen] = useState(typeof window !== "undefined" ? window.innerWidth >= 1280 : true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(typeof window !== "undefined" ? window.innerWidth < 1100 : false);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [accent, setAccent] = useState("blue");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [ctxMenu, setCtxMenu] = useState<Ctx["ctxMenu"]>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [clipboard, setClipboard] = useState<Ctx["clipboard"]>(null);
  const [dragIds, setDragIds] = useState<string[]>([]);
  const [windowState, setWindowState] = useState<WindowState>("max");
  const [settingsTab, setSettingsTab] = useState("general");
  const [search, setSearch] = useState({
    query: "",
    filters: { type: "all", owner: "all", location: "all" } as SearchFilters,
    recent: RECENT_SEARCHES_INIT,
  });

  const filesRef = useRef(files);
  filesRef.current = files;
  const trashRef = useRef(trash);
  trashRef.current = trash;
  const selRef = useRef(selection);
  selRef.current = selection;
  const clipRef = useRef(clipboard);
  clipRef.current = clipboard;

  const loc = hist.stack[hist.i];
  const currentFolderId = loc.page === "files" ? loc.folderId : null;

  /* ---------- theme ---------- */
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    m.addEventListener("change", apply);
    return () => m.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);

  /* ---------- toasts ---------- */
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback<Ctx["toast"]>((message, kind = "success", action) => {
    const id = toastId++;
    setToasts((t) => [...t.slice(-3), { id, message, kind, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 6000 : 3600);
  }, []);

  /* ---------- selection ---------- */
  const setSelection = useCallback((ids: string[]) => {
    setSelectionState(ids);
    anchor.current = ids[ids.length - 1] ?? null;
  }, []);
  const toggleSelected = useCallback((id: string) => {
    setSelectionState((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    anchor.current = id;
  }, []);
  const clickItem = useCallback<Ctx["clickItem"]>((e, id, ordered) => {
    if (e.shiftKey && anchor.current && ordered.includes(anchor.current)) {
      const a = ordered.indexOf(anchor.current);
      const b = ordered.indexOf(id);
      setSelectionState(ordered.slice(Math.min(a, b), Math.max(a, b) + 1));
    } else if (e.ctrlKey || e.metaKey) {
      setSelectionState((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
      anchor.current = id;
    } else {
      setSelectionState([id]);
      anchor.current = id;
    }
  }, []);

  /* ---------- navigation ---------- */
  const navigate = useCallback<Ctx["navigate"]>((l) => {
    const next: Loc = { page: l.page, folderId: l.folderId ?? null, memberId: l.memberId };
    setHist((h) => {
      const cur = h.stack[h.i];
      if (cur.page === next.page && cur.folderId === next.folderId && cur.memberId === next.memberId) return h;
      const stack = [...h.stack.slice(0, h.i + 1), next];
      return { stack, i: stack.length - 1 };
    });
    setSelectionState([]);
    anchor.current = null;
    setCtxMenu(null);
  }, []);
  const back = useCallback(() => {
    setHist((h) => (h.i > 0 ? { ...h, i: h.i - 1 } : h));
    setSelectionState([]);
  }, []);
  const forward = useCallback(() => {
    setHist((h) => (h.i < h.stack.length - 1 ? { ...h, i: h.i + 1 } : h));
    setSelectionState([]);
  }, []);
  const up = useCallback(() => {
    const l = hist.stack[hist.i];
    if (l.page === "files" && l.folderId) {
      const f = filesRef.current.find((x) => x.id === l.folderId);
      navigate({ page: "files", folderId: f?.parentId ?? null });
    } else if (l.page !== "home") navigate({ page: l.page === "files" ? "home" : "files", folderId: null });
  }, [hist, navigate]);

  /* ---------- dialogs / menus ---------- */
  const openDialog = useCallback((d: DialogState) => {
    setCtxMenu(null);
    setDialog(d);
  }, []);
  const closeDialog = useCallback(() => setDialog(null), []);
  const openContextMenu = useCallback<Ctx["openContextMenu"]>((e, ids) => {
    e.preventDefault();
    e.stopPropagation();
    if (ids.length && !ids.every((i) => selRef.current.includes(i))) {
      setSelectionState(ids);
      anchor.current = ids[0];
    }
    if (!ids.length) setSelectionState([]);
    setCtxMenu({ x: e.clientX, y: e.clientY, ids });
  }, []);
  const closeContextMenu = useCallback(() => setCtxMenu(null), []);

  /* ---------- search ---------- */
  const setQuery = useCallback((query: string) => setSearch((s) => ({ ...s, query })), []);
  const setFilters = useCallback((filters: SearchFilters) => setSearch((s) => ({ ...s, filters })), []);
  const commitSearch = useCallback(
    (q: string) => {
      const query = q.trim();
      setSearch((s) => ({
        ...s,
        query,
        recent: query ? [query, ...s.recent.filter((r) => r.toLowerCase() !== query.toLowerCase())].slice(0, 6) : s.recent,
      }));
      navigate({ page: "search" });
    },
    [navigate]
  );
  const removeRecentSearch = useCallback((q: string) => setSearch((s) => ({ ...s, recent: s.recent.filter((r) => r !== q) })), []);
  const clearRecentSearches = useCallback(() => setSearch((s) => ({ ...s, recent: [] })), []);

  /* ---------- file actions ---------- */
  const getFile = useCallback((id: string) => filesRef.current.find((f) => f.id === id), []);

  const uniqueName = useCallback((parentId: string | null, name: string, ignoreId?: string) => {
    const siblings = filesRef.current.filter((f) => f.parentId === parentId && f.id !== ignoreId).map((f) => f.name.toLowerCase());
    if (!siblings.includes(name.toLowerCase())) return name;
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let n = 2;
    while (siblings.includes(`${base} (${n})${ext}`.toLowerCase())) n++;
    return `${base} (${n})${ext}`;
  }, []);

  const blank = useCallback(
    (parentId: string | null, name: string, kind: FileKind, size: number, extra?: Partial<FileItem>): FileItem => {
      const now = new Date().toISOString();
      return {
        id: newId(),
        name: uniqueName(parentId, name),
        kind,
        parentId,
        ownerId: CURRENT_USER,
        size,
        modified: now,
        created: now,
        starred: false,
        shares: [],
        ...extra,
      };
    },
    [uniqueName]
  );

  const createFolder = useCallback<Ctx["createFolder"]>(
    async (name, parentId) => {
      const pid = parentId === undefined ? currentFolderId : parentId;
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("You're signed out. Please sign in again.");
      const f = toFileItem(await agentCreateFolder(data.session.access_token, name.trim() || "New folder", pid));
      setFiles((fs) => [...fs, f]);
      setSelectionState([f.id]);
      toast(`Created folder "${f.name}"`);
    },
    [currentFolderId, toast]
  );

  const replaceFiles = useCallback((next: FileItem[]) => {
    setFiles(next);
    // Keep whatever is still there selected (this also runs on background refreshes).
    const ids = new Set(next.map((f) => f.id));
    setSelectionState((sel) => sel.filter((id) => ids.has(id)));
  }, []);

  const syncFiles = useCallback<Ctx["syncFiles"]>(({ upsert = [], removeIds = [] }) => {
    if (!upsert.length && !removeIds.length) return;
    const gone = new Set([...removeIds, ...upsert.map((f) => f.id)]);
    setFiles((fs) => [...fs.filter((f) => !gone.has(f.id)), ...upsert]);
    if (removeIds.length) setSelectionState((sel) => sel.filter((id) => !removeIds.includes(id)));
  }, []);

  const createFile = useCallback<Ctx["createFile"]>(
    (kind, parentId) => {
      const pid = parentId === undefined ? currentFolderId : parentId;
      const names: Partial<Record<FileKind, string>> = { docx: "New Document.docx", xlsx: "New Spreadsheet.xlsx", txt: "New Text File.txt" };
      const f = blank(pid, names[kind] ?? "New File", kind, kind === "txt" ? 0 : 12 * 1024);
      setFiles((fs) => [...fs, f]);
      setSelectionState([f.id]);
      toast(`Created "${f.name}"`);
    },
    [blank, currentFolderId, toast]
  );

  /* ---------- server-backed file operations ---------- */
  const token = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("You're signed out. Please sign in again.");
    return data.session.access_token;
  }, []);

  /** Reload files and the Recycle Bin from the database. */
  const refreshFiles = useCallback(async () => {
    const live = await loadFiles();
    const bin = await loadTrash(live);
    setFiles(live);
    setTrash(bin);
    const ids = new Set(live.map((f) => f.id));
    setSelectionState((sel) => sel.filter((id) => ids.has(id)));
  }, []);

  const renameFile = useCallback<Ctx["renameFile"]>(
    async (id, name) => {
      const f = filesRef.current.find((x) => x.id === id);
      const clean = name.trim();
      if (!f || !clean || clean === f.name) return;
      const row = await agentRename(await token(), id, clean);
      const updated = toFileItem(row);
      setFiles((fs) => fs.map((x) => (x.id === id ? { ...x, ...updated, starred: x.starred, shares: x.shares } : x)));
      toast(`Renamed to "${updated.name}"`);
    },
    [toast, token]
  );

  const restoreItem = useCallback<Ctx["restoreItem"]>(
    async (id) => {
      try {
        const r = await agentRestore(await token(), id);
        const where = r.parentId ? filesRef.current.find((f) => f.id === r.parentId)?.name ?? "its folder" : "My Files";
        await refreshFiles();
        toast(`Restored "${r.name}" to ${where}`);
      } catch (e) {
        toast(e instanceof Error ? e.message : "Couldn't restore", "error");
      }
    },
    [toast, token, refreshFiles]
  );

  const deleteFiles = useCallback<Ctx["deleteFiles"]>(
    async (ids) => {
      const targets = filesRef.current.filter((f) => ids.includes(f.id));
      // Skip items whose folder is also being deleted (they go along with it).
      const top = targets.filter((f) => !ancestorsOf(filesRef.current, f.parentId).some((a) => ids.includes(a.id)));
      if (!top.length) return;
      setSelectionState([]);
      const done: string[] = [];
      try {
        const t = await token();
        for (const f of top) {
          await agentTrash(t, f.id);
          done.push(f.id);
        }
      } catch (e) {
        toast(e instanceof Error ? e.message : "Couldn't delete", "error");
      }
      await refreshFiles().catch(() => {});
      if (!done.length) return;
      const first = top.find((f) => f.id === done[0])!;
      toast(done.length === 1 ? `Moved "${first.name}" to Recycle Bin` : `Moved ${done.length} items to Recycle Bin`, "info", {
        label: "Undo",
        run: () => done.forEach((id) => void restoreItem(id)),
      });
    },
    [toast, token, refreshFiles, restoreItem]
  );

  const purgeItems = useCallback<Ctx["purgeItems"]>(
    async (ids) => {
      let n = 0;
      try {
        const t = await token();
        for (const id of ids) {
          await agentPurge(t, id);
          n++;
        }
      } catch (e) {
        toast(e instanceof Error ? e.message : "Couldn't delete permanently", "error");
      }
      await refreshFiles().catch(() => {});
      if (n) toast(n === 1 ? "Item permanently deleted" : `${n} items permanently deleted`, "info");
    },
    [toast, token, refreshFiles]
  );

  const emptyTrash = useCallback(() => {
    void purgeItems(trashRef.current.map((t) => t.file.id));
  }, [purgeItems]);

  const moveFiles = useCallback<Ctx["moveFiles"]>(
    (ids, destId) => {
      const current = filesRef.current;
      const invalid = new Set<string | null>();
      ids.forEach((id) => {
        invalid.add(id);
        descendantsOf(current, id).forEach((d) => invalid.add(d.id));
      });
      if (destId && invalid.has(destId)) {
        toast("You can't move a folder into itself", "error");
        return;
      }
      const movable = current.filter((f) => ids.includes(f.id) && f.parentId !== destId);
      if (!movable.length) return;
      setFiles((fs) =>
        fs.map((f) => (movable.some((m) => m.id === f.id) ? { ...f, parentId: destId, name: uniqueName(destId, f.name, f.id) } : f))
      );
      setSelectionState([]);
      const destName = destId ? current.find((f) => f.id === destId)?.name ?? "folder" : "My Files";
      toast(movable.length === 1 ? `Moved "${movable[0].name}" to ${destName}` : `Moved ${movable.length} items to ${destName}`);
    },
    [toast, uniqueName]
  );

  const copyToClipboard = useCallback<Ctx["copyToClipboard"]>(
    (ids, mode) => {
      setClipboard({ ids, mode });
      toast(`${ids.length === 1 ? "1 item" : ids.length + " items"} ${mode === "copy" ? "copied" : "cut"} to clipboard`, "info");
    },
    [toast]
  );

  const paste = useCallback<Ctx["paste"]>(
    (destId) => {
      const clip = clipRef.current;
      if (!clip) return;
      const dest = destId === undefined ? currentFolderId : destId;
      if (clip.mode === "cut") {
        moveFiles(clip.ids, dest);
        setClipboard(null);
        return;
      }
      const current = filesRef.current;
      const created: FileItem[] = [];
      const now = new Date().toISOString();
      const clone = (f: FileItem, parentId: string | null, top: boolean) => {
        const copy: FileItem = {
          ...f,
          id: newId(),
          parentId,
          name: top ? uniqueName(parentId, f.name.replace(/(\.[^.]+)?$/, (m) => ` - Copy${m}`)) : f.name,
          ownerId: CURRENT_USER,
          modified: now,
          created: now,
          shares: [],
          link: undefined,
          starred: false,
        };
        created.push(copy);
        if (f.kind === "folder") current.filter((c) => c.parentId === f.id).forEach((c) => clone(c, copy.id, false));
      };
      current.filter((f) => clip.ids.includes(f.id)).forEach((f) => clone(f, dest, true));
      setFiles((fs) => [...fs, ...created]);
      toast(`Pasted ${clip.ids.length === 1 ? "1 item" : clip.ids.length + " items"}`);
    },
    [currentFolderId, moveFiles, toast, uniqueName]
  );

  const toggleStar = useCallback<Ctx["toggleStar"]>(
    (id) => {
      const f = filesRef.current.find((x) => x.id === id);
      if (!f) return;
      setFiles((fs) => fs.map((x) => (x.id === id ? { ...x, starred: !x.starred } : x)));
      toast(f.starred ? `Removed "${f.name}" from Favorites` : `Added "${f.name}" to Favorites`, "info");
    },
    [toast]
  );

  const setShares = useCallback<Ctx["setShares"]>((id, shares, link) => {
    setFiles((fs) => fs.map((x) => (x.id === id ? { ...x, shares, link: link === undefined ? x.link : link ?? undefined } : x)));
  }, []);

  const updateLink = useCallback<Ctx["updateLink"]>((id, patch) => {
    setFiles((fs) =>
      fs.map((x) => {
        if (x.id !== id) return x;
        if (patch === null) return { ...x, link: undefined };
        return x.link ? { ...x, link: { ...x.link, ...patch } } : x;
      })
    );
  }, []);

  const addFiles = useCallback<Ctx["addFiles"]>((items) => {
    if (!items.length) return;
    setFiles((fs) => [...fs.filter((f) => !items.some((i) => i.id === f.id)), ...items]);
    setSelectionState(items.map((i) => i.id));
  }, []);

  const openItem = useCallback<Ctx["openItem"]>(
    (id) => {
      const f = filesRef.current.find((x) => x.id === id);
      if (!f) return;
      if (f.kind === "folder") {
        navigate({ page: "files", folderId: f.id });
      } else {
        setFiles((fs) => fs.map((x) => (x.id === id ? { ...x, lastOpened: new Date().toISOString() } : x)));
        setCtxMenu(null);
        setDialog({ type: "preview", id });
      }
    },
    [navigate]
  );

  const downloadItems = useCallback<Ctx["downloadItems"]>(
    (ids) => {
      const picked = ids.map((id) => filesRef.current.find((x) => x.id === id)).filter((f): f is FileItem => !!f);
      const files = picked.filter((f) => f.kind !== "folder");
      if (files.length < picked.length) toast("Downloading folders isn't supported yet", "info");
      if (!files.length) return;
      void (async () => {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return toast("You're signed out. Please sign in again.", "error");
        for (const f of files) {
          try {
            const { downloadUrl } = await getFileLinks(data.session.access_token, f.id);
            // The agent answers with "Content-Disposition: attachment", so this saves the file.
            const a = document.createElement("a");
            a.href = downloadUrl;
            a.rel = "noopener";
            document.body.appendChild(a);
            a.click();
            a.remove();
          } catch (e) {
            toast(`Couldn't download "${f.name}": ${e instanceof Error ? e.message : "unknown error"}`, "error");
          }
        }
        toast(files.length === 1 ? `Downloading "${files[0].name}"` : `Downloading ${files.length} files`, "info");
      })();
    },
    [toast]
  );

  const value = useMemo<Ctx>(
    () => ({
      files,
      trash,
      loc,
      navigate,
      back,
      forward,
      up,
      canBack: hist.i > 0,
      canForward: hist.i < hist.stack.length - 1,
      selection,
      setSelection,
      clickItem,
      toggleSelected,
      viewMode,
      setViewMode,
      sort,
      setSort,
      detailsOpen,
      setDetailsOpen,
      sidebarCollapsed,
      setSidebarCollapsed,
      theme,
      setTheme,
      accent,
      setAccent,
      dialog,
      openDialog,
      closeDialog,
      ctxMenu,
      openContextMenu,
      closeContextMenu,
      toasts,
      toast,
      dismissToast,
      clipboard,
      dragIds,
      setDragIds,
      search,
      setQuery,
      setFilters,
      commitSearch,
      removeRecentSearch,
      clearRecentSearches,
      windowState,
      setWindowState,
      settingsTab,
      setSettingsTab,
      currentFolderId,
      getFile,
      createFolder,
      replaceFiles,
      syncFiles,
      createFile,
      renameFile,
      deleteFiles,
      restoreItem,
      purgeItems,
      emptyTrash,
      refreshFiles,
      moveFiles,
      copyToClipboard,
      paste,
      toggleStar,
      setShares,
      updateLink,
      addFiles,
      openItem,
      downloadItems,
    }),
    [
      files, trash, loc, navigate, back, forward, up, hist, selection, setSelection, clickItem, toggleSelected, viewMode, sort,
      detailsOpen, sidebarCollapsed, theme, accent, dialog, openDialog, closeDialog, ctxMenu, openContextMenu, closeContextMenu,
      toasts, toast, dismissToast, clipboard, dragIds, search, setQuery, setFilters, commitSearch, removeRecentSearch,
      clearRecentSearches, windowState, settingsTab, currentFolderId, getFile, createFolder, replaceFiles, syncFiles, createFile, renameFile, deleteFiles,
      restoreItem, purgeItems, emptyTrash, refreshFiles, moveFiles, copyToClipboard, paste, toggleStar, setShares, updateLink, addFiles,
      openItem, downloadItems,
    ]
  );

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export { ancestorsOf };
export type { MemberId };

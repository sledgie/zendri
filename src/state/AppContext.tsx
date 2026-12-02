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
import { createFolder as agentCreateFolder } from "../lib/agent";
import { toFileItem } from "../lib/files";
import { RECENT_SEARCHES_INIT } from "../data/misc";
import { CURRENT_USER } from "../data/members";
import { ancestorsOf, descendantsOf, kindFromName, pathString } from "../utils/format";

export type DialogState =
  | { type: "newFolder" }
  | { type: "rename"; id: string }
  | { type: "share"; id: string }
  | { type: "move"; ids: string[] }
  | { type: "delete"; ids: string[] }
  | { type: "properties"; id: string }
  | { type: "upload"; initial?: { name: string; size: number }[] }
  | { type: "preview"; id: string }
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
  createFile: (kind: FileKind, parentId?: string | null) => void;
  renameFile: (id: string, name: string) => void;
  deleteFiles: (ids: string[]) => void;
  restoreItem: (id: string) => void;
  purgeItems: (ids: string[]) => void;
  emptyTrash: () => void;
  moveFiles: (ids: string[], destId: string | null) => void;
  copyToClipboard: (ids: string[], mode: "copy" | "cut") => void;
  paste: (destId?: string | null) => void;
  toggleStar: (id: string) => void;
  setShares: (id: string, shares: Share[], link?: FileLink | null) => void;
  updateLink: (id: string, patch: Partial<FileLink> | null) => void;
  uploadFiles: (entries: { name: string; size: number }[], parentId?: string | null) => void;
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
    setSelectionState([]);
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

  const renameFile = useCallback<Ctx["renameFile"]>(
    (id, name) => {
      const f = filesRef.current.find((x) => x.id === id);
      const clean = name.trim();
      if (!f || !clean || clean === f.name) return;
      const final = uniqueName(f.parentId, clean, id);
      setFiles((fs) => fs.map((x) => (x.id === id ? { ...x, name: final, kind: x.kind === "folder" || !final.includes(".") ? x.kind : kindFromName(final), modified: new Date().toISOString() } : x)));
      toast(`Renamed to "${final}"`);
    },
    [toast, uniqueName]
  );

  const restoreItem = useCallback<Ctx["restoreItem"]>(
    (id) => {
      const t = trashRef.current.find((x) => x.file.id === id);
      if (!t) return;
      const parentExists = t.originalParentId === null || filesRef.current.some((f) => f.id === t.originalParentId);
      const parentId = parentExists ? t.originalParentId : null;
      const restored = { ...t.file, parentId, name: uniqueName(parentId, t.file.name) };
      setFiles((fs) => [...fs, restored, ...t.descendants]);
      setTrash((tr) => tr.filter((x) => x.file.id !== id));
      toast(`Restored "${restored.name}" to ${parentExists ? t.originalPath : "My Files"}`);
    },
    [toast, uniqueName]
  );

  const deleteFiles = useCallback<Ctx["deleteFiles"]>(
    (ids) => {
      const current = filesRef.current;
      const targets = current.filter((f) => ids.includes(f.id));
      if (!targets.length) return;
      const items: TrashItem[] = targets.map((f) => ({
        file: f,
        descendants: f.kind === "folder" ? descendantsOf(current, f.id) : [],
        originalParentId: f.parentId,
        originalPath: pathString(current, f.parentId),
        deletedAt: new Date().toISOString(),
      }));
      const remove = new Set<string>();
      items.forEach((t) => {
        remove.add(t.file.id);
        t.descendants.forEach((d) => remove.add(d.id));
      });
      setFiles((fs) => fs.filter((f) => !remove.has(f.id)));
      setTrash((tr) => [...items, ...tr]);
      setSelectionState([]);
      toast(
        targets.length === 1 ? `Moved "${targets[0].name}" to Recycle Bin` : `Moved ${targets.length} items to Recycle Bin`,
        "info",
        {
          label: "Undo",
          run: () => {
            setFiles((fs) => [...fs, ...items.flatMap((t) => [t.file, ...t.descendants])]);
            setTrash((tr) => tr.filter((x) => !items.some((i) => i.file.id === x.file.id)));
          },
        }
      );
    },
    [toast]
  );

  const purgeItems = useCallback<Ctx["purgeItems"]>(
    (ids) => {
      setTrash((tr) => tr.filter((x) => !ids.includes(x.file.id)));
      toast(ids.length === 1 ? "Item permanently deleted" : `${ids.length} items permanently deleted`, "info");
    },
    [toast]
  );
  const emptyTrash = useCallback(() => {
    setTrash([]);
    toast("Recycle Bin emptied", "info");
  }, []);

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

  const uploadFiles = useCallback<Ctx["uploadFiles"]>(
    (entries, parentId) => {
      const pid = parentId === undefined ? currentFolderId : parentId;
      const added = entries.map((e) => {
        const kind = kindFromName(e.name);
        return blank(pid, e.name, kind, e.size);
      });
      setFiles((fs) => [...fs, ...added]);
      setSelectionState(added.map((a) => a.id));
      toast(`Uploaded ${added.length} file${added.length > 1 ? "s" : ""}`);
    },
    [blank, currentFolderId, toast]
  );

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
      const f = filesRef.current.find((x) => x.id === ids[0]);
      toast(ids.length === 1 && f ? `Downloading "${f.name}"…` : `Downloading ${ids.length} items as a .zip…`, "info");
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
      createFile,
      renameFile,
      deleteFiles,
      restoreItem,
      purgeItems,
      emptyTrash,
      moveFiles,
      copyToClipboard,
      paste,
      toggleStar,
      setShares,
      updateLink,
      uploadFiles,
      openItem,
      downloadItems,
    }),
    [
      files, trash, loc, navigate, back, forward, up, hist, selection, setSelection, clickItem, toggleSelected, viewMode, sort,
      detailsOpen, sidebarCollapsed, theme, accent, dialog, openDialog, closeDialog, ctxMenu, openContextMenu, closeContextMenu,
      toasts, toast, dismissToast, clipboard, dragIds, search, setQuery, setFilters, commitSearch, removeRecentSearch,
      clearRecentSearches, windowState, settingsTab, currentFolderId, getFile, createFolder, replaceFiles, createFile, renameFile, deleteFiles,
      restoreItem, purgeItems, emptyTrash, moveFiles, copyToClipboard, paste, toggleStar, setShares, updateLink, uploadFiles,
      openItem, downloadItems,
    ]
  );

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export { ancestorsOf };
export type { MemberId };

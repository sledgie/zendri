import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  Circle,
  CloudUpload,
  Copy,
  Download,
  Eraser,
  FilePlus2,
  FileText,
  Highlighter,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  MousePointer2,
  PanelLeft,
  PanelRight,
  PenLine,
  Redo2,
  Save,
  Scissors,
  Signature,
  Slash,
  Square,
  StickyNote,
  Strikethrough,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../state/AppContext";
import { getFileLinks, replaceFileContents, uploadFile } from "../lib/agent";
import { supabase } from "../lib/supabase";
import { toFileItem } from "../lib/files";
import type { FileItem } from "../types";
import { cn } from "../utils/cn";
import { errorMessage } from "../utils/errorMessage";
import { bake, extractPages } from "./bake";
import { ConfirmDialog, PasswordDialog, SignatureDialog, SpacePicker, SplitDialog, type SplitPlan } from "./Dialogs";
import { uid, viewSize } from "./geometry";
import { useHistory } from "./history";
import { loadImage, rasterizeText, removeWhiteBackground } from "./images";
import { DocumentPanel, ObjectPanel, securityProblem } from "./Inspector";
import { PageView } from "./PageView";
import { NeedsPassword, openPdf, type PDFDocumentProxy, type PDFPageProxy } from "./pdfjs";
import { addObject, baseName, EditorContext, INITIAL_DEFAULTS, newImage, removeObject, type Defaults, type EditorApi, type SavedSignature, type Tool } from "./state";
import { PageMenu, Thumbnails, type MenuItem } from "./Thumbnails";
import { DEFAULT_HEADER_FOOTER, DEFAULT_SECURITY, DEFAULT_WATERMARK, type DocState, type PageRef, type Source } from "./types";
import "./pdf-editor.css";

type Status = { kind: "loading"; message: string } | { kind: "error"; message: string } | { kind: "ready" };
type Modal =
  | { kind: "password"; name: string; wrong: boolean; resolve: (pw: string | null) => void }
  | { kind: "space"; purpose: "pages" | "image" | "watermark" }
  | { kind: "signature" }
  | { kind: "split"; range?: string }
  | { kind: "discard" }
  | null;

const EMPTY_DOC: DocState = { pages: [], objects: [], watermark: DEFAULT_WATERMARK, headerFooter: DEFAULT_HEADER_FOOTER, security: DEFAULT_SECURITY, form: {}, flattenForm: false };

async function token() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("You're signed out. Please sign in again.");
  return data.session.access_token;
}

async function fetchSpaceFile(id: string): Promise<Blob> {
  const { url } = await getFileLinks(await token(), id);
  const res = await fetch(url);
  if (!res.ok) throw new Error("Couldn't read the file from the home PC. Is it switched on?");
  return res.blob();
}

function downloadBlob(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const A4: [number, number] = [595.28, 841.89];

/** pdf.js gives the form's fields as a Map in some versions and a plain object in others. */
const fieldCount = (f: unknown) => (!f ? 0 : f instanceof Map ? f.size : Object.keys(f as object).length);

export default function PdfEditor({ id }: { id: string }) {
  const app = useApp();
  const [file] = useState<FileItem | undefined>(() => app.getFile(id));
  const fileName = file?.name ?? "document.pdf";

  const [status, setStatus] = useState<Status>({ kind: "loading", message: "Opening the PDF…" });
  const history = useHistory<DocState>(EMPTY_DOC);
  const doc = history.state;
  const [sources, setSources] = useState<Source[]>([]);
  const pdfs = useRef(new Map<number, PDFDocumentProxy>());
  const [pageProxies, setPageProxies] = useState(new Map<string, PDFPageProxy>());
  const [meta, setMeta] = useState({ openedWithPassword: false, ownerOnly: false, formFields: false });
  const saved = useRef<DocState>(EMPTY_DOC);

  const [scale, setScale] = useState(1);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [cropping, setCropping] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<string | null>(null);
  const [defaults, setDefaultsState] = useState<Defaults>(INITIAL_DEFAULTS);
  const [signatures, setSignatures] = useState<SavedSignature[]>([]);
  const [modal, setModal] = useState<Modal>(null);
  const [menu, setMenu] = useState<{ items: MenuItem[]; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState<{ label: string; progress?: number } | null>(null);
  const [panel, setPanel] = useState<"edit" | "document">("document");
  const [showThumbs, setShowThumbs] = useState(() => window.innerWidth >= 900);
  const [showPanel, setShowPanel] = useState(() => window.innerWidth >= 1100);
  const [confirmPw, setConfirmPw] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const visibility = useRef(new Map<string, number>());

  const dirty = doc !== saved.current;
  const toast = app.toast;

  // ───────── opening files ─────────

  const askPassword = (name: string, wrong: boolean) => new Promise<string | null>((resolve) => setModal({ kind: "password", name, wrong, resolve }));

  /** Opens a PDF in pdf.js, asking for its password if it has one. Null if the user gives up. */
  const openWithPassword = useCallback(async (bytes: Uint8Array, name: string) => {
    let password: string | undefined;
    for (;;) {
      try {
        const pdf = await openPdf(bytes, password);
        return { pdf, password };
      } catch (e) {
        if (!(e instanceof NeedsPassword)) throw e;
        const pw = await askPassword(name, e.wrong);
        setModal(null);
        if (pw === null) return null;
        password = pw;
      }
    }
  }, []);

  /** Loads every page of a PDF as editor pages. */
  const pagesOf = useCallback(async (pdf: PDFDocumentProxy, sourceId: number) => {
    const refs: PageRef[] = [];
    const proxies: [string, PDFPageProxy][] = [];
    for (let i = 0; i < pdf.numPages; i++) {
      const pg = await pdf.getPage(i + 1);
      const [x1, y1, x2, y2] = pg.view;
      refs.push({ id: uid(), from: { kind: "pdf", source: sourceId, index: i }, width: x2 - x1, height: y2 - y1, baseRotation: pg.rotate, rotation: 0, crop: null });
      proxies.push([`${sourceId}:${i}`, pg]);
    }
    setPageProxies((m) => new Map([...m, ...proxies]));
    return refs;
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!file) throw new Error("This file isn't available any more.");
      const bytes = new Uint8Array(await (await fetchSpaceFile(file.id)).arrayBuffer());
      if (!live) return;
      const opened = await openWithPassword(bytes, file.name);
      if (!live) return;
      if (!opened) return app.closeDialog();
      const { pdf, password } = opened;
      pdfs.current.set(0, pdf);
      setSources([{ id: 0, name: file.name, bytes, password }]);
      const pages = await pagesOf(pdf, 0);
      const perms = await pdf.getPermissions().catch(() => null);
      const fields = await pdf.getFieldObjects().catch(() => null);
      if (!live) return;
      setMeta({ openedWithPassword: !!password, ownerOnly: !password && !!perms, formFields: fieldCount(fields) > 0 });
      const first: DocState = { ...EMPTY_DOC, pages };
      history.reset(first);
      saved.current = first;
      setCurrentPage(pages[0]?.id ?? null);
      // Fit the page width to the screen (but not bigger than 150 %).
      const w = (scroller.current?.clientWidth ?? 800) - 48;
      const widest = Math.max(...pages.slice(0, 5).map((p) => viewSize(p).w));
      setScale(Math.max(0.3, Math.min(1.5, w / widest)));
      setStatus({ kind: "ready" });
    })().catch((e) => live && setStatus({ kind: "error", message: errorMessage(e) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => pdfs.current.forEach((p) => void p.loadingTask.destroy()), []);

  // Ask before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const pageIndex = (pid: string | null) => Math.max(0, doc.pages.findIndex((p) => p.id === pid));
  const current = doc.pages[pageIndex(currentPage)];

  const select = useCallback((sid: string | null) => {
    setSelected(sid);
    if (sid) setPanel("edit");
  }, []);

  const api: EditorApi = {
    fileName,
    doc,
    update: history.set as EditorApi["update"],
    seal: history.seal,
    sources,
    pdfs: pdfs.current,
    scale,
    tool,
    setTool: (t) => {
      setTool(t);
      setEditing(null);
      if (t !== "select") setSelected(null);
    },
    selected,
    select,
    editing,
    setEditing,
    currentPage,
    cropping,
    setCropping: (c) => (setCropping(c), setTool("select")),
    defaults,
    setDefaults: (d) => setDefaultsState((x) => ({ ...x, ...d })),
    toast,
  };


  const onVisible = useCallback((pid: string, ratio: number) => {
    visibility.current.set(pid, ratio);
    let best: string | null = null, max = 0;
    visibility.current.forEach((r, k) => {
      if (r > max) [best, max] = [k, r];
    });
    if (best) setCurrentPage(best);
  }, []);

  const jumpTo = (pid: string) => scroller.current?.querySelector(`[data-page-id="${pid}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });

  const proxyFor = useCallback((p: PageRef) => (p.from.kind === "pdf" ? (pageProxies.get(`${p.from.source}:${p.from.index}`) ?? null) : null), [pageProxies]);

  // Only the first copy of each of the file's own pages shows its form fields.
  const formOwners = useMemo(() => {
    const seen = new Set<number>();
    const owners = new Set<string>();
    for (const p of doc.pages) if (p.from.kind === "pdf" && p.from.source === 0 && !seen.has(p.from.index)) (seen.add(p.from.index), owners.add(p.id));
    return owners;
  }, [doc.pages]);

  // ───────── adding things ─────────

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy({ label });
    try {
      await fn();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const placeImage = async (blob: Blob) => {
    const img = await loadImage(blob);
    if (!current) return;
    const o = newImage(current, img.src, img.width, img.height, "image");
    history.set((d) => addObject(d, o));
    select(o.id);
    jumpTo(current.id);
  };

  const setWatermarkImage = async (blob: Blob) => {
    const img = await loadImage(blob);
    history.set((d) => ({ ...d, watermark: { ...d.watermark, enabled: true, kind: "image", image: img.src, imageRatio: img.height / img.width } }));
  };

  /** New pages from PDFs and pictures, put after page `after`. */
  const addPages = async (items: { name: string; blob: Blob }[], after: number) => {
    const added: PageRef[] = [];
    const newSources: Source[] = [];
    let nextId = Math.max(0, ...sources.map((s) => s.id)) + 1;
    for (const it of items) {
      const isPdf = it.blob.type === "application/pdf" || /\.pdf$/i.test(it.name);
      if (isPdf) {
        const bytes = new Uint8Array(await it.blob.arrayBuffer());
        const opened = await openWithPassword(bytes, it.name);
        if (!opened) continue;
        const sid = nextId++;
        pdfs.current.set(sid, opened.pdf);
        newSources.push({ id: sid, name: it.name, bytes, password: opened.password });
        added.push(...(await pagesOf(opened.pdf, sid)));
      } else {
        const img = await loadImage(it.blob);
        const [w, h] = img.width > img.height ? [A4[1], A4[0]] : A4;
        added.push({ id: uid(), from: { kind: "image", src: img.src }, width: w, height: h, baseRotation: 0, rotation: 0, crop: null });
      }
    }
    if (!added.length) return;
    setSources((s) => [...s, ...newSources]);
    history.set((d) => {
      const list = [...d.pages];
      list.splice(after + 1, 0, ...added);
      return { ...d, pages: list };
    });
    toast(`Added ${added.length} page${added.length === 1 ? "" : "s"}`);
    setTimeout(() => jumpTo(added[0].id), 100);
  };

  const pickDeviceFiles = (accept: string, multiple: boolean, onFiles: (files: File[]) => void) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => input.files?.length && onFiles(Array.from(input.files));
    input.click();
  };

  const openMenu = (anchor: HTMLElement, items: MenuItem[]) => {
    const b = anchor.getBoundingClientRect();
    setMenu({ items, x: Math.min(b.left, window.innerWidth - 240), y: b.bottom + 4 });
  };

  const imageMenu = (anchor: HTMLElement, purpose: "image" | "watermark") =>
    openMenu(anchor, [
      { label: "From this device…", icon: HardDrive, run: () => pickDeviceFiles("image/*", false, ([f]) => run("Adding the picture…", () => (purpose === "image" ? placeImage(f) : setWatermarkImage(f)))) },
      { label: "From Zendri Space…", icon: CloudUpload, run: () => setModal({ kind: "space", purpose }) },
    ]);

  const addPagesMenu = (after: number, anchor: HTMLElement) =>
    openMenu(anchor, [
      {
        label: "Blank page",
        icon: FilePlus2,
        run: () =>
          history.set((d) => {
            const list = [...d.pages];
            list.splice(after + 1, 0, { id: uid(), from: { kind: "blank" }, width: A4[0], height: A4[1], baseRotation: 0, rotation: 0, crop: null });
            return { ...d, pages: list };
          }),
      },
      { label: "PDFs or pictures from this device…", icon: HardDrive, run: () => pickDeviceFiles("application/pdf,.pdf,image/*", true, (fs) => run("Adding pages…", () => addPages(fs.map((f) => ({ name: f.name, blob: f })), after))) },
      { label: "From Zendri Space…", icon: CloudUpload, run: () => setModal({ kind: "space", purpose: "pages" }) },
    ]);

  const onSpacePicked = (files: FileItem[], purpose: "pages" | "image" | "watermark") => {
    setModal(null);
    run(purpose === "pages" ? "Adding pages…" : "Adding the picture…", async () => {
      const blobs = await Promise.all(files.map(async (f) => ({ name: f.name, blob: await fetchSpaceFile(f.id) })));
      if (purpose === "pages") await addPages(blobs, pageIndex(currentPage));
      else if (purpose === "image") await placeImage(blobs[0].blob);
      else await setWatermarkImage(blobs[0].blob);
    });
  };

  const useSignature = (s: SavedSignature, isNew: boolean) => {
    setModal(null);
    if (isNew) setSignatures((l) => [s, ...l]);
    if (!current) return;
    const o = newImage(current, s.src, s.width, s.height, "signature", s.kind === "initials" ? 56 : 150);
    history.set((d) => addObject(d, o));
    select(o.id);
    setTool("select");
    jumpTo(current.id);
  };

  // ───────── saving ─────────

  const checkReady = () => {
    const problem = securityProblem(doc.security, confirmPw);
    if (problem) {
      setPanel("document");
      setShowPanel(true);
      toast(problem, "error");
      return false;
    }
    return true;
  };

  const render = (encrypt = true) => bake(doc, sources, { fileName, rasterizeText, encrypt });

  const save = () => {
    if (!file || !checkReady()) return;
    const state = doc;
    run("Saving…", async () => {
      const bytes = await render();
      setBusy({ label: "Saving…", progress: 0 });
      const row = await replaceFileContents(await token(), file.id, new Blob([bytes as BlobPart], { type: "application/pdf" }), (p) => setBusy({ label: "Saving…", progress: p }));
      const before = app.getFile(file.id);
      app.syncFiles({ upsert: [{ ...(before ?? toFileItem(row)), size: row.size, modified: row.updated_at }] });
      saved.current = state;
      history.seal();
      toast("Saved. The version before your changes is in the Recycle Bin.");
      app.refreshFiles().catch(() => {});
    });
  };

  const saveCopy = () => {
    if (!file || !checkReady()) return;
    run("Saving a copy…", async () => {
      const bytes = await render();
      const name = `${baseName(fileName)} (edited).pdf`;
      const row = await uploadFile(await token(), new File([bytes as BlobPart], name, { type: "application/pdf" }), file.parentId, (p) => setBusy({ label: "Saving a copy…", progress: p }));
      app.addFiles([toFileItem(row)]);
      saved.current = doc;
      toast(`Saved as "${row.name}"`);
    });
  };

  const download = () => {
    if (!checkReady()) return;
    run("Preparing the download…", async () => downloadBlob(await render(), fileName));
  };

  const split = (plan: SplitPlan) => {
    setModal(null);
    if (!checkReady()) return;
    run("Making the new files…", async () => {
      const parts = await extractPages(await render(false), plan.groups, doc.security, sources[0]?.password);
      if (plan.to === "download") return parts.forEach((b, i) => downloadBlob(b, plan.names[i]));
      const t = await token();
      const rows = [];
      for (const [i, b] of parts.entries()) {
        setBusy({ label: `Saving file ${i + 1} of ${parts.length}…`, progress: i / parts.length });
        rows.push(await uploadFile(t, new File([b as BlobPart], plan.names[i], { type: "application/pdf" }), file?.parentId ?? null, () => {}));
      }
      app.addFiles(rows.map(toFileItem));
      toast(rows.length === 1 ? `Saved "${rows[0].name}"` : `Saved ${rows.length} files`);
    });
  };

  const close = () => (dirty ? setModal({ kind: "discard" }) : app.closeDialog());

  // ───────── keyboard ─────────
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    if (modal || status.kind !== "ready") return;
    // An open menu handles its own Escape; don't also close the editor.
    if (e.key === "Escape" && (menu || document.querySelector("[role=menu]"))) return setMenu(null);
    const t = e.target as HTMLElement;
    const typing = t.closest("input, textarea, select, [contenteditable=true]");
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === "s") {
      e.preventDefault();
      if (busy) return; // one save at a time (each Save sends the previous version to the Recycle Bin)
      return e.shiftKey ? saveCopy() : save();
    }
    if (typing) return;
    if (mod && k === "z") return (e.preventDefault(), e.shiftKey ? history.redo() : history.undo());
    if (mod && k === "y") return (e.preventDefault(), history.redo());
    if (mod && (k === "=" || k === "+")) return (e.preventDefault(), setScale((s) => Math.min(4, s * 1.2)));
    if (mod && k === "-") return (e.preventDefault(), setScale((s) => Math.max(0.2, s / 1.2)));
    if (e.key === "Escape") {
      if (cropping) return setCropping(null);
      if (tool !== "select") return setTool("select");
      if (selected) return setSelected(null);
      return close();
    }
    if (!selected) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      history.set((d) => removeObject(d, selected));
      setSelected(null);
      return;
    }
    const step = e.shiftKey ? 10 : 1;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (move) {
      // Arrow keys move in the direction they point on screen.
      e.preventDefault();
      const o = doc.objects.find((x) => x.id === selected);
      const page = doc.pages.find((p) => p.id === o?.pageId);
      if (!o || !page) return;
      const rot = (((page.baseRotation + page.rotation) % 360) + 360) % 360;
      const [dx, dy] = rot === 90 ? [move[1], -move[0]] : rot === 180 ? [-move[0], -move[1]] : rot === 270 ? [-move[1], move[0]] : move;
      history.set(
        (d) => ({
          ...d,
          objects: d.objects.map((x) =>
            x.id !== selected ? x : x.type === "line" ? { ...x, x1: x.x1 + dx, y1: x.y1 + dy, x2: x.x2 + dx, y2: x.y2 + dy } : x.type === "markup" ? { ...x, rects: x.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })) } : { ...x, x: x.x + dx, y: x.y + dy },
          ),
        }),
        `nudge:${selected}`,
      );
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ───────── layout ─────────

  const selectedObj = doc.objects.find((o) => o.id === selected) ?? null;

  const toolGroups: { tool: Tool; label: string; icon: LucideIcon; key?: string }[][] = [
    [{ tool: "select", label: "Select and move", icon: MousePointer2 }],
    [
      { tool: "text", label: "Add text", icon: Type },
      { tool: "image", label: "Add picture", icon: ImageIcon },
      { tool: "signature", label: "Sign", icon: Signature },
      { tool: "date", label: "Add today's date", icon: Calendar },
    ],
    [
      { tool: "highlight", label: "Highlight text", icon: Highlighter },
      { tool: "underline", label: "Underline text", icon: Underline },
      { tool: "strike", label: "Strike through text", icon: Strikethrough },
      { tool: "note", label: "Sticky note", icon: StickyNote },
    ],
    [
      { tool: "pen", label: "Draw", icon: PenLine },
      { tool: "line", label: "Line", icon: Slash },
      { tool: "arrow", label: "Arrow", icon: ArrowUpRight },
      { tool: "rect", label: "Rectangle", icon: Square },
      { tool: "ellipse", label: "Ellipse", icon: Circle },
      { tool: "check", label: "Tick", icon: Check },
      { tool: "cross", label: "Cross", icon: X },
      { tool: "whiteout", label: "White-out (cover something up)", icon: Eraser },
    ],
  ];

  const onTool = (t: Tool, anchor: HTMLElement) => {
    if (t === "image") return imageMenu(anchor, "image");
    if (t === "signature") return setModal({ kind: "signature" });
    api.setTool(t === tool ? "select" : t);
  };

  const hint: Partial<Record<Tool, string>> = {
    text: "Click on the page where the text should go.",
    date: "Click where today's date should go.",
    highlight: "Select text on the page to highlight it.",
    underline: "Select text on the page to underline it.",
    strike: "Select text on the page to strike it through.",
    note: "Click where the note should go.",
    pen: "Draw on the page. Each stroke can be moved afterwards.",
    line: "Drag to draw a line. Hold Shift for straight angles.",
    arrow: "Drag to draw an arrow. Hold Shift for straight angles.",
    rect: "Drag to draw a rectangle. Hold Shift for a square.",
    ellipse: "Drag to draw an ellipse. Hold Shift for a circle.",
    check: "Click to place a tick.",
    cross: "Click to place a cross.",
    whiteout: "Drag over what should be covered with white. Note: the text underneath is only hidden, not deleted.",
  };

  return (
    <EditorContext.Provider value={api}>
      <div className="anim-fade fixed inset-0 z-[70] flex flex-col bg-app text-ink" role="dialog" aria-label={`Edit ${fileName}`}>
        {/* top bar */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-chrome px-2 sm:px-3">
          <IconBtn label="Close editor" icon={X} onClick={close} />
          <div className="flex min-w-0 items-center gap-2">
            <FileText size={18} className="hidden shrink-0 text-danger sm:block" />
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold">{fileName}</div>
              <div className="text-[11.5px] text-ink-3">{status.kind !== "ready" ? "PDF editor" : dirty ? "Unsaved changes" : "All changes saved"}</div>
            </div>
          </div>
          <div className="flex-1" />
          {status.kind === "ready" && (
            <>
              <div className="hidden items-center sm:flex">
                <IconBtn label="Undo (Ctrl+Z)" icon={Undo2} onClick={history.undo} disabled={!history.canUndo} />
                <IconBtn label="Redo (Ctrl+Y)" icon={Redo2} onClick={history.redo} disabled={!history.canRedo} />
              </div>
              <div className="mx-1 hidden h-6 w-px bg-line md:block" />
              <div className="hidden items-center md:flex">
                <IconBtn label="Zoom out" icon={ZoomOut} onClick={() => setScale((s) => Math.max(0.2, s / 1.2))} />
                <button className="w-14 rounded-md py-1 text-center text-[12.5px] text-ink-2 tabular-nums hover:bg-subtle" title="Fit width" onClick={() => setScale(Math.max(0.3, Math.min(3, ((scroller.current?.clientWidth ?? 800) - 48) / (current ? viewSize(current).w : 600))))}>
                  {Math.round(scale * 100)}%
                </button>
                <IconBtn label="Zoom in" icon={ZoomIn} onClick={() => setScale((s) => Math.min(4, s * 1.2))} />
              </div>
              <div className="mx-1 hidden h-6 w-px bg-line md:block" />
              <button className="pdfe-chip hidden sm:inline-flex" onClick={() => setModal({ kind: "split" })}>
                <Scissors size={14} /> Split
              </button>
              <div className="flex">
                <button className="focus-ring flex h-9 items-center gap-1.5 rounded-l-lg bg-brand pr-3 pl-3.5 text-[13.5px] font-medium text-white hover:bg-brand-strong disabled:opacity-50" onClick={save} disabled={!!busy}>
                  <Save size={15} /> Save
                </button>
                <button
                  className="focus-ring flex h-9 items-center rounded-r-lg border-l border-white/25 bg-brand px-2 text-white hover:bg-brand-strong disabled:opacity-50"
                  aria-label="More ways to save"
                  disabled={!!busy}
                  onClick={(e) =>
                    openMenu(e.currentTarget, [
                      { label: "Save (replace the file)", icon: Save, run: save },
                      { label: "Save as a copy", icon: Copy, run: saveCopy },
                      { label: "Download", icon: Download, run: download },
                      { label: "Split or extract pages…", icon: Scissors, run: () => setModal({ kind: "split" }) },
                    ])
                  }
                >
                  <ChevronDown size={15} />
                </button>
              </div>
            </>
          )}
        </header>

        {status.kind === "ready" && (
          <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface px-2">
            <IconBtn label="Pages" icon={PanelLeft} active={showThumbs} onClick={() => setShowThumbs((v) => !v)} />
            <div className="mx-1 h-6 w-px shrink-0 bg-line" />
            {toolGroups.map((g, gi) => (
              <div key={gi} className="flex shrink-0 items-center">
                {g.map((t) => (
                  <IconBtn key={t.tool} label={t.label} icon={t.icon} active={tool === t.tool && t.tool !== "image" && t.tool !== "signature"} onClick={(e) => onTool(t.tool, e.currentTarget)} />
                ))}
                {gi < toolGroups.length - 1 && <div className="mx-1 h-6 w-px bg-line" />}
              </div>
            ))}
            <div className="flex-1" />
            <IconBtn label="Settings panel" icon={PanelRight} active={showPanel} onClick={() => setShowPanel((v) => !v)} />
          </div>
        )}

        <div className="relative flex min-h-0 flex-1">
          {status.kind === "ready" && showThumbs && (
            <aside className="absolute inset-y-0 left-0 z-20 w-[180px] border-r border-line bg-chrome shadow-pop md:static md:shadow-none">
              <Thumbnails pdfPage={proxyFor} onJump={(p) => (jumpTo(p), window.innerWidth < 768 && setShowThumbs(false))} onAddPages={addPagesMenu} onExtract={(i) => setModal({ kind: "split", range: String(i + 1) })} />
            </aside>
          )}

          <main ref={scroller} className="relative min-w-0 flex-1 overflow-auto bg-sunken/60" onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}>
            {status.kind === "loading" && (
              <div className="flex h-full items-center justify-center gap-2 text-ink-2">
                <Loader2 size={18} className="spin" /> {status.message}
              </div>
            )}
            {status.kind === "error" && (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="max-w-sm text-[14px] text-ink">{status.message}</p>
                <button className="pdfe-chip" onClick={() => app.closeDialog()}>
                  Close
                </button>
              </div>
            )}
            {status.kind === "ready" && (
              <div className="mx-auto flex w-max min-w-full flex-col items-center gap-6 px-6 py-6">
                {doc.pages.map((p, i) => (
                  <div key={p.id} className="flex flex-col items-center gap-1.5">
                    <PageView page={p} index={i} pdfPage={proxyFor(p)} formOwner={formOwners.has(p.id) && meta.formFields} onVisible={onVisible} />
                    <span className="text-[11.5px] text-ink-3 tabular-nums">
                      {i + 1} / {doc.pages.length}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {hint[tool] && (
              <div className="pointer-events-none sticky bottom-4 z-10 flex justify-center">
                <div className="rounded-full bg-[#0b1220]/85 px-4 py-2 text-[12.5px] text-white shadow-pop">{hint[tool]}</div>
              </div>
            )}
          </main>

          {status.kind === "ready" && showPanel && (
            <aside className="absolute inset-y-0 right-0 z-20 flex w-[300px] max-w-[88vw] flex-col border-l border-line bg-surface shadow-pop lg:static lg:shadow-none">
              <div className="flex shrink-0 gap-1 border-b border-line p-2">
                {(["edit", "document"] as const).map((k) => (
                  <button key={k} onClick={() => setPanel(k)} aria-pressed={panel === k} className={cn("focus-ring h-8 flex-1 rounded-lg text-[13px] font-medium text-ink-2", panel === k ? "bg-brand-soft text-brand-ink" : "hover:bg-subtle")}>
                    {k === "edit" ? "Selection" : "Document"}
                  </button>
                ))}
                <button className="focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 hover:bg-subtle lg:hidden" aria-label="Hide panel" onClick={() => setShowPanel(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {panel === "edit" ? (
                  selectedObj ? (
                    <ObjectPanel key={selectedObj.id} o={selectedObj} onRemoveWhite={async (src) => (await removeWhiteBackground(src)).src} />
                  ) : (
                    <EmptySelection onSign={() => setModal({ kind: "signature" })} />
                  )
                ) : (
                  <DocumentPanel
                    onPickWatermarkImage={() => {
                      const anchor = document.activeElement as HTMLElement;
                      imageMenu(anchor, "watermark");
                    }}
                    openedWithPassword={meta.openedWithPassword}
                    ownerOnly={meta.ownerOnly}
                    formFields={meta.formFields}
                    confirm={confirmPw}
                    setConfirm={setConfirmPw}
                  />
                )}
              </div>
            </aside>
          )}
        </div>

        {menu && (
          <div className="fixed z-[75]" style={{ left: menu.x, top: menu.y - 4 }}>
            <div className="relative">
              <PageMenu items={menu.items} onClose={() => setMenu(null)} align="left" />
            </div>
          </div>
        )}

        {busy && (
          <div className="fixed inset-0 z-[78] flex items-center justify-center bg-[#0b1220]/30 backdrop-blur-[2px]">
            <div className="flex min-w-64 flex-col gap-3 rounded-2xl bg-surface px-5 py-4 shadow-pop" role="status">
              <div className="flex items-center gap-2 text-[13.5px] text-ink">
                <Loader2 size={16} className="spin text-brand" /> {busy.label}
              </div>
              {busy.progress !== undefined && (
                <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                  <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.round(busy.progress * 100)}%` }} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {modal?.kind === "password" && <PasswordDialog fileName={modal.name} wrong={modal.wrong} onSubmit={(pw) => modal.resolve(pw)} onCancel={() => modal.resolve(null)} />}
      {modal?.kind === "space" && (
        <SpacePicker
          title={modal.purpose === "pages" ? "Add pages from Zendri Space" : "Choose a picture"}
          kinds={modal.purpose === "pages" ? ["pdf", "image"] : ["image"]}
          multiple={modal.purpose === "pages"}
          excludeId={modal.purpose === "pages" ? undefined : file?.id}
          onPick={(fs) => onSpacePicked(fs, modal.purpose)}
          onCancel={() => setModal(null)}
        />
      )}
      {modal?.kind === "signature" && <SignatureDialog saved={signatures} onUse={useSignature} onCancel={() => setModal(null)} />}
      {modal?.kind === "split" && <SplitDialog count={doc.pages.length} baseName={baseName(fileName)} initialRange={modal.range} onRun={split} onCancel={() => setModal(null)} />}
      {modal?.kind === "discard" && (
        <ConfirmDialog title="Close without saving?" message="Your changes to this PDF haven't been saved and will be lost." confirmLabel="Close without saving" danger onConfirm={() => app.closeDialog()} onCancel={() => setModal(null)} />
      )}
    </EditorContext.Provider>
  );
}

function IconBtn({ label, icon: Icon, onClick, disabled, active }: { label: string; icon: LucideIcon; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn("focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-35", active ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-subtle hover:text-ink")}
    >
      <Icon size={18} strokeWidth={1.9} />
    </button>
  );
}

function EmptySelection({ onSign }: { onSign: () => void }) {
  return (
    <div className="space-y-3 text-[13px] leading-relaxed text-ink-2">
      <p>Click something you added to change its colour, size or position. Double-click text to edit it.</p>
      <p>Drag pages in the page list to reorder them; use the buttons under each page to turn or remove it.</p>
      <button className="pdfe-chip" onClick={onSign}>
        <Signature size={14} /> Add a signature
      </button>
    </div>
  );
}


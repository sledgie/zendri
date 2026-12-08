import { createContext, useContext } from "react";
import { textBoxSize } from "./fonts";
import { uid, uprightBox, viewSize } from "./geometry";
import type { PDFDocumentProxy } from "./pdfjs";
import type { DocState, EditorObject, ImageObject, PageRef, Source, TextObject } from "./types";

export type Tool =
  | "select"
  | "text"
  | "date"
  | "image"
  | "signature"
  | "highlight"
  | "underline"
  | "strike"
  | "note"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "pen"
  | "whiteout"
  | "check"
  | "cross";

export const MARKUP_TOOLS: Tool[] = ["highlight", "underline", "strike"];
/** Tools that stay on after use (you usually mark several things in a row). */
export const STICKY_TOOLS: Tool[] = ["pen", "highlight", "underline", "strike"];

/** A signature or initials made in this session; reusable until the editor closes. */
export interface SavedSignature {
  id: string;
  src: string;
  width: number;
  height: number;
  kind: "signature" | "initials";
}

export interface Defaults {
  textColor: string;
  font: TextObject["font"];
  size: number;
  stroke: string;
  strokeWidth: number;
  highlight: string;
  markupLine: string;
  ink: string;
  inkWidth: number;
}

export const INITIAL_DEFAULTS: Defaults = {
  textColor: "#111827",
  font: "Helvetica",
  size: 14,
  stroke: "#d1453b",
  strokeWidth: 2,
  highlight: "#ffe14d",
  markupLine: "#d1453b",
  ink: "#1d3fbf",
  inkWidth: 2,
};

export interface EditorApi {
  fileName: string;
  doc: DocState;
  /** change the document (an undo step; same `group` back to back = one step) */
  update: (fn: (d: DocState) => DocState, group?: string) => void;
  seal: () => void;
  sources: Source[];
  pdfs: Map<number, PDFDocumentProxy>;
  scale: number;
  tool: Tool;
  setTool: (t: Tool) => void;
  selected: string | null;
  select: (id: string | null) => void;
  editing: string | null;
  setEditing: (id: string | null) => void;
  currentPage: string | null;
  cropping: string | null;
  setCropping: (id: string | null) => void;
  defaults: Defaults;
  setDefaults: (d: Partial<Defaults>) => void;
  toast: (message: string, kind?: "success" | "info" | "error") => void;
}

export const EditorContext = createContext<EditorApi | null>(null);
export const useEditor = () => {
  const e = useContext(EditorContext);
  if (!e) throw new Error("useEditor outside the PDF editor");
  return e;
};

// ───────────────────────── document helpers ─────────────────────────

export const patchObject = (d: DocState, id: string, patch: Partial<EditorObject>): DocState => ({
  ...d,
  objects: d.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as EditorObject) : o)),
});

export const removeObject = (d: DocState, id: string): DocState => ({ ...d, objects: d.objects.filter((o) => o.id !== id) });

export const addObject = (d: DocState, o: EditorObject): DocState => ({ ...d, objects: [...d.objects, o] });

export const patchPage = (d: DocState, id: string, patch: Partial<PageRef>): DocState => ({
  ...d,
  pages: d.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)),
});

/** Normalise an angle to (-180, 180]. */
export const normAngle = (a: number) => {
  const r = ((((a + 180) % 360) + 360) % 360) - 180;
  return r === -180 ? 180 : r;
};

/** A new text object whose top-left is at view point (vx, vy), upright as the page is shown. */
export function newText(page: PageRef, vx: number, vy: number, text: string, def: Defaults): TextObject {
  const base = { text, font: def.font, bold: false, italic: false, size: def.size };
  const { w, h } = textBoxSize(base);
  const { cx, cy, rotation } = uprightBox(page, vx + w / 2, vy + h / 2);
  return { id: uid(), pageId: page.id, type: "text", ...base, color: def.textColor, align: "left", x: cx - w / 2, y: cy - h / 2, w, h, rotation: normAngle(rotation), opacity: 1 };
}

/** An image (or signature) placed upright in the middle of a page as shown. */
export function newImage(page: PageRef, src: string, width: number, height: number, role: ImageObject["role"], targetWidth?: number, at?: [number, number]): ImageObject {
  const vs = viewSize(page);
  let w = targetWidth ?? Math.min(width * 0.75, vs.w * 0.5);
  let h = (w * height) / width;
  if (h > vs.h * 0.6) {
    h = vs.h * 0.6;
    w = (h * width) / height;
  }
  const [vx, vy] = at ?? [vs.w / 2, vs.h / 2];
  const { cx, cy, rotation } = uprightBox(page, vx, vy);
  return { id: uid(), pageId: page.id, type: "image", src, role, x: cx - w / 2, y: cy - h / 2, w, h, rotation: normAngle(rotation), opacity: 1 };
}

export const baseName = (name: string) => name.replace(/\.pdf$/i, "");

export const todayText = () => new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

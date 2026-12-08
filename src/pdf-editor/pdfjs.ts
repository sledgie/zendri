import { AnnotationMode, getDocument, GlobalWorkerOptions, PasswordResponses, TextLayer, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

// Fonts, character maps and image decoders pdf.js loads on demand (copied to /pdfjs/ by vite.config.ts).
// The editor runs in the Zendri Space page at /app/, so they sit one folder up.
const assets = (dir: string) => new URL(`../pdfjs/${dir}/`, document.baseURI).href;

export class NeedsPassword extends Error {
  constructor(readonly wrong: boolean) {
    super(wrong ? "That password isn't right." : "This PDF needs a password.");
  }
}

/** Opens a PDF for viewing. Throws NeedsPassword when it's locked. `bytes` is copied, never handed over. */
export async function openPdf(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const task = getDocument({
    // pdf.js takes ownership of (detaches) the buffer it's given, and the bytes are needed again to save.
    data: bytes.slice(),
    password,
    cMapUrl: assets("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: assets("standard_fonts"),
    wasmUrl: assets("wasm"),
    enableXfa: false,
  });
  try {
    return await task.promise;
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err?.name === "PasswordException") throw new NeedsPassword(err.code === PasswordResponses.INCORRECT_PASSWORD);
    throw e;
  }
}

export { AnnotationMode, TextLayer };
export type { PDFDocumentProxy, PDFPageProxy };

/** A form field widget on a page, from pdf.js, in the editor's page space. */
export interface FormWidget {
  id: string;
  name: string;
  kind: "text" | "checkbox" | "radio" | "choice";
  x: number;
  y: number;
  w: number;
  h: number;
  value: string | boolean | string[];
  /** radio: the value this button stands for; checkbox: its "on" value */
  onValue?: string;
  options?: string[];
  multiLine?: boolean;
  multiSelect?: boolean;
  readOnly?: boolean;
  fontSize?: number;
}

interface PdfjsAnnotation {
  id: string;
  subtype: string;
  fieldType?: string;
  fieldName?: string;
  fieldValue?: unknown;
  rect: number[];
  checkBox?: boolean;
  radioButton?: boolean;
  pushButton?: boolean;
  buttonValue?: string;
  exportValue?: string;
  options?: { exportValue: string; displayValue: string }[];
  multiLine?: boolean;
  multiSelect?: boolean;
  readOnly?: boolean;
  hidden?: boolean;
  textPosition?: unknown;
  defaultAppearanceData?: { fontSize?: number };
}

/** The fillable fields on a page. `view` is the page's visible box ([x1, y1, x2, y2], PDF units). */
export async function formWidgets(page: PDFPageProxy): Promise<FormWidget[]> {
  const annots = (await page.getAnnotations({ intent: "display" })) as PdfjsAnnotation[];
  const [vx, , , vy2] = page.view;
  const out: FormWidget[] = [];
  for (const a of annots) {
    if (a.subtype !== "Widget" || !a.fieldName || a.hidden || a.pushButton) continue;
    const [x1, y1, x2, y2] = [Math.min(a.rect[0], a.rect[2]), Math.min(a.rect[1], a.rect[3]), Math.max(a.rect[0], a.rect[2]), Math.max(a.rect[1], a.rect[3])];
    const box = { id: a.id, name: a.fieldName, x: x1 - vx, y: vy2 - y2, w: x2 - x1, h: y2 - y1, readOnly: a.readOnly, fontSize: a.defaultAppearanceData?.fontSize || undefined };
    if (a.fieldType === "Tx") out.push({ ...box, kind: "text", value: String(a.fieldValue ?? ""), multiLine: a.multiLine });
    else if (a.fieldType === "Btn" && a.checkBox) out.push({ ...box, kind: "checkbox", value: !!a.fieldValue && a.fieldValue !== "Off", onValue: a.exportValue });
    else if (a.fieldType === "Btn" && a.radioButton) out.push({ ...box, kind: "radio", value: String(a.fieldValue ?? "") === a.buttonValue, onValue: a.buttonValue });
    else if (a.fieldType === "Ch") {
      const opts = a.options ?? [];
      const display = (v: unknown) => opts.find((o) => o.exportValue === v)?.displayValue ?? String(v ?? "");
      const raw = a.fieldValue;
      const value = a.multiSelect ? (Array.isArray(raw) ? raw : raw ? [raw] : []).map(display) : display(Array.isArray(raw) ? raw[0] : raw);
      out.push({ ...box, kind: "choice", value, options: opts.map((o) => o.displayValue), multiSelect: a.multiSelect });
    }
  }
  return out;
}

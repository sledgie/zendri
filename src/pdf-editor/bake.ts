/**
 * Turns the editor's document model into a real PDF with pdf-lib.
 *
 * The file being edited is modified in place (so its form fields, bookmarks and metadata
 * survive): form values first, then the page list is rebuilt (pages from other PDFs are
 * copied in, images and blank pages are created), then each page gets its rotation, crop,
 * objects, watermark and header/footer, and finally the password, if any.
 */
import {
  BlendMode,
  LineCapStyle,
  PDFCheckBox,
  PDFDocument,
  PDFDict,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFPage,
  PDFRadioGroup,
  PDFStream,
  PDFTextField,
  degrees,
  rgb,
  type PDFFont,
  type PDFImage,
} from "@cantoo/pdf-lib";
import { BASELINE, LINE_HEIGHT, encodable, standardFont } from "./fonts";
import { parseRange, totalRotation, viewSize, viewToPage, watermarkCentres } from "./geometry";
import type { Color, DocState, EditorObject, FontFamily, PageRef, Security, Source, TextObject } from "./types";

export interface BakeOptions {
  /** for {name} in headers and footers */
  fileName: string;
  /** shown as the author of sticky notes */
  author?: string;
  /** apply the password settings (false when the result is split up afterwards) */
  encrypt?: boolean;
  /** draws text the built-in fonts can't (e.g. Chinese) as a PNG; without it such text is skipped */
  rasterizeText?: (o: TextObject) => Promise<Uint8Array>;
  now?: Date;
}

export class BakeError extends Error {}

// ───────────────────────── small helpers ─────────────────────────

export function hexToRgb(hex: Color) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function dataUrlBytes(url: string): Uint8Array {
  const comma = url.indexOf(",");
  const bin = atob(url.slice(comma + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const randomPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");

/** The page's original crop box in PDF space (what page-space coordinates are measured from). */
interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Page space (y down) → PDF space (y up). */
const toPdf = (f: Frame, x: number, y: number): [number, number] => [f.x + x, f.y + f.h - y];

/**
 * For a box at (x, y, w, h) in page space turned `rotation`° clockwise about its centre:
 * maps points in the box's own frame (origin bottom-left, y up) to PDF space, plus the
 * counter-clockwise angle pdf-lib should rotate drawings by.
 */
function boxFrame(f: Frame, x: number, y: number, w: number, h: number, rotation: number) {
  const [cx, cy] = toPdf(f, x + w / 2, y + h / 2);
  const a = (-rotation * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return {
    angle: degrees(-rotation),
    centre: [cx, cy] as [number, number],
    at: (lx: number, ly: number): [number, number] => [cx + (lx - w / 2) * cos - (ly - h / 2) * sin, cy + (lx - w / 2) * sin + (ly - h / 2) * cos],
  };
}

class Fonts {
  private cache = new Map<string, Promise<PDFFont>>();
  constructor(private doc: PDFDocument) {}
  get(family: FontFamily, bold = false, italic = false) {
    const name = standardFont(family, bold, italic);
    let f = this.cache.get(name);
    if (!f) this.cache.set(name, (f = this.doc.embedFont(name)));
    return f;
  }
}

class Images {
  private cache = new Map<string, Promise<PDFImage>>();
  constructor(private doc: PDFDocument) {}
  get(src: string) {
    let img = this.cache.get(src);
    if (!img) {
      const bytes = dataUrlBytes(src);
      img = src.startsWith("data:image/png") ? this.doc.embedPng(bytes) : this.doc.embedJpg(bytes);
      this.cache.set(src, img);
    }
    return img;
  }
}

/** Lines of text inside a box, in the box's own frame (same layout as the editor shows). */
async function drawTextLines(
  page: PDFPage,
  font: PDFFont,
  frame: ReturnType<typeof boxFrame>,
  o: { text: string; size: number; font: FontFamily; color: Color; align: "left" | "center" | "right"; opacity: number },
  w: number,
  h: number,
) {
  const lh = o.size * LINE_HEIGHT;
  o.text.split("\n").forEach((line, i) => {
    if (!line) return;
    const lw = font.widthOfTextAtSize(line, o.size);
    const lx = o.align === "center" ? (w - lw) / 2 : o.align === "right" ? w - lw : 0;
    const ly = h - (i * lh + BASELINE[o.font] * o.size);
    const [x, y] = frame.at(lx, ly);
    page.drawText(line, { x, y, size: o.size, font, color: hexToRgb(o.color), opacity: o.opacity, rotate: frame.angle });
  });
}

// ───────────────────────── objects ─────────────────────────

async function drawObject(page: PDFPage, f: Frame, o: EditorObject, fonts: Fonts, images: Images, opts: BakeOptions, doc: PDFDocument) {
  switch (o.type) {
    case "text": {
      if (!o.text.trim()) return;
      const frame = boxFrame(f, o.x, o.y, o.w, o.h, o.rotation);
      if (!encodable(o.text, o.font)) {
        if (!opts.rasterizeText) return;
        const img = await doc.embedPng(await opts.rasterizeText(o));
        const [x, y] = frame.at(0, 0);
        page.drawImage(img, { x, y, width: o.w, height: o.h, rotate: frame.angle, opacity: o.opacity });
        return;
      }
      await drawTextLines(page, await fonts.get(o.font, o.bold, o.italic), frame, o, o.w, o.h);
      return;
    }
    case "image": {
      const frame = boxFrame(f, o.x, o.y, o.w, o.h, o.rotation);
      const [x, y] = frame.at(0, 0);
      page.drawImage(await images.get(o.src), { x, y, width: o.w, height: o.h, rotate: frame.angle, opacity: o.opacity });
      return;
    }
    case "shape": {
      const frame = boxFrame(f, o.x, o.y, o.w, o.h, o.rotation);
      const border = o.stroke ? { borderColor: hexToRgb(o.stroke), borderWidth: o.strokeWidth, borderOpacity: o.opacity } : {};
      const fill = o.fill ? { color: hexToRgb(o.fill), opacity: o.opacity } : {};
      if (o.shape === "rect") {
        const [x, y] = frame.at(0, 0);
        page.drawRectangle({ x, y, width: o.w, height: o.h, rotate: frame.angle, ...border, ...fill });
      } else if (o.shape === "ellipse") {
        page.drawEllipse({ x: frame.centre[0], y: frame.centre[1], xScale: o.w / 2, yScale: o.h / 2, rotate: frame.angle, ...border, ...fill });
      } else {
        const { w, h } = o;
        const path =
          o.shape === "check"
            ? `M ${w * 0.08} ${h * 0.55} L ${w * 0.38} ${h * 0.88} L ${w * 0.94} ${h * 0.12}`
            : `M ${w * 0.12} ${h * 0.12} L ${w * 0.88} ${h * 0.88} M ${w * 0.88} ${h * 0.12} L ${w * 0.12} ${h * 0.88}`;
        const [x, y] = frame.at(0, h);
        page.drawSvgPath(path, {
          x,
          y,
          rotate: frame.angle,
          borderColor: hexToRgb(o.stroke ?? "#000000"),
          borderWidth: o.strokeWidth,
          borderOpacity: o.opacity,
          borderLineCap: LineCapStyle.Round,
        });
      }
      return;
    }
    case "line": {
      const start = toPdf(f, o.x1, o.y1);
      const end = toPdf(f, o.x2, o.y2);
      const style = { thickness: o.width, color: hexToRgb(o.color), opacity: o.opacity, lineCap: LineCapStyle.Round };
      page.drawLine({ start: { x: start[0], y: start[1] }, end: { x: end[0], y: end[1] }, ...style });
      if (o.arrow) {
        const dx = end[0] - start[0], dy = end[1] - start[1];
        const len = Math.hypot(dx, dy) || 1;
        const head = Math.min(len * 0.6, Math.max(8, o.width * 4));
        for (const side of [1, -1]) {
          const a = Math.atan2(dy, dx) + Math.PI + side * 0.5;
          page.drawLine({ start: { x: end[0], y: end[1] }, end: { x: end[0] + head * Math.cos(a), y: end[1] + head * Math.sin(a) }, ...style });
        }
      }
      return;
    }
    case "ink": {
      const path = o.strokes
        .filter((s) => s.length)
        .map((s) => (s.length === 1 ? [s[0], [s[0][0] + 0.01, s[0][1]]] : s).map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" "))
        .join(" ");
      if (!path) return;
      const frame = boxFrame(f, o.x, o.y, o.w, o.h, o.rotation);
      const [x, y] = frame.at(0, o.h);
      page.drawSvgPath(path, { x, y, rotate: frame.angle, borderColor: hexToRgb(o.color), borderWidth: o.width, borderOpacity: o.opacity, borderLineCap: LineCapStyle.Round });
      return;
    }
    case "markup": {
      for (const r of o.rects) {
        const [x, top] = toPdf(f, r.x, r.y);
        const y = top - r.h;
        if (o.style === "highlight") {
          page.drawRectangle({ x, y, width: r.w, height: r.h, color: hexToRgb(o.color), opacity: 0.4, blendMode: BlendMode.Multiply });
        } else {
          const ly = o.style === "underline" ? y + r.h * 0.07 : y + r.h * 0.45;
          page.drawLine({ start: { x, y: ly }, end: { x: x + r.w, y: ly }, thickness: Math.max(0.75, r.h * 0.07), color: hexToRgb(o.color) });
        }
      }
      return;
    }
    case "note": {
      // A real comment ("sticky note") annotation, which PDF readers show as an icon.
      const [x1, y2] = toPdf(f, o.x, o.y);
      const [x2, y1] = toPdf(f, o.x + o.w, o.y + o.h);
      const c = hexToRgb(o.color);
      const annot = doc.context.obj({
        Type: "Annot",
        Subtype: "Text",
        Rect: [x1, y1, x2, y2],
        Contents: PDFHexString.fromText(o.text),
        T: PDFHexString.fromText(opts.author ?? ""),
        Name: "Comment",
        C: [c.red, c.green, c.blue],
        F: 4,
        Open: false,
      });
      page.node.addAnnot(doc.context.register(annot));
      return;
    }
  }
}

// ───────────────────────── page decorations ─────────────────────────

/** One line of text drawn upright on the page as shown, centred at (vx, vy) in view space. */
async function drawViewText(page: PDFPage, ref: PageRef, f: Frame, font: PDFFont, family: FontFamily, text: string, size: number, color: Color, opacity: number, vx: number, vy: number, viewAngleCcw = 0) {
  const w = font.widthOfTextAtSize(text, size);
  const h = size * LINE_HEIGHT;
  const [cx, cy] = viewToPage(ref, vx, vy);
  const rotation = -viewAngleCcw - totalRotation(ref);
  await drawTextLines(page, font, boxFrame(f, cx - w / 2, cy - h / 2, w, h, rotation), { text, size, font: family, color, align: "left", opacity }, w, h);
}

async function drawWatermark(page: PDFPage, ref: PageRef, f: Frame, state: DocState, fonts: Fonts, images: Images) {
  const wm = state.watermark;
  const vs = viewSize(ref);
  if (wm.kind === "image") {
    if (!wm.image) return;
    const img = await images.get(wm.image);
    const w = vs.w * wm.scale;
    const h = (w * img.height) / img.width;
    for (const [vx, vy] of watermarkCentres(wm.layout, "image", vs, w, h, wm.angle)) {
      const [cx, cy] = viewToPage(ref, vx, vy);
      const frame = boxFrame(f, cx - w / 2, cy - h / 2, w, h, -wm.angle - totalRotation(ref));
      const [x, y] = frame.at(0, 0);
      page.drawImage(img, { x, y, width: w, height: h, rotate: frame.angle, opacity: wm.opacity });
    }
    return;
  }

  if (!wm.text.trim() || !encodable(wm.text)) return;
  const font = await fonts.get(wm.font, wm.bold);
  const centres = watermarkCentres(wm.layout, "text", vs, font.widthOfTextAtSize(wm.text, wm.size), wm.size, wm.angle);
  for (const [vx, vy] of centres) await drawViewText(page, ref, f, font, wm.font, wm.text, wm.size, wm.color, wm.opacity, vx, vy, wm.angle);
}

export function fillTokens(text: string, n: number, total: number, name: string, now: Date) {
  return text
    .split("{n}").join(String(n))
    .split("{total}").join(String(total))
    .split("{name}").join(name.replace(/\.pdf$/i, ""))
    .split("{date}").join(now.toLocaleDateString());
}

async function drawHeaderFooter(page: PDFPage, ref: PageRef, f: Frame, index: number, count: number, state: DocState, fonts: Fonts, opts: BakeOptions) {
  const hf = state.headerFooter;
  const font = await fonts.get("Helvetica");
  const vs = viewSize(ref);
  const now = opts.now ?? new Date();
  const slots: [string, "left" | "center" | "right", "top" | "bottom"][] = [
    [hf.headerLeft, "left", "top"],
    [hf.headerCenter, "center", "top"],
    [hf.headerRight, "right", "top"],
    [hf.footerLeft, "left", "bottom"],
    [hf.footerCenter, "center", "bottom"],
    [hf.footerRight, "right", "bottom"],
  ];
  for (const [raw, side, edge] of slots) {
    if (!raw.trim()) continue;
    const text = fillTokens(raw, index + hf.startAt, count + hf.startAt - 1, opts.fileName, now);
    if (!encodable(text)) continue;
    const w = font.widthOfTextAtSize(text, hf.size);
    const vx = side === "left" ? hf.margin + w / 2 : side === "right" ? vs.w - hf.margin - w / 2 : vs.w / 2;
    const half = (hf.size * LINE_HEIGHT) / 2;
    const vy = edge === "top" ? hf.margin + half : vs.h - hf.margin - half;
    await drawViewText(page, ref, f, font, "Helvetica", text, hf.size, hf.color, 1, vx, vy);
  }
}

// ───────────────────────── forms and security ─────────────────────────

function applyForm(doc: PDFDocument, state: DocState) {
  const names = Object.keys(state.form);
  if (!names.length && !state.flattenForm) return;
  const form = doc.getForm();
  for (const name of names) {
    const field = form.getFieldMaybe(name);
    const v = state.form[name];
    if (!field) continue;
    if (field instanceof PDFTextField) field.setText(String(v ?? ""));
    else if (field instanceof PDFCheckBox) v ? field.check() : field.uncheck();
    else if (field instanceof PDFRadioGroup) v ? field.select(String(v)) : field.clear();
    else if (field instanceof PDFDropdown) Array.isArray(v) ? field.select(v) : v ? field.select(String(v)) : field.clear();
    else if (field instanceof PDFOptionList) field.select(Array.isArray(v) ? v : String(v));
  }
  if (state.flattenForm) form.flatten();
}

/** Puts the password settings on a document. `openedWith` is the password the original needed. */
/**
 * A file opened with its password is decrypted in memory, but its old cross-reference streams
 * (which name the old /Encrypt dictionary) and that dictionary are still in it as plain objects.
 * Readers would take the saved file as encrypted again, so remove them.
 */
function stripOldEncryption(doc: PDFDocument) {
  const ctx = doc.context;
  ctx.trailerInfo.Encrypt = undefined;
  const name = (k: string) => PDFName.of(k);
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : obj instanceof PDFStream ? obj.dict : null;
    if (!dict) continue;
    const isXref = dict.get(name("Type")) === name("XRef");
    const isEncrypt = dict.get(name("Filter")) === name("Standard") && dict.has(name("O")) && dict.has(name("U"));
    if (isXref || isEncrypt) ctx.delete(ref);
  }
}

export function applySecurity(doc: PDFDocument, sec: Security, openedWith?: string) {
  stripOldEncryption(doc);
  if (sec.mode === "none") return;
  if (sec.mode === "keep") {
    if (openedWith) doc.encrypt({ userPassword: openedWith, ownerPassword: openedWith });
    return;
  }
  if (!sec.userPassword && !sec.restrict) throw new BakeError("Enter a password, or choose what people may not do with the file.");
  const p = sec.permissions;
  doc.encrypt({
    userPassword: sec.userPassword || undefined,
    ownerPassword: sec.ownerPassword || sec.userPassword || randomPassword(),
    permissions: sec.restrict
      ? {
          printing: p.printing ? "highResolution" : false,
          copying: p.copying,
          modifying: p.modifying,
          annotating: p.annotating,
          fillingForms: p.fillingForms,
          documentAssembly: p.modifying,
          contentAccessibility: true,
        }
      : { printing: "highResolution", copying: true, modifying: true, annotating: true, fillingForms: true, documentAssembly: true, contentAccessibility: true },
  });
}

// ───────────────────────── the whole document ─────────────────────────

/**
 * Opens a PDF for editing. Files that are restricted but open without a password (an "owner
 * password" only, common for statements and official forms) are decrypted with the empty password.
 */
export async function loadPdf(bytes: Uint8Array, password?: string) {
  try {
    return await PDFDocument.load(bytes, { password, updateMetadata: false });
  } catch (e) {
    if (password === undefined && isEncryptedError(e)) return PDFDocument.load(bytes, { password: "", updateMetadata: false });
    throw e;
  }
}

/** The box pdf.js shows (crop box clipped to the media box): page space is measured from its top-left. */
export function pageFrame(page: PDFPage) {
  const c = page.getCropBox();
  const m = page.getMediaBox();
  const x1 = Math.max(c.x, m.x), y1 = Math.max(c.y, m.y);
  const x2 = Math.min(c.x + c.width, m.x + m.width), y2 = Math.min(c.y + c.height, m.y + m.height);
  return x2 > x1 && y2 > y1 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : { x: m.x, y: m.y, w: m.width, h: m.height };
}

export async function bake(state: DocState, sources: Source[], opts: BakeOptions): Promise<Uint8Array> {
  if (!state.pages.length) throw new BakeError("The document has no pages left.");
  const base = sources[0];
  const doc = await loadPdf(base.bytes, base.password);
  const fonts = new Fonts(doc);
  const images = new Images(doc);

  applyForm(doc, state);

  // Rebuild the page list: reuse the original pages, copy in pages from other PDFs (one copy per
  // file, so their shared fonts and images are copied once), make new ones.
  const original = doc.getPages();
  const used = new Set<number>();
  const wanted = new Map<number, number[]>(); // source id -> page indexes to copy
  state.pages.forEach((ref) => {
    const from = ref.from;
    if (from.kind !== "pdf") return;
    if (from.source === 0 && !used.has(from.index)) used.add(from.index);
    else wanted.set(from.source, [...(wanted.get(from.source) ?? []), from.index]);
  });
  const copies = new Map<number, PDFPage[]>();
  for (const [id, indexes] of wanted) {
    const src = sources.find((s) => s.id === id);
    if (!src) throw new BakeError("A merged file is missing.");
    const other = id === 0 ? doc : await loadPdf(src.bytes, src.password);
    copies.set(id, await doc.copyPages(other, indexes));
  }
  used.clear();
  const pages: PDFPage[] = [];
  for (const ref of state.pages) {
    const from = ref.from;
    if (from.kind === "pdf" && from.source === 0 && !used.has(from.index)) {
      used.add(from.index);
      pages.push(original[from.index]);
    } else if (from.kind === "pdf") {
      pages.push(copies.get(from.source)!.shift()!);
    } else {
      const page = PDFPage.create(doc);
      page.setSize(ref.width, ref.height);
      if (from.kind === "image") {
        const img = await images.get(from.src);
        const margin = 24;
        const s = Math.min((ref.width - margin * 2) / img.width, (ref.height - margin * 2) / img.height);
        page.drawImage(img, { x: (ref.width - img.width * s) / 2, y: (ref.height - img.height * s) / 2, width: img.width * s, height: img.height * s });
      }
      pages.push(page);
    }
  }
  // Empty the page tree, then insert the pages in their new order. removePage() also deletes the
  // page object, so put back the ones being kept; deleted pages stay gone (and out of the file).
  const keep = new Set(pages.map((p) => p.ref));
  for (let i = doc.getPageCount() - 1; i >= 0; i--) {
    const p = doc.getPage(i);
    doc.removePage(i);
    if (keep.has(p.ref)) doc.context.assign(p.ref, p.node);
  }
  pages.forEach((p, i) => doc.insertPage(i, p));

  const wmPages = new Set(state.watermark.enabled ? parseRange(state.watermark.pages, pages.length) : []);
  const hfPages = new Set(state.headerFooter.enabled ? parseRange(state.headerFooter.pages, pages.length) : []);
  const byPage = new Map<string, EditorObject[]>();
  for (const o of state.objects) byPage.set(o.pageId, [...(byPage.get(o.pageId) ?? []), o]);

  for (const [i, ref] of state.pages.entries()) {
    const page = pages[i];
    const f: Frame = ref.from.kind === "pdf" ? pageFrame(page) : { x: 0, y: 0, w: ref.width, h: ref.height };
    page.setRotation(degrees(totalRotation(ref)));
    if (ref.crop) {
      const c = ref.crop;
      page.setCropBox(f.x + c.x, f.y + f.h - c.y - c.h, c.w, c.h);
    }
    for (const o of byPage.get(ref.id) ?? []) await drawObject(page, f, o, fonts, images, opts, doc);
    if (wmPages.has(i)) await drawWatermark(page, ref, f, state, fonts, images);
    if (hfPages.has(i)) await drawHeaderFooter(page, ref, f, i, pages.length, state, fonts, opts);
  }

  doc.setModificationDate(opts.now ?? new Date());
  stripOldEncryption(doc);
  if (opts.encrypt !== false) applySecurity(doc, state.security, base.password);
  return doc.save();
}

/** Split a finished (unencrypted) PDF into new files, one per group of 0-based page indexes. */
export async function extractPages(bytes: Uint8Array, groups: number[][], sec: Security, openedWith?: string): Promise<Uint8Array[]> {
  const src = await PDFDocument.load(bytes);
  const out: Uint8Array[] = [];
  for (const group of groups) {
    const doc = await PDFDocument.create();
    for (const p of await doc.copyPages(src, group)) doc.addPage(p);
    applySecurity(doc, sec, openedWith);
    out.push(await doc.save());
  }
  return out;
}

/** True if the bytes are a PDF that needs a password to open. */
export function isEncryptedError(e: unknown) {
  const msg = String((e as Error)?.message ?? e);
  return (e as Error)?.name === "EncryptedPDFError" || /encrypt|password/i.test(msg);
}


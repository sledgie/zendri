import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, StandardFonts, PDFTextField, PDFCheckBox } from "@cantoo/pdf-lib";
import { bake, extractPages, fillTokens } from "../../src/pdf-editor/bake";
import { pageToView, parseRange, splitEvery, viewSize, viewToPage } from "../../src/pdf-editor/geometry";
import { encodable, textBoxSize } from "../../src/pdf-editor/fonts";
import {
  DEFAULT_HEADER_FOOTER,
  DEFAULT_SECURITY,
  DEFAULT_WATERMARK,
  type DocState,
  type PageRef,
  type Source,
} from "../../src/pdf-editor/types";

// 1×1 red PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

async function samplePdf({ pages = 3, form = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([600, 800]);
    p.drawText(`Original page ${i + 1}`, { x: 50, y: 700, size: 20, font });
  }
  if (form) {
    const f = doc.getForm();
    const name = f.createTextField("name");
    name.addToPage(doc.getPage(0), { x: 50, y: 600, width: 200, height: 24 });
    const agree = f.createCheckBox("agree");
    agree.addToPage(doc.getPage(0), { x: 50, y: 560, width: 16, height: 16 });
  }
  return doc.save();
}

const page = (id: string, index: number, extra: Partial<PageRef> = {}, source = 0): PageRef => ({
  id,
  from: { kind: "pdf", source, index },
  width: 600,
  height: 800,
  baseRotation: 0,
  rotation: 0,
  crop: null,
  ...extra,
});

const state = (pages: PageRef[], extra: Partial<DocState> = {}): DocState => ({
  pages,
  objects: [],
  watermark: DEFAULT_WATERMARK,
  headerFooter: DEFAULT_HEADER_FOOTER,
  security: DEFAULT_SECURITY,
  form: {},
  flattenForm: false,
  ...extra,
});

const pageTexts = async (bytes: Uint8Array, password?: string) => {
  const doc = await PDFDocument.load(bytes, { password });
  return doc.getPages().map((p) => {
    const contents = p.node.Contents();
    return contents ? contents.toString().length : 0;
  });
};

describe("geometry", () => {
  const p = page("a", 0, { width: 600, height: 800 });
  it("maps the page as shown to page space for every rotation", () => {
    for (const rotation of [0, 90, 180, 270]) {
      const r = { ...p, rotation };
      const vs = viewSize(r);
      expect(vs.w * vs.h).toBe(600 * 800);
      for (const [x, y] of [[0, 0], [10, 20], [599, 799], [300, 400]]) {
        const [vx, vy] = pageToView(r, x, y);
        expect(vx).toBeGreaterThanOrEqual(0);
        expect(vx).toBeLessThanOrEqual(vs.w);
        const [bx, by] = viewToPage(r, vx, vy);
        expect(bx).toBeCloseTo(x, 9);
        expect(by).toBeCloseTo(y, 9);
      }
    }
    // Turned a quarter clockwise: the page's top-left corner is now at the top-right.
    expect(pageToView({ ...p, rotation: 90 }, 0, 0)).toEqual([800, 0]);
  });

  it("measures from the crop", () => {
    const r = { ...p, crop: { x: 100, y: 50, w: 200, h: 300 } };
    expect(viewSize(r)).toEqual({ w: 200, h: 300 });
    expect(viewToPage(r, 0, 0)).toEqual([100, 50]);
  });

  it("parses page ranges", () => {
    expect(parseRange("", 4)).toEqual([0, 1, 2, 3]);
    expect(parseRange("1-2, 4", 5)).toEqual([0, 1, 3]);
    expect(parseRange("3-", 5)).toEqual([2, 3, 4]);
    expect(parseRange("2,2,9", 3)).toEqual([1]);
    expect(() => parseRange("a-b", 3)).toThrow();
    expect(splitEvery(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
  });

  it("sizes text boxes with the PDF font's own widths", () => {
    const one = textBoxSize({ text: "Hello", font: "Helvetica", bold: false, italic: false, size: 20 });
    const two = textBoxSize({ text: "Hello\nworld!!", font: "Helvetica", bold: false, italic: false, size: 20 });
    expect(one.h).toBeCloseTo(24, 9);
    expect(two.h).toBeCloseTo(48, 9);
    expect(two.w).toBeGreaterThan(one.w);
    expect(encodable("Café déjà vu")).toBe(true);
    expect(encodable("你好")).toBe(false);
  });

  it("fills header and footer tokens", () => {
    expect(fillTokens("Page {n} of {total} · {name}", 2, 9, "Contract.pdf", new Date(2026, 0, 2))).toBe("Page 2 of 9 · Contract");
  });
});

describe("bake", () => {
  it("reorders, deletes, rotates, crops and inserts pages", async () => {
    const src: Source[] = [{ id: 0, name: "a.pdf", bytes: await samplePdf() }];
    const st = state([
      page("p3", 2, { rotation: 90 }),
      page("p1", 0, { crop: { x: 50, y: 100, w: 300, h: 400 } }),
      { id: "blank", from: { kind: "blank" }, width: 300, height: 300, baseRotation: 0, rotation: 0, crop: null },
      { id: "img", from: { kind: "image", src: PNG }, width: 595, height: 842, baseRotation: 0, rotation: 0, crop: null },
    ]);
    const out = await PDFDocument.load(await bake(st, src, { fileName: "a.pdf" }));
    const pages = out.getPages();
    expect(pages).toHaveLength(4);
    expect(pages[0].getRotation().angle).toBe(90);
    const crop = pages[1].getCropBox();
    expect([crop.x, crop.y, crop.width, crop.height]).toEqual([50, 300, 300, 400]);
    expect(pages[2].getSize()).toEqual({ width: 300, height: 300 });
    expect(pages[3].getSize()).toEqual({ width: 595, height: 842 });
  });

  it("merges pages from another PDF", async () => {
    const src: Source[] = [
      { id: 0, name: "a.pdf", bytes: await samplePdf({ pages: 1 }) },
      { id: 1, name: "b.pdf", bytes: await samplePdf({ pages: 2 }) },
    ];
    const st = state([page("a1", 0), page("b2", 1, {}, 1), page("b1", 0, {}, 1)]);
    const out = await PDFDocument.load(await bake(st, src, { fileName: "a.pdf" }));
    expect(out.getPageCount()).toBe(3);
  });

  it("draws objects, watermark and page numbers onto the pages", async () => {
    const src: Source[] = [{ id: 0, name: "a.pdf", bytes: await samplePdf({ pages: 2 }) }];
    const before = await pageTexts(src[0].bytes);
    const st = state([page("p1", 0), page("p2", 1)], {
      objects: [
        { id: "t", pageId: "p1", type: "text", text: "Signed\nby me", x: 50, y: 50, w: 100, h: 40, rotation: 15, opacity: 1, font: "Times", bold: true, italic: false, size: 16, color: "#112233", align: "center" },
        { id: "i", pageId: "p1", type: "image", src: PNG, role: "signature", x: 300, y: 600, w: 120, h: 40, rotation: 0, opacity: 1 },
        { id: "s", pageId: "p1", type: "shape", shape: "check", x: 10, y: 10, w: 20, h: 20, rotation: 0, opacity: 1, stroke: "#000000", fill: null, strokeWidth: 2 },
        { id: "e", pageId: "p1", type: "shape", shape: "ellipse", x: 10, y: 40, w: 60, h: 20, rotation: 30, opacity: 0.5, stroke: "#ff0000", fill: "#ffff00", strokeWidth: 1 },
        { id: "l", pageId: "p1", type: "line", x1: 10, y1: 10, x2: 200, y2: 100, arrow: true, color: "#ff0000", width: 2, opacity: 1 },
        { id: "k", pageId: "p1", type: "ink", strokes: [[[0, 0], [10, 10], [20, 5]]], x: 100, y: 100, w: 20, h: 10, rotation: 0, opacity: 1, color: "#0000ff", width: 2 },
        { id: "m", pageId: "p1", type: "markup", style: "highlight", rects: [{ x: 50, y: 80, w: 150, h: 22 }], color: "#ffe14d" },
        { id: "u", pageId: "p1", type: "markup", style: "underline", rects: [{ x: 50, y: 80, w: 150, h: 22 }], color: "#d1453b" },
        { id: "n", pageId: "p1", type: "note", text: "Check this clause", x: 500, y: 40, w: 20, h: 20, rotation: 0, opacity: 1, color: "#f5c542" },
      ],
      watermark: { ...DEFAULT_WATERMARK, enabled: true, layout: "tile", pages: "2" },
      headerFooter: { ...DEFAULT_HEADER_FOOTER, enabled: true, headerRight: "{name}" },
    });
    const bytes = await bake(st, src, { fileName: "a.pdf", author: "Abby" });
    const out = await PDFDocument.load(bytes);
    const after = await pageTexts(bytes);
    expect(after[0]).toBeGreaterThanOrEqual(before[0]); // content arrays grew (pdf-lib appends streams)
    const annots = out.getPage(0).node.Annots();
    expect(annots?.size()).toBe(1);
    const note = out.context.lookup(annots!.get(0)) as unknown as { get: (n: PDFName) => unknown };
    expect(String(note.get(PDFName.of("Subtype")))).toBe("/Text");
  });

  it("fills and flattens form fields", async () => {
    const src: Source[] = [{ id: 0, name: "f.pdf", bytes: await samplePdf({ pages: 1, form: true }) }];
    const filled = await PDFDocument.load(await bake(state([page("p1", 0)], { form: { name: "Ada Lovelace", agree: true } }), src, { fileName: "f.pdf" }));
    expect((filled.getForm().getField("name") as PDFTextField).getText()).toBe("Ada Lovelace");
    expect((filled.getForm().getField("agree") as PDFCheckBox).isChecked()).toBe(true);
    const flat = await PDFDocument.load(await bake(state([page("p1", 0)], { form: { name: "Ada" }, flattenForm: true }), src, { fileName: "f.pdf" }));
    expect(flat.getForm().getFields()).toHaveLength(0);
  });

  it("protects with a password, keeps it, and removes it", async () => {
    const src: Source[] = [{ id: 0, name: "a.pdf", bytes: await samplePdf({ pages: 1 }) }];
    const locked = await bake(state([page("p1", 0)], { security: { ...DEFAULT_SECURITY, mode: "set", userPassword: "s3cret" } }), src, { fileName: "a.pdf" });
    await expect(PDFDocument.load(locked)).rejects.toThrow();
    expect((await PDFDocument.load(locked, { password: "s3cret" })).getPageCount()).toBe(1);

    // Opened with the password and saved again: still protected by default…
    const reopened: Source[] = [{ id: 0, name: "a.pdf", bytes: locked, password: "s3cret" }];
    const kept = await bake(state([page("p1", 0)]), reopened, { fileName: "a.pdf" });
    await expect(PDFDocument.load(kept)).rejects.toThrow();
    // …unless the person chooses to remove it.
    const open = await bake(state([page("p1", 0)], { security: { ...DEFAULT_SECURITY, mode: "none" } }), reopened, { fileName: "a.pdf" });
    expect((await PDFDocument.load(open)).getPageCount()).toBe(1);
  });

  it("refuses an empty password without restrictions", async () => {
    const src: Source[] = [{ id: 0, name: "a.pdf", bytes: await samplePdf({ pages: 1 }) }];
    await expect(bake(state([page("p1", 0)], { security: { ...DEFAULT_SECURITY, mode: "set" } }), src, { fileName: "a.pdf" })).rejects.toThrow(/password/);
  });

  it("edits files that are restricted but open without a password", async () => {
    const d = await PDFDocument.load(await samplePdf({ pages: 2 }));
    d.encrypt({ ownerPassword: "owner-only", permissions: { printing: false, modifying: false, copying: false } });
    const restricted = await d.save();
    const out = await bake(state([page("p2", 1)]), [{ id: 0, name: "r.pdf", bytes: restricted }], { fileName: "r.pdf" });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });

  it("splits a file that was opened with its password", async () => {
    const d = await PDFDocument.load(await samplePdf({ pages: 3 }));
    d.encrypt({ userPassword: "pw", ownerPassword: "pw" });
    const src: Source[] = [{ id: 0, name: "a.pdf", bytes: await d.save(), password: "pw" }];
    const baked = await bake(state([page("p1", 0), page("p2", 1), page("p3", 2)]), src, { fileName: "a.pdf", encrypt: false });
    const parts = await extractPages(baked, [[0], [1, 2]], { ...DEFAULT_SECURITY, mode: "none" });
    expect(await Promise.all(parts.map(async (b) => (await PDFDocument.load(b)).getPageCount()))).toEqual([1, 2]);
  });

  it("deletes a page that holds form fields without breaking the form", async () => {
    const src: Source[] = [{ id: 0, name: "f.pdf", bytes: await samplePdf({ pages: 2, form: true }) }];
    const out = await PDFDocument.load(await bake(state([page("p2", 1)]), src, { fileName: "f.pdf" }));
    expect(out.getPageCount()).toBe(1);
    const form = out.getForm();
    for (const f of form.getFields()) if (f instanceof PDFTextField) f.setText("still works");
    const again = await PDFDocument.load(await out.save());
    expect(again.getPageCount()).toBe(1);
  });

  it("copies merged pages once per file", async () => {
    const src: Source[] = [
      { id: 0, name: "a.pdf", bytes: await samplePdf({ pages: 1 }) },
      { id: 1, name: "b.pdf", bytes: await samplePdf({ pages: 3 }) },
    ];
    const st = state([page("b3", 2, {}, 1), page("a1", 0), page("b1", 0, {}, 1), page("a1b", 0)]);
    const out = await PDFDocument.load(await bake(st, src, { fileName: "a.pdf" }));
    expect(out.getPageCount()).toBe(4);
  });

  it("splits a document into new files", async () => {
    const parts = await extractPages(await samplePdf({ pages: 5 }), splitEvery(5, 2), { ...DEFAULT_SECURITY, mode: "none" });
    const counts = await Promise.all(parts.map(async (b) => (await PDFDocument.load(b)).getPageCount()));
    expect(counts).toEqual([2, 2, 1]);
  });
});

describe("editor geometry", () => {
  it("resizes a rotated box from a corner, keeping the opposite corner fixed", async () => {
    const { resizeFromCorner, rotateVec, centre } = await import("../../src/pdf-editor/geometry");
    const box = { x: 100, y: 100, w: 80, h: 40 };
    const corner = (b: typeof box, sx: number, sy: number, rot: number) => {
      const [cx, cy] = centre(b);
      const [dx, dy] = rotateVec((sx * b.w) / 2, (sy * b.h) / 2, rot);
      return [cx + dx, cy + dy];
    };
    for (const rot of [0, 30, 90, -135]) {
      const fixed = corner(box, -1, -1, rot);
      const [dx, dy] = rotateVec(120, 70, rot);
      const out = resizeFromCorner(box, rot, [1, 1], [fixed[0] + dx, fixed[1] + dy]);
      expect(out.w).toBeCloseTo(120);
      expect(out.h).toBeCloseTo(70);
      const after = corner(out, -1, -1, rot);
      expect(after[0]).toBeCloseTo(fixed[0]);
      expect(after[1]).toBeCloseTo(fixed[1]);
    }
  });

  it("maps page space onto the page as shown with the same matrix the editor uses", async () => {
    const { pageMatrix, pageToView } = await import("../../src/pdf-editor/geometry");
    for (const rotation of [0, 90, 180, 270]) {
      const p = page("m", 0, { rotation, crop: { x: 50, y: 70, w: 300, h: 400 } });
      const m = pageMatrix(p, 2).match(/-?[\d.]+/g)!.map(Number);
      const [x, y] = [120, 300];
      const [lx, ly] = [x - 50, y - 70];
      const [vx, vy] = pageToView(p, x, y);
      expect((m[0] * lx + m[2] * ly + m[4]) / 2).toBeCloseTo(vx);
      expect((m[1] * lx + m[3] * ly + m[5]) / 2).toBeCloseTo(vy);
    }
  });
});

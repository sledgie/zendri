import type { EditorObject, LineObject, PageRef, Rect } from "./types";

/** Clockwise turn of a page as shown: its own /Rotate plus editor turns. */
export const totalRotation = (p: PageRef) => (((p.baseRotation + p.rotation) % 360) + 360) % 360;

/** The visible area of a page in page space. */
export const visibleRect = (p: PageRef): Rect => p.crop ?? { x: 0, y: 0, w: p.width, h: p.height };

/** Size of the page as shown (after crop and rotation). */
export function viewSize(p: PageRef): { w: number; h: number } {
  const r = visibleRect(p);
  return totalRotation(p) % 180 ? { w: r.h, h: r.w } : { w: r.w, h: r.h };
}

/** A point on the page as shown (origin top-left of the visible area) → page space. */
export function viewToPage(p: PageRef, vx: number, vy: number): [number, number] {
  const r = visibleRect(p);
  const { w: W, h: H } = r;
  let x: number, y: number;
  switch (totalRotation(p)) {
    case 90:
      [x, y] = [vy, H - vx];
      break;
    case 180:
      [x, y] = [W - vx, H - vy];
      break;
    case 270:
      [x, y] = [W - vy, vx];
      break;
    default:
      [x, y] = [vx, vy];
  }
  return [x + r.x, y + r.y];
}

/** Page space → the page as shown. */
export function pageToView(p: PageRef, x: number, y: number): [number, number] {
  const r = visibleRect(p);
  const lx = x - r.x;
  const ly = y - r.y;
  switch (totalRotation(p)) {
    case 90:
      return [r.h - ly, lx];
    case 180:
      return [r.w - lx, r.h - ly];
    case 270:
      return [ly, r.w - lx];
    default:
      return [lx, ly];
  }
}

/**
 * A box drawn upright on the page as shown, with its centre at (vx, vy) and a further
 * clockwise turn of `viewRotation`: its centre and rotation in page space.
 */
export function uprightBox(p: PageRef, vx: number, vy: number, viewRotation = 0) {
  const [cx, cy] = viewToPage(p, vx, vy);
  return { cx, cy, rotation: viewRotation - totalRotation(p) };
}

/** Bounding box of any object, in page space (ignoring its own rotation). */
export function objectBox(o: EditorObject): Rect {
  if (o.type === "line") return lineBox(o);
  if (o.type === "markup") {
    const xs = o.rects.flatMap((r) => [r.x, r.x + r.w]);
    const ys = o.rects.flatMap((r) => [r.y, r.y + r.h]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}

export function lineBox(l: LineObject): Rect {
  const x = Math.min(l.x1, l.x2), y = Math.min(l.y1, l.y2);
  return { x, y, w: Math.abs(l.x2 - l.x1), h: Math.abs(l.y2 - l.y1) };
}

/**
 * A screen point → page space for a page element shown at `scale` CSS px per point, rotated
 * about its centre, whose on-screen bounding box is `box`.
 */
export function screenToPage(p: PageRef, scale: number, box: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): [number, number] {
  const vx = (clientX - box.left) / scale;
  const vy = (clientY - box.top) / scale;
  return viewToPage(p, vx, vy);
}

/** Rotate a vector by `deg` clockwise (y down). */
export function rotateVec(x: number, y: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Parse "1-3, 5, 8-" into 0-based page indexes (in order, no duplicates). Empty = all pages. */
export function parseRange(range: string, count: number): number[] {
  const text = range.trim();
  if (!text) return Array.from({ length: count }, (_, i) => i);
  const out = new Set<number>();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)?(?:(-)(\d+)?)?$/);
    if (!m) throw new Error(`"${part}" isn't a page range. Use something like 1-3, 5.`);
    const a = m[1] ? Number(m[1]) : 1;
    const b = m[2] ? (m[3] ? Number(m[3]) : count) : a;
    if (a < 1 || b < a) throw new Error(`"${part}" isn't a valid page range.`);
    for (let i = a; i <= Math.min(b, count); i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

/** Groups of 0-based indexes for splitting a document every `n` pages. */
export const splitEvery = (count: number, n: number): number[][] =>
  Array.from({ length: Math.ceil(count / n) }, (_, g) => Array.from({ length: Math.min(n, count - g * n) }, (_, i) => g * n + i));

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/**
 * Where a watermark is drawn on a page as shown (centres, view space). `w` × `h` is one copy:
 * the text's width × font size, or the picture's size.
 */
export function watermarkCentres(layout: "center" | "tile", kind: "text" | "image", vs: { w: number; h: number }, w: number, h: number, angleCcw: number): [number, number][] {
  if (layout === "center") return [[vs.w / 2, vs.h / 2]];
  const out: [number, number][] = [];
  if (kind === "image") {
    for (let y = h; y < vs.h; y += h * 2.2) for (let x = w * 0.6; x < vs.w; x += w * 1.4) out.push([x, y]);
    return out;
  }
  const stepX = w + h * 2;
  const stepY = h * 4;
  const reach = Math.hypot(vs.w, vs.h);
  const a = (-angleCcw * Math.PI) / 180;
  let row = 0;
  for (let y = (vs.h - reach) / 2; y < (vs.h + reach) / 2; y += stepY, row++)
    for (let x = (vs.w - reach) / 2 + (row % 2) * (stepX / 2); x < (vs.w + reach) / 2; x += stepX) {
      // Positions on a grid that is itself turned by the watermark angle.
      const dx = x - vs.w / 2, dy = y - vs.h / 2;
      const px = vs.w / 2 + dx * Math.cos(a) - dy * Math.sin(a);
      const py = vs.h / 2 + dx * Math.sin(a) + dy * Math.cos(a);
      if (px > -w && px < vs.w + w && py > -h && py < vs.h + h) out.push([px, py]);
    }
  return out;
}

/**
 * CSS matrix() that draws page space (relative to the visible area's top-left) onto the page as
 * shown, at `scale` CSS px per point.
 */
export function pageMatrix(p: PageRef, scale: number): string {
  const r = visibleRect(p);
  const s = scale;
  switch (totalRotation(p)) {
    case 90:
      return `matrix(0, ${s}, ${-s}, 0, ${r.h * s}, 0)`;
    case 180:
      return `matrix(${-s}, 0, 0, ${-s}, ${r.w * s}, ${r.h * s})`;
    case 270:
      return `matrix(0, ${-s}, ${s}, 0, 0, ${r.w * s})`;
    default:
      return `matrix(${s}, 0, 0, ${s}, 0, 0)`;
  }
}

/** Where the visible area's top-left sits on the whole (uncropped) page as shown. */
export function cropOffset(p: PageRef): { x: number; y: number } {
  if (!p.crop) return { x: 0, y: 0 };
  const full = { ...p, crop: null };
  const c = p.crop;
  const pts = [pageToView(full, c.x, c.y), pageToView(full, c.x + c.w, c.y + c.h)];
  return { x: Math.min(pts[0][0], pts[1][0]), y: Math.min(pts[0][1], pts[1][1]) };
}

/** A view-space rectangle on the whole page as shown → the crop rectangle in page space. */
export function viewRectToCrop(p: PageRef, r: Rect): Rect {
  const full = { ...p, crop: null };
  const a = viewToPage(full, r.x, r.y);
  const b = viewToPage(full, r.x + r.w, r.y + r.h);
  const x = Math.max(0, Math.min(a[0], b[0])), y = Math.max(0, Math.min(a[1], b[1]));
  return { x, y, w: Math.min(p.width, Math.max(a[0], b[0])) - x, h: Math.min(p.height, Math.max(a[1], b[1])) - y };
}

/** A box's centre. */
export const centre = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];

/**
 * New size for a rotated box, keeping the corner opposite `corner` where it is.
 * `corner` is (-1|1, -1|1): which corner is being dragged, in the box's own frame.
 * Returns the new box (x, y, w, h) in page space.
 */
export function resizeFromCorner(box: Rect, rotation: number, corner: [number, number], pointer: [number, number], opts: { keepAspect?: boolean; min?: number } = {}): Rect {
  const [sx, sy] = corner;
  const min = opts.min ?? 4;
  const anchor = oppositeCorner(box, rotation, corner);
  const [lx, ly] = rotateVec(pointer[0] - anchor[0], pointer[1] - anchor[1], -rotation);
  let w = Math.max(min, sx * lx);
  let h = Math.max(min, sy * ly);
  if (opts.keepAspect) {
    const k = Math.max(w / box.w, h / box.h);
    w = Math.max(min, box.w * k);
    h = Math.max(min, box.h * k);
  }
  return anchoredBox(box, rotation, corner, w, h);
}

/** The corner opposite `corner` of a rotated box, in page space. */
function oppositeCorner(box: Rect, rotation: number, [sx, sy]: [number, number]): [number, number] {
  const [cx, cy] = centre(box);
  const [ax, ay] = rotateVec((-sx * box.w) / 2, (-sy * box.h) / 2, rotation);
  return [cx + ax, cy + ay];
}

/** The box resized to w × h with the corner opposite `corner` kept where it is. */
export function anchoredBox(box: Rect, rotation: number, corner: [number, number], w: number, h: number): Rect {
  const [sx, sy] = corner;
  const anchor = oppositeCorner(box, rotation, corner);
  const [hx, hy] = rotateVec((sx * w) / 2, (sy * h) / 2, rotation);
  return { x: anchor[0] + hx - w / 2, y: anchor[1] + hy - h / 2, w, h };
}

/** Resize a rotated box to w × h while its top-left corner (in its own frame) stays put. */
export function resizeKeepingTopLeft(box: Rect, rotation: number, w: number, h: number): Rect {
  const [cx, cy] = centre(box);
  const [ax, ay] = rotateVec(-box.w / 2, -box.h / 2, rotation);
  const [hx, hy] = rotateVec(w / 2, h / 2, rotation);
  return { x: cx + ax + hx - w / 2, y: cy + ay + hy - h / 2, w, h };
}

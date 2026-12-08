import { BASELINE, CSS_FONT, LINE_HEIGHT } from "./fonts";
import type { TextObject } from "./types";

/** Longest side of images placed in a PDF; bigger ones are scaled down (still sharp when printed). */
const MAX_SIDE = 2400;

export interface LoadedImage {
  /** data: URL of a PNG or JPEG (the formats a PDF can hold) */
  src: string;
  width: number;
  height: number;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("That image couldn't be opened. Use a PNG, JPEG, WebP or GIF picture.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Any picture the browser can show → a PNG (keeps transparency) or JPEG data URL, scaled down if huge. */
export async function loadImage(blob: Blob): Promise<LoadedImage> {
  const img = await decode(blob);
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = canvas(img.naturalWidth * s, img.naturalHeight * s);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const jpeg = blob.type === "image/jpeg";
  return { src: c.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.92), width: c.width, height: c.height };
}

export async function imageSize(src: string): Promise<{ width: number; height: number }> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return { width: img.naturalWidth, height: img.naturalHeight };
}

/** Crops a canvas to its non-transparent pixels (plus a small margin). */
function trim(c: HTMLCanvasElement, margin = 4): HTMLCanvasElement {
  const ctx = c.getContext("2d")!;
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  let x1 = width, y1 = height, x2 = -1, y2 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        if (y > y2) y2 = y;
      }
  if (x2 < 0) return c;
  x1 = Math.max(0, x1 - margin);
  y1 = Math.max(0, y1 - margin);
  x2 = Math.min(width - 1, x2 + margin);
  y2 = Math.min(height - 1, y2 + margin);
  const out = canvas(x2 - x1 + 1, y2 - y1 + 1);
  out.getContext("2d")!.drawImage(c, x1, y1, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export function trimmedPng(c: HTMLCanvasElement): LoadedImage {
  const t = trim(c);
  return { src: t.toDataURL("image/png"), width: t.width, height: t.height };
}

/**
 * Makes the white (paper) background of a scanned signature or stamp transparent, keeping the ink.
 * Pixels lighter than `threshold` vanish; slightly darker ones fade, so edges stay smooth.
 */
export async function removeWhiteBackground(src: string, threshold = 225): Promise<LoadedImage> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = canvas(img.naturalWidth, img.naturalHeight);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  const soft = 40;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    if (lum >= threshold) px[i + 3] = 0;
    else if (lum > threshold - soft) px[i + 3] = Math.round(px[i + 3] * ((threshold - lum) / soft));
  }
  ctx.putImageData(d, 0, 0);
  return trimmedPng(c);
}

/** Text the built-in PDF fonts can't write (e.g. Chinese, emoji) drawn as a sharp PNG of the box. */
export async function rasterizeText(o: TextObject): Promise<Uint8Array> {
  const k = 4; // pixels per point
  const c = canvas(o.w * k, o.h * k);
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k);
  ctx.fillStyle = o.color;
  ctx.font = `${o.italic ? "italic " : ""}${o.bold ? "bold " : ""}${o.size}px ${CSS_FONT[o.font]}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = o.align === "center" ? "center" : o.align === "right" ? "right" : "left";
  const x = o.align === "center" ? o.w / 2 : o.align === "right" ? o.w : 0;
  o.text.split("\n").forEach((line, i) => ctx.fillText(line, x, i * o.size * LINE_HEIGHT + BASELINE[o.font] * o.size));
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("Couldn't draw the text.");
  return new Uint8Array(await blob.arrayBuffer());
}

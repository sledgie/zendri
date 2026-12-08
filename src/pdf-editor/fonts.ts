import { StandardFontEmbedder, StandardFonts } from "@cantoo/pdf-lib";
import type { FontFamily, TextObject } from "./types";

/** The 14 fonts every PDF reader has built in; text in them needs no embedded font file. */
export function standardFont(family: FontFamily, bold: boolean, italic: boolean): StandardFonts {
  const table: Record<FontFamily, [StandardFonts, StandardFonts, StandardFonts, StandardFonts]> = {
    Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
    Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
    Courier: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
  };
  return table[family][(bold ? 1 : 0) + (italic ? 2 : 0)];
}

/** The closest web fonts, so text in the editor looks and measures like the saved PDF. */
export const CSS_FONT: Record<FontFamily, string> = {
  Helvetica: "Helvetica, Arial, 'Liberation Sans', sans-serif",
  Times: "'Times New Roman', Times, 'Liberation Serif', serif",
  Courier: "'Courier New', Courier, 'Liberation Mono', monospace",
};

export const LINE_HEIGHT = 1.2;

/** Where the baseline sits in a 1.2 line box, as a share of the font size (matches the web fonts above). */
export const BASELINE: Record<FontFamily, number> = { Helvetica: 0.9465, Times: 0.9375, Courier: 0.8665 };

const embedders = new Map<StandardFonts, StandardFontEmbedder>();
const embedder = (f: StandardFonts) => {
  let e = embedders.get(f);
  // (StandardFonts values are exactly the font names StandardFontEmbedder takes.)
  if (!e) embedders.set(f, (e = StandardFontEmbedder.for(f as unknown as Parameters<typeof StandardFontEmbedder.for>[0])));
  return e;
};

/** True if every character can be written with the built-in fonts (Western European text). */
export function encodable(text: string, family: FontFamily = "Helvetica"): boolean {
  // (encodeText() quietly swaps characters it can't write for "?", so check each one.)
  const enc = embedder(standardFont(family, false, false)).encoding;
  for (const ch of text) if (ch !== "\n" && !enc.canEncodeUnicodeCodePoint(ch.codePointAt(0)!)) return false;
  return true;
}

let canvasCtx: CanvasRenderingContext2D | null = null;

/** Width of one line of text in points. */
export function lineWidth(line: string, family: FontFamily, bold: boolean, italic: boolean, size: number): number {
  if (encodable(line, family)) return embedder(standardFont(family, bold, italic)).widthOfTextAtSize(line, size);
  {
    // Characters the built-in fonts lack (the text is saved as a picture): measure with the browser.
    if (typeof document === "undefined") return line.length * size * 0.55;
    canvasCtx ??= document.createElement("canvas").getContext("2d");
    if (!canvasCtx) return line.length * size * 0.55;
    canvasCtx.font = `${italic ? "italic " : ""}${bold ? "bold " : ""}${size}px ${CSS_FONT[family]}`;
    return canvasCtx.measureText(line).width;
  }
}

/** Box size that fits a text object's lines exactly. */
export function textBoxSize(o: Pick<TextObject, "text" | "font" | "bold" | "italic" | "size">): { w: number; h: number } {
  const lines = o.text.split("\n");
  const w = Math.max(o.size * 0.5, ...lines.map((l) => lineWidth(l, o.font, o.bold, o.italic, o.size)));
  return { w: Math.ceil(w + 1), h: lines.length * o.size * LINE_HEIGHT };
}

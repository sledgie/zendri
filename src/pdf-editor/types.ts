/**
 * The PDF editor's document model.
 *
 * Coordinates: PDF points (1/72 inch) in a page's *unrotated* space, origin at the top-left of
 * the page's original crop box, y pointing down. Page rotation (the PDF's own /Rotate plus turns
 * made in the editor) is applied on top, so objects stay attached to the page when it's rotated.
 * An object's own `rotation` is clockwise degrees about its centre.
 */

export type Color = string; // "#rrggbb"
export type FontFamily = "Helvetica" | "Times" | "Courier";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Boxed extends Rect {
  id: string;
  pageId: string;
  rotation: number;
  opacity: number;
}

export interface TextObject extends Boxed {
  type: "text";
  text: string;
  font: FontFamily;
  bold: boolean;
  italic: boolean;
  size: number;
  color: Color;
  align: "left" | "center" | "right";
}

export interface ImageObject extends Boxed {
  type: "image";
  /** data: URL of a PNG or JPEG */
  src: string;
  role: "image" | "signature";
}

export type ShapeKind = "rect" | "ellipse" | "check" | "cross";

export interface ShapeObject extends Boxed {
  type: "shape";
  shape: ShapeKind;
  stroke: Color | null;
  fill: Color | null;
  strokeWidth: number;
}

/** A straight line from (x1, y1) to (x2, y2); its box is derived from the ends. */
export interface LineObject {
  id: string;
  pageId: string;
  type: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  arrow: boolean;
  color: Color;
  width: number;
  opacity: number;
}

/** Freehand pen strokes; points are relative to the box's top-left. */
export interface InkObject extends Boxed {
  type: "ink";
  strokes: [number, number][][];
  color: Color;
  width: number;
}

/** Highlight / underline / strike-through over text, made from a text selection. */
export interface MarkupObject {
  id: string;
  pageId: string;
  type: "markup";
  style: "highlight" | "underline" | "strike";
  rects: Rect[];
  color: Color;
}

/** A sticky note: saved as a real PDF comment that other viewers show as an icon. */
export interface NoteObject extends Boxed {
  type: "note";
  text: string;
  color: Color;
}

export type EditorObject = TextObject | ImageObject | ShapeObject | LineObject | InkObject | MarkupObject | NoteObject;
export type ObjectType = EditorObject["type"];

/** Where a page comes from: a page of a loaded PDF, an image turned into a page, or a blank page. */
export type PageSource = { kind: "pdf"; source: number; index: number } | { kind: "image"; src: string } | { kind: "blank" };

export interface PageRef {
  id: string;
  from: PageSource;
  /** unrotated size of the page's original crop box, in points */
  width: number;
  height: number;
  /** the PDF's own /Rotate */
  baseRotation: number;
  /** extra clockwise turns made in the editor (0, 90, 180, 270) */
  rotation: number;
  /** visible part of the page, in page space; null = all of it */
  crop: Rect | null;
}

/** A PDF loaded into the editor: the file being edited is source 0; merged files follow. */
export interface Source {
  id: number;
  name: string;
  bytes: Uint8Array;
  password?: string;
}

/** A page range like "1-3, 5" (1-based, in the current page order); empty = every page. */
export type PageRange = string;

export interface Watermark {
  enabled: boolean;
  kind: "text" | "image";
  text: string;
  image: string | null;
  font: FontFamily;
  bold: boolean;
  size: number;
  color: Color;
  opacity: number;
  /** degrees counter-clockwise as seen on the page */
  angle: number;
  layout: "center" | "tile";
  /** image watermark width as a share of the page width */
  scale: number;
  /** the image's height ÷ width (for the editor's preview) */
  imageRatio?: number;
  pages: PageRange;
}

export interface HeaderFooter {
  enabled: boolean;
  /** text for each slot; {n} page number, {total} page count, {date} today, {name} file name */
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  size: number;
  color: Color;
  margin: number;
  startAt: number;
  pages: PageRange;
}

export interface Permissions {
  printing: boolean;
  copying: boolean;
  modifying: boolean;
  annotating: boolean;
  fillingForms: boolean;
}

export interface Security {
  /** keep: re-apply the password the file was opened with (if any); none: save without one; set: new password */
  mode: "keep" | "none" | "set";
  userPassword: string;
  ownerPassword: string;
  restrict: boolean;
  permissions: Permissions;
}

export type FormValue = string | boolean | string[];

export interface DocState {
  pages: PageRef[];
  objects: EditorObject[];
  watermark: Watermark;
  headerFooter: HeaderFooter;
  security: Security;
  /** form field values changed in the editor, by field name */
  form: Record<string, FormValue>;
  flattenForm: boolean;
}

export const DEFAULT_WATERMARK: Watermark = {
  enabled: false,
  kind: "text",
  text: "CONFIDENTIAL",
  image: null,
  font: "Helvetica",
  bold: true,
  size: 64,
  color: "#d1453b",
  opacity: 0.18,
  angle: 45,
  layout: "center",
  scale: 0.5,
  pages: "",
};

export const DEFAULT_HEADER_FOOTER: HeaderFooter = {
  enabled: false,
  headerLeft: "",
  headerCenter: "",
  headerRight: "",
  footerLeft: "",
  footerCenter: "Page {n} of {total}",
  footerRight: "",
  size: 10,
  color: "#3d4451",
  margin: 28,
  startAt: 1,
  pages: "",
};

export const DEFAULT_SECURITY: Security = {
  mode: "keep",
  userPassword: "",
  ownerPassword: "",
  restrict: false,
  permissions: { printing: true, copying: false, modifying: false, annotating: true, fillingForms: true },
};

import { Check, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { fillTokens } from "./bake";
import { CSS_FONT, encodable, LINE_HEIGHT, lineWidth, textBoxSize } from "./fonts";
import {
  anchoredBox,
  centre,
  cropOffset,
  pageMatrix,
  parseRange,
  resizeFromCorner,
  totalRotation,
  uid,
  uprightBox,
  viewRectToCrop,
  viewSize,
  viewToPage,
  pageToView,
  visibleRect,
  watermarkCentres,
} from "./geometry";
import { ObjectView, type HandleKind } from "./ObjectView";
import { AnnotationMode, formWidgets, TextLayer, type FormWidget, type PDFPageProxy } from "./pdfjs";
import { addObject, MARKUP_TOOLS, newText, normAngle, patchObject, patchPage, STICKY_TOOLS, todayText, useEditor } from "./state";
import type { EditorObject, InkObject, LineObject, MarkupObject, PageRef, Rect, ShapeObject, TextObject } from "./types";

type Pt = [number, number];

/** Follows the pointer until it's released. */
function track(e: RPointerEvent, move: (ev: PointerEvent) => void, end?: (ev: PointerEvent) => void) {
  const id = e.pointerId;
  const onMove = (ev: PointerEvent) => ev.pointerId === id && move(ev);
  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    end?.(ev);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

type Draft =
  | { kind: "box"; tool: "rect" | "ellipse" | "whiteout"; a: Pt; b: Pt }
  | { kind: "line"; arrow: boolean; a: Pt; b: Pt }
  | { kind: "pen"; points: Pt[] };

/**
 * Renders a PDF page into a canvas at the given size (CSS px per point × screen density).
 * `withForms`: the editor draws the page's form fields itself, so leave them out of the picture.
 */
function usePageCanvas(pdfPage: PDFPageProxy | null, holder: React.RefObject<HTMLDivElement | null>, scale: number, rotation: number, visible: boolean, withForms: boolean) {
  useEffect(() => {
    const el = holder.current;
    if (!pdfPage || !el || !visible) return;
    let cancelled = false;
    let task: ReturnType<PDFPageProxy["render"]> | null = null;
    const timer = setTimeout(() => {
      const base = pdfPage.getViewport({ scale, rotation });
      // Keep canvases under ~16 MP (mobile Safari refuses bigger ones).
      const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(16e6 / (base.width * base.height)));
      const viewport = pdfPage.getViewport({ scale: scale * dpr, rotation });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = "absolute inset-0 h-full w-full";
      task = pdfPage.render({ canvas, viewport, annotationMode: withForms ? AnnotationMode.ENABLE_FORMS : AnnotationMode.ENABLE });
      task.promise.then(
        () => {
          if (cancelled) return;
          el.querySelectorAll("canvas").forEach((c) => c.remove());
          el.prepend(canvas);
        },
        () => {},
      );
    }, 60);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [pdfPage, holder, scale, rotation, visible, withForms]);
}

export function PageView({ page, index, pdfPage, formOwner, onVisible }: { page: PageRef; index: number; pdfPage: PDFPageProxy | null; formOwner: boolean; onVisible: (id: string, ratio: number) => void }) {
  const ed = useEditor();
  const { scale, tool, doc } = ed;
  const cropping = ed.cropping === page.id;
  const shown: PageRef = cropping ? { ...page, crop: null } : page;
  const vs = viewSize(shown);
  const full = viewSize({ ...page, crop: null });
  const off = cropOffset(shown);
  const r = visibleRect(shown);
  const rotation = totalRotation(page);

  const viewRef = useRef<HTMLDivElement>(null);
  const canvasHolder = useRef<HTMLDivElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [widgets, setWidgets] = useState<FormWidget[]>([]);

  // Load the page only when it's on or near the screen.
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          setVisible((v) => v || en.isIntersecting);
          onVisible(page.id, en.isIntersecting ? en.intersectionRatio : 0);
        }
      },
      { rootMargin: "800px 0px", threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [page.id, onVisible]);

  usePageCanvas(pdfPage, canvasHolder, scale, rotation, visible, formOwner);

  // Fillable form fields (only on the file's own pages, once each).
  useEffect(() => {
    if (!pdfPage || !visible || !formOwner) return setWidgets([]);
    let live = true;
    formWidgets(pdfPage).then((w) => live && setWidgets(w), () => {});
    return () => void (live = false);
  }, [pdfPage, visible, formOwner]);

  // Selectable text for highlight / underline / strike-through.
  const markupMode = MARKUP_TOOLS.includes(tool);
  useEffect(() => {
    const div = textLayerRef.current;
    if (!pdfPage || !div || !visible || !markupMode) return;
    div.replaceChildren();
    div.style.setProperty("--scale-factor", String(scale));
    const layer = new TextLayer({ textContentSource: pdfPage.streamTextContent(), container: div, viewport: pdfPage.getViewport({ scale, rotation }) });
    layer.render().catch(() => {});
    return () => {
      layer.cancel();
      div.replaceChildren();
    };
  }, [pdfPage, visible, markupMode, scale, rotation]);

  const objects = useMemo(() => doc.objects.filter((o) => o.pageId === page.id), [doc.objects, page.id]);

  /** Pointer → point on the page as shown (view space, points). */
  const viewPoint = useCallback(
    (ev: { clientX: number; clientY: number }): Pt => {
      const b = viewRef.current!.getBoundingClientRect();
      return [(ev.clientX - b.left) / scale, (ev.clientY - b.top) / scale];
    },
    [scale],
  );
  const pagePoint = useCallback((ev: { clientX: number; clientY: number }): Pt => viewToPage(shown, ...viewPoint(ev)), [shown, viewPoint]);

  const finishTool = () => {
    if (!STICKY_TOOLS.includes(tool)) ed.setTool("select");
  };

  // ───────── creating things ─────────
  const onBackgroundDown = (e: RPointerEvent) => {
    if (cropping || e.button > 0) return;
    if (tool === "select") {
      ed.select(null);
      ed.setEditing(null);
      return;
    }
    if (markupMode) return; // the browser's own text selection does the work
    const [vx, vy] = viewPoint(e);
    const d = ed.defaults;
    e.preventDefault();

    if (tool === "text" || tool === "date") {
      const o = newText(shown, vx, vy - (d.size * LINE_HEIGHT) / 2, tool === "date" ? todayText() : "", d);
      ed.update((doc) => addObject(doc, o));
      finishTool(); // (before editing starts: changing tools ends any editing)
      ed.select(o.id);
      if (tool === "text") ed.setEditing(o.id);
      return;
    }
    if (tool === "note" || tool === "check" || tool === "cross") {
      const size = tool === "note" ? 22 : 16;
      const { cx, cy, rotation: rot } = uprightBox(shown, vx, vy);
      const box = { x: cx - size / 2, y: cy - size / 2, w: size, h: size, rotation: normAngle(rot), opacity: 1, id: uid(), pageId: page.id };
      const o: EditorObject = tool === "note" ? { ...box, type: "note", text: "", color: "#f5c542" } : { ...box, type: "shape", shape: tool, stroke: d.textColor, fill: null, strokeWidth: 2 };
      ed.update((doc) => addObject(doc, o));
      ed.select(o.id);
      return finishTool();
    }

    const a: Pt = [vx, vy];
    let current: Draft | null =
      tool === "pen" ? { kind: "pen", points: [a] } : tool === "line" || tool === "arrow" ? { kind: "line", arrow: tool === "arrow", a, b: a } : tool === "rect" || tool === "ellipse" || tool === "whiteout" ? { kind: "box", tool, a, b: a } : null;
    if (!current) return;
    setDraft(current);
    track(
      e,
      (ev) => {
        let p = viewPoint(ev);
        if (current!.kind === "pen") current = { ...current!, points: [...current!.points, p] };
        else {
          if (ev.shiftKey && current!.kind === "line") p = snapAngle(current!.a, p);
          if (ev.shiftKey && current!.kind === "box") {
            const s = Math.max(Math.abs(p[0] - current!.a[0]), Math.abs(p[1] - current!.a[1]));
            p = [current!.a[0] + Math.sign(p[0] - current!.a[0]) * s, current!.a[1] + Math.sign(p[1] - current!.a[1]) * s];
          }
          current = { ...current!, b: p };
        }
        setDraft(current);
      },
      () => {
        setDraft(null);
        const o = current && draftToObject(current, shown, page.id, d);
        if (o) {
          ed.update((doc) => addObject(doc, o));
          if (o.type !== "ink") ed.select(o.id);
        }
        finishTool();
      },
    );
  };

  // Text selection → highlight / underline / strike-through.
  const onPointerUp = () => {
    if (!markupMode) return;
    const sel = window.getSelection();
    const layer = textLayerRef.current;
    if (!sel || sel.isCollapsed || !sel.rangeCount || !layer || !layer.contains(sel.getRangeAt(0).commonAncestorContainer)) return;
    const b = viewRef.current!.getBoundingClientRect();
    const rects: Rect[] = [];
    for (const cr of Array.from(sel.getRangeAt(0).getClientRects())) {
      if (cr.width < 1 || cr.height < 1) continue;
      const p1 = viewToPage(shown, (cr.left - b.left) / scale, (cr.top - b.top) / scale);
      const p2 = viewToPage(shown, (cr.right - b.left) / scale, (cr.bottom - b.top) / scale);
      rects.push({ x: Math.min(p1[0], p2[0]), y: Math.min(p1[1], p2[1]), w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) });
    }
    sel.removeAllRanges();
    const merged = mergeLineRects(rects);
    if (!merged.length) return;
    const style = tool as MarkupObject["style"];
    const o: MarkupObject = { id: uid(), pageId: page.id, type: "markup", style, rects: merged, color: style === "highlight" ? ed.defaults.highlight : ed.defaults.markupLine };
    ed.update((doc) => addObject(doc, o));
  };

  // ───────── moving, resizing and turning ─────────
  const onHandle = (o: EditorObject, kind: HandleKind, e: RPointerEvent) => {
    if (tool !== "select" || e.button > 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (ed.editing && ed.editing !== o.id) ed.setEditing(null);
    ed.select(o.id);
    const start = pagePoint(e);
    const group = `drag:${uid()}`;
    const orig = o;
    track(e, (ev) => {
      const p = pagePoint(ev);
      const patch = dragPatch(orig, kind, start, p, ev.shiftKey);
      if (patch) ed.update((doc) => patchObject(doc, orig.id, patch), group);
    });
  };

  const onText = (o: TextObject, text: string) => {
    const size = textBoxSize({ ...o, text });
    const box = anchoredBox(o, o.rotation, [1, 1], size.w, size.h);
    ed.update((doc) => patchObject(doc, o.id, { text, ...box }), `type:${o.id}`);
  };

  const endEdit = (o: EditorObject) => {
    ed.setEditing(null);
    ed.seal();
    if (o.type === "text") {
      // Removing an empty box isn't worth its own undo step.
      const now = ed.doc.objects.find((x) => x.id === o.id) as TextObject | undefined;
      if (now && !now.text.trim()) ed.update((doc) => ({ ...doc, objects: doc.objects.filter((x) => x.id !== o.id) }), `type:${o.id}`);
    }
  };

  const drawing = tool !== "select" && !markupMode;
  return (
    <div className="relative" style={{ width: vs.w * scale, height: vs.h * scale }}>
      <div
        ref={viewRef}
        data-page-id={page.id}
        onPointerDown={onBackgroundDown}
        onPointerUp={onPointerUp}
        className="pdfe-page absolute inset-0 overflow-hidden bg-white shadow-card ring-1 ring-black/5"
        style={{ cursor: drawing ? "crosshair" : undefined, touchAction: drawing ? "none" : undefined }}
        aria-label={`Page ${index + 1}`}
      >
        {/* the page itself (whole page, shifted so the visible area shows) */}
        <div ref={canvasHolder} className="absolute" style={{ left: -off.x * scale, top: -off.y * scale, width: full.w * scale, height: full.h * scale }}>
          {page.from.kind === "image" && <ImagePage page={page} scale={scale} />}
          <div ref={textLayerRef} className="pdfe-textLayer textLayer" style={{ pointerEvents: markupMode ? "auto" : "none" }} />
        </div>

        {/* page space: objects and form fields */}
        <div className="absolute top-0 left-0" style={{ width: r.w, height: r.h, transformOrigin: "0 0", transform: pageMatrix(shown, scale), pointerEvents: "none" }}>
          {formOwner && widgets.map((w) => <FieldInput key={w.id} w={w} ox={r.x} oy={r.y} interactive={tool === "select" && !cropping} />)}
          {objects.map((o) => (
            <ObjectView
              key={o.id}
              o={o}
              ox={r.x}
              oy={r.y}
              scale={scale}
              selected={ed.selected === o.id}
              editing={ed.editing === o.id}
              interactive={tool === "select" && !cropping}
              onHandle={(k, e) => onHandle(o, k, e)}
              onDoubleClick={() => o.type === "text" && ed.setEditing(o.id)}
              onText={(t) => o.type === "text" && onText(o, t)}
              onEndEdit={() => endEdit(o)}
            />
          ))}
        </div>

        {!cropping && <Decorations page={page} index={index} count={doc.pages.length} scale={scale} />}
        {draft && <DraftView draft={draft} scale={scale} defaults={ed.defaults} />}
      </div>
      {cropping && <CropBox page={page} scale={scale} />}
    </div>
  );
}

function ImagePage({ page, scale }: { page: PageRef; scale: number }) {
  if (page.from.kind !== "image") return null;
  // Same placement as bake(): fitted inside a 24 pt margin, on the unrotated page.
  const vs = viewSize({ ...page, crop: null });
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ width: vs.w * scale, height: vs.h * scale }}>
      <div className="flex items-center justify-center" style={{ width: page.width * scale, height: page.height * scale, padding: 24 * scale, transform: `rotate(${totalRotation(page)}deg)`, flex: "none" }}>
        <img src={page.from.src} alt="" draggable={false} className="max-h-full max-w-full" />
      </div>
    </div>
  );
}

// ───────── helpers ─────────

function snapAngle(a: Pt, p: Pt): Pt {
  const dx = p[0] - a[0], dy = p[1] - a[1];
  const len = Math.hypot(dx, dy);
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return [a[0] + len * Math.cos(ang), a[1] + len * Math.sin(ang)];
}

function draftToObject(d: Draft, page: PageRef, pageId: string, def: ReturnType<typeof useEditor>["defaults"]): EditorObject | null {
  const id = uid();
  if (d.kind === "pen") {
    if (d.points.length < 2) return null;
    const pts = d.points.map((p) => viewToPage(page, p[0], p[1]));
    const pad = def.inkWidth;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
    const w = Math.max(...xs) + pad - x, h = Math.max(...ys) + pad - y;
    const o: InkObject = { id, pageId, type: "ink", x, y, w, h, rotation: 0, opacity: 1, color: def.ink, width: def.inkWidth, strokes: [pts.map(([px, py]) => [px - x, py - y] as Pt)] };
    return o;
  }
  if (d.kind === "line") {
    if (Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) < 3) return null;
    const [x1, y1] = viewToPage(page, ...d.a);
    const [x2, y2] = viewToPage(page, ...d.b);
    const o: LineObject = { id, pageId, type: "line", x1, y1, x2, y2, arrow: d.arrow, color: def.stroke, width: def.strokeWidth, opacity: 1 };
    return o;
  }
  const w = Math.abs(d.b[0] - d.a[0]), h = Math.abs(d.b[1] - d.a[1]);
  if (w < 3 || h < 3) return null;
  const { cx, cy, rotation } = uprightBox(page, (d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2);
  const base = { id, pageId, x: cx - w / 2, y: cy - h / 2, w, h, rotation: normAngle(rotation), opacity: 1 };
  const o: ShapeObject =
    d.tool === "whiteout"
      ? { ...base, type: "shape", shape: "rect", stroke: null, fill: "#ffffff", strokeWidth: 0 }
      : { ...base, type: "shape", shape: d.tool, stroke: def.stroke, fill: null, strokeWidth: def.strokeWidth };
  return o;
}

/** How an object changes while one of its handles is dragged from `a` to `p` (page space). */
function dragPatch(o: EditorObject, kind: HandleKind, a: Pt, p: Pt, shift: boolean): Partial<EditorObject> | null {
  const dx = p[0] - a[0], dy = p[1] - a[1];
  if (o.type === "line") {
    if (kind === "start") return shift ? { ...pick(snapAngle([o.x2, o.y2], p), "x1", "y1") } : { x1: p[0], y1: p[1] };
    if (kind === "end") return shift ? { ...pick(snapAngle([o.x1, o.y1], p), "x2", "y2") } : { x2: p[0], y2: p[1] };
    return { x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy };
  }
  if (o.type === "markup") return kind === "move" ? { rects: o.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })) } : null;
  if (kind === "move") return { x: o.x + dx, y: o.y + dy };
  if (kind === "rotate") {
    const [cx, cy] = centre(o);
    let deg = (Math.atan2(p[1] - cy, p[0] - cx) * 180) / Math.PI + 90;
    if (shift) deg = Math.round(deg / 15) * 15;
    else if (Math.abs(deg - Math.round(deg / 90) * 90) < 4) deg = Math.round(deg / 90) * 90;
    return { rotation: normAngle(deg) };
  }
  const corner: [number, number] = [kind[1] === "e" ? 1 : -1, kind[0] === "s" ? 1 : -1];
  if (o.type === "text") {
    const box = resizeFromCorner(o, o.rotation, corner, p, { keepAspect: true });
    const size = Math.max(4, Math.round(o.size * (box.h / o.h) * 2) / 2);
    const fit = textBoxSize({ ...o, size });
    return { size, ...anchoredBox(o, o.rotation, corner, fit.w, fit.h) };
  }
  const box = resizeFromCorner(o, o.rotation, corner, p, { keepAspect: o.type === "image" ? !shift : shift });
  if (o.type === "ink") {
    const kx = box.w / o.w, ky = box.h / o.h;
    return { ...box, strokes: o.strokes.map((s) => s.map(([x, y]) => [x * kx, y * ky] as Pt)) };
  }
  return box;
}

const pick = (p: Pt, kx: string, ky: string) => ({ [kx]: p[0], [ky]: p[1] }) as Partial<LineObject>;

/** Joins the pieces of a text selection into one rectangle per line. */
function mergeLineRects(rects: Rect[]): Rect[] {
  const out: Rect[] = [];
  for (const r of [...rects].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = out.find((o) => Math.abs(o.y + o.h / 2 - (r.y + r.h / 2)) < Math.min(o.h, r.h) * 0.5 && r.x <= o.x + o.w + r.h && r.x + r.w >= o.x - r.h);
    if (line) {
      const x = Math.min(line.x, r.x), y = Math.min(line.y, r.y);
      line.w = Math.max(line.x + line.w, r.x + r.w) - x;
      line.h = Math.max(line.y + line.h, r.y + r.h) - y;
      line.x = x;
      line.y = y;
    } else out.push({ ...r });
  }
  return out;
}

function DraftView({ draft, scale, defaults }: { draft: Draft; scale: number; defaults: ReturnType<typeof useEditor>["defaults"] }) {
  const s = scale;
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      {draft.kind === "pen" && <polyline points={draft.points.map((p) => `${p[0] * s},${p[1] * s}`).join(" ")} stroke={defaults.ink} strokeWidth={defaults.inkWidth * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {draft.kind === "line" && <line x1={draft.a[0] * s} y1={draft.a[1] * s} x2={draft.b[0] * s} y2={draft.b[1] * s} stroke={defaults.stroke} strokeWidth={defaults.strokeWidth * s} strokeLinecap="round" />}
      {draft.kind === "box" &&
        (() => {
          const x = Math.min(draft.a[0], draft.b[0]) * s, y = Math.min(draft.a[1], draft.b[1]) * s;
          const w = Math.abs(draft.b[0] - draft.a[0]) * s, h = Math.abs(draft.b[1] - draft.a[1]) * s;
          const fill = draft.tool === "whiteout" ? "#ffffff" : "none";
          const stroke = draft.tool === "whiteout" ? "#94a3b8" : defaults.stroke;
          const sw = draft.tool === "whiteout" ? 1 : defaults.strokeWidth * s;
          return draft.tool === "ellipse" ? <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} stroke={stroke} strokeWidth={sw} fill={fill} /> : <rect x={x} y={y} width={w} height={h} stroke={stroke} strokeWidth={sw} fill={fill} strokeDasharray={draft.tool === "whiteout" ? "4 3" : undefined} />;
        })()}
    </svg>
  );
}

// ───────── form fields ─────────

function FieldInput({ w, ox, oy, interactive }: { w: FormWidget; ox: number; oy: number; interactive: boolean }) {
  const ed = useEditor();
  const stored = ed.doc.form[w.name];
  const set = (v: string | boolean | string[]) => ed.update((d) => ({ ...d, form: { ...d.form, [w.name]: v } }), `form:${w.name}`);
  const fontSize = Math.min(w.fontSize || 12, Math.max(6, w.h * 0.68));
  const style: React.CSSProperties = { position: "absolute", left: w.x - ox, top: w.y - oy, width: w.w, height: w.h, pointerEvents: interactive && !w.readOnly ? "auto" : "none", fontSize };
  const cls = "pdfe-field";
  if (w.kind === "checkbox") {
    const on = stored === undefined ? (w.value as boolean) : !!stored;
    return <input type="checkbox" aria-label={w.name} className={cls} style={style} checked={on} onChange={(e) => set(e.target.checked)} />;
  }
  if (w.kind === "radio") {
    const on = stored === undefined ? (w.value as boolean) : stored === w.onValue;
    return <input type="radio" aria-label={`${w.name}: ${w.onValue}`} className={cls} style={style} checked={on} onChange={() => set(w.onValue ?? "")} />;
  }
  if (w.kind === "choice") {
    const v = stored ?? w.value;
    return (
      <select aria-label={w.name} className={cls} style={style} multiple={w.multiSelect} value={v as string | string[]} onChange={(e) => set(w.multiSelect ? Array.from(e.target.selectedOptions, (o) => o.value) : e.target.value)}>
        {!w.multiSelect && <option value="" />}
        {w.options?.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  }
  const v = String(stored ?? w.value);
  return w.multiLine ? (
    <textarea aria-label={w.name} className={cls} style={{ ...style, resize: "none" }} value={v} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
  ) : (
    <input aria-label={w.name} className={cls} style={style} value={v} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
  );
}

// ───────── watermark, header and footer preview ─────────

function Decorations({ page, index, count, scale }: { page: PageRef; index: number; count: number; scale: number }) {
  const ed = useEditor();
  const { watermark: wm, headerFooter: hf } = ed.doc;
  const vs = viewSize(page);
  const inRange = (range: string) => {
    try {
      return parseRange(range, count).includes(index);
    } catch {
      return false;
    }
  };
  const items: React.ReactNode[] = [];
  if (wm.enabled && inRange(wm.pages)) {
    if (wm.kind === "image" && wm.image) {
      const w = vs.w * wm.scale;
      const centres = watermarkCentres(wm.layout, "image", vs, w, w * (wm.imageRatio ?? 1), wm.angle);
      centres.forEach(([x, y], i) =>
        items.push(<img key={`wi${i}`} src={wm.image!} alt="" className="absolute" style={{ left: x * scale, top: y * scale, width: w * scale, opacity: wm.opacity, transform: `translate(-50%, -50%) rotate(${-wm.angle}deg)` }} />),
      );
    } else if (wm.kind === "text" && wm.text.trim() && encodable(wm.text)) {
      const tw = lineWidth(wm.text, wm.font, wm.bold, false, wm.size);
      watermarkCentres(wm.layout, "text", vs, tw, wm.size, wm.angle).forEach(([x, y], i) =>
        items.push(
          <div key={`wt${i}`} className="absolute whitespace-pre" style={{ left: x * scale, top: y * scale, fontFamily: CSS_FONT[wm.font], fontWeight: wm.bold ? 700 : 400, fontSize: wm.size * scale, lineHeight: LINE_HEIGHT, color: wm.color, opacity: wm.opacity, transform: `translate(-50%, -50%) rotate(${-wm.angle}deg)` }}>
            {wm.text}
          </div>,
        ),
      );
    }
  }
  if (hf.enabled && inRange(hf.pages)) {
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
      const text = fillTokens(raw, index + hf.startAt, count + hf.startAt - 1, ed.fileName, new Date());
      if (!encodable(text)) continue;
      const w = lineWidth(text, "Helvetica", false, false, hf.size);
      const x = side === "left" ? hf.margin : side === "right" ? vs.w - hf.margin - w : vs.w / 2 - w / 2;
      const y = edge === "top" ? hf.margin : vs.h - hf.margin - hf.size * LINE_HEIGHT;
      items.push(
        <div key={`${side}${edge}`} className="absolute whitespace-pre" style={{ left: x * scale, top: y * scale, fontFamily: CSS_FONT.Helvetica, fontSize: hf.size * scale, lineHeight: LINE_HEIGHT, color: hf.color }}>
          {text}
        </div>,
      );
    }
  }
  if (!items.length) return null;
  return <div className="pointer-events-none absolute inset-0 overflow-hidden">{items}</div>;
}

// ───────── crop ─────────

function CropBox({ page, scale }: { page: PageRef; scale: number }) {
  const ed = useEditor();
  const fullRef = { ...page, crop: null };
  const vs = viewSize(fullRef);
  const initial = (): Rect => {
    if (!page.crop) return { x: vs.w * 0.05, y: vs.h * 0.05, w: vs.w * 0.9, h: vs.h * 0.9 };
    const c = page.crop;
    const a = pageToView(fullRef, c.x, c.y), b = pageToView(fullRef, c.x + c.w, c.y + c.h);
    return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
  };
  const [box, setBox] = useState<Rect>(initial);
  const s = scale;

  const drag = (e: RPointerEvent, edges: { l?: boolean; r?: boolean; t?: boolean; b?: boolean }) => {
    e.stopPropagation();
    e.preventDefault();
    const start = [e.clientX, e.clientY];
    const orig = box;
    const move = !edges.l && !edges.r && !edges.t && !edges.b;
    track(e, (ev) => {
      const dx = (ev.clientX - start[0]) / s, dy = (ev.clientY - start[1]) / s;
      let { x, y, w, h } = orig;
      if (move) {
        x = Math.min(Math.max(0, x + dx), vs.w - w);
        y = Math.min(Math.max(0, y + dy), vs.h - h);
      } else {
        if (edges.l) { const nx = Math.min(Math.max(0, x + dx), x + w - 20); w += x - nx; x = nx; }
        if (edges.t) { const ny = Math.min(Math.max(0, y + dy), y + h - 20); h += y - ny; y = ny; }
        if (edges.r) w = Math.min(Math.max(20, w + dx), vs.w - x);
        if (edges.b) h = Math.min(Math.max(20, h + dy), vs.h - y);
      }
      setBox({ x, y, w, h });
    });
  };

  const apply = (all: boolean) => {
    const crop = viewRectToCrop(fullRef, box);
    ed.update((d) => {
      if (!all) return patchPage(d, page.id, { crop });
      // The same margins on every page of the same size and turn.
      return { ...d, pages: d.pages.map((p) => (p.width === page.width && p.height === page.height && totalRotation(p) === totalRotation(page) ? { ...p, crop } : p)) };
    });
    ed.setCropping(null);
  };

  const handles: [string, { l?: boolean; r?: boolean; t?: boolean; b?: boolean }, React.CSSProperties][] = [
    ["nwse-resize", { l: true, t: true }, { left: -6, top: -6 }],
    ["nesw-resize", { r: true, t: true }, { right: -6, top: -6 }],
    ["nesw-resize", { l: true, b: true }, { left: -6, bottom: -6 }],
    ["nwse-resize", { r: true, b: true }, { right: -6, bottom: -6 }],
    ["ns-resize", { t: true }, { left: "50%", top: -6, marginLeft: -6 }],
    ["ns-resize", { b: true }, { left: "50%", bottom: -6, marginLeft: -6 }],
    ["ew-resize", { l: true }, { left: -6, top: "50%", marginTop: -6 }],
    ["ew-resize", { r: true }, { right: -6, top: "50%", marginTop: -6 }],
  ];

  return (
    <div className="absolute inset-0" style={{ touchAction: "none" }}>
      <div
        className="absolute cursor-move border-2 border-brand"
        style={{ left: box.x * s, top: box.y * s, width: box.w * s, height: box.h * s, boxShadow: "0 0 0 9999px rgb(15 23 42 / 0.45)" }}
        onPointerDown={(e) => drag(e, {})}
      >
        {handles.map(([cursor, edges, pos], i) => (
          <div key={i} className="absolute h-3 w-3 rounded-sm border-2 border-brand bg-white" style={{ ...pos, cursor }} onPointerDown={(e) => drag(e, edges)} />
        ))}
      </div>
      <div className="absolute top-2 left-1/2 flex -translate-x-1/2 gap-1 rounded-xl border border-line bg-surface p-1 shadow-pop">
        <button className="pdfe-chip bg-brand text-white" onClick={() => apply(false)}>
          <Check size={14} /> Crop
        </button>
        <button className="pdfe-chip" onClick={() => apply(true)}>Crop all like this</button>
        {page.crop && (
          <button className="pdfe-chip" onClick={() => (ed.update((d) => patchPage(d, page.id, { crop: null })), ed.setCropping(null))}>
            <RotateCcw size={14} /> Uncrop
          </button>
        )}
        <button className="pdfe-chip" aria-label="Cancel crop" onClick={() => ed.setCropping(null)}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

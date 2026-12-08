import { StickyNote } from "lucide-react";
import { useLayoutEffect, useRef, type PointerEvent as RPointerEvent } from "react";
import { CSS_FONT, LINE_HEIGHT } from "./fonts";
import { objectBox } from "./geometry";
import type { EditorObject, LineObject, TextObject } from "./types";

export type HandleKind = "move" | "rotate" | "nw" | "ne" | "sw" | "se" | "start" | "end";

interface Props {
  o: EditorObject;
  /** top-left of the page's visible area, in page space */
  ox: number;
  oy: number;
  /** CSS px per point (handles keep a constant on-screen size) */
  scale: number;
  selected: boolean;
  editing: boolean;
  interactive: boolean;
  onHandle: (kind: HandleKind, e: RPointerEvent) => void;
  onDoubleClick: () => void;
  onText: (text: string) => void;
  onEndEdit: () => void;
}

const arrowHead = (l: LineObject) => {
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
  const len = Math.hypot(dx, dy) || 1;
  const head = Math.min(len * 0.6, Math.max(8, l.width * 4));
  return [1, -1].map((side) => {
    const a = Math.atan2(dy, dx) + Math.PI + side * 0.5;
    return [l.x2 + head * Math.cos(a), l.y2 + head * Math.sin(a)];
  });
};

export function ObjectView({ o, ox, oy, scale, selected, editing, interactive, onHandle, onDoubleClick, onText, onEndEdit }: Props) {
  const hs = 10 / scale; // handle size in points
  const pe = interactive ? "auto" : "none";

  if (o.type === "line") {
    const pad = Math.max(o.width, 8) + 12;
    const b = objectBox(o);
    const x0 = b.x - pad, y0 = b.y - pad;
    const [h1, h2] = arrowHead(o);
    return (
      <svg
        className="absolute overflow-visible"
        style={{ left: x0 - ox, top: y0 - oy, width: b.w + pad * 2, height: b.h + pad * 2, pointerEvents: "none" }}
        viewBox={`${x0} ${y0} ${b.w + pad * 2} ${b.h + pad * 2}`}
      >
        <g stroke={o.color} strokeWidth={o.width} strokeLinecap="round" opacity={o.opacity} fill="none">
          <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} />
          {o.arrow && <polyline points={`${h1[0]},${h1[1]} ${o.x2},${o.y2} ${h2[0]},${h2[1]}`} />}
        </g>
        {/* a wide invisible stroke so thin lines are easy to grab */}
        <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke="transparent" strokeWidth={Math.max(o.width, 14 / scale)} style={{ pointerEvents: pe, cursor: "move" }} onPointerDown={(e) => onHandle("move", e)} />
        {selected && (
          <>
            <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke="var(--color-brand)" strokeWidth={1 / scale} strokeDasharray={`${4 / scale} ${3 / scale}`} />
            {(["start", "end"] as const).map((k) => (
              <circle
                key={k}
                cx={k === "start" ? o.x1 : o.x2}
                cy={k === "start" ? o.y1 : o.y2}
                r={hs / 1.6}
                fill="white"
                stroke="var(--color-brand)"
                strokeWidth={1.5 / scale}
                style={{ pointerEvents: "auto", cursor: "crosshair" }}
                onPointerDown={(e) => onHandle(k, e)}
              />
            ))}
          </>
        )}
      </svg>
    );
  }

  if (o.type === "markup") {
    const b = objectBox(o);
    return (
      <div className="absolute" style={{ left: b.x - ox, top: b.y - oy, width: b.w, height: b.h, pointerEvents: "none" }}>
        {o.rects.map((r, i) => (
          <div
            key={i}
            className="absolute"
            onPointerDown={(e) => onHandle("move", e)}
            style={{
              left: r.x - b.x,
              top: r.y - b.y,
              width: r.w,
              height: r.h,
              pointerEvents: pe,
              cursor: "pointer",
              ...(o.style === "highlight"
                ? { background: o.color, opacity: 0.4, mixBlendMode: "multiply" }
                : {
                    backgroundImage: `linear-gradient(${o.color}, ${o.color})`,
                    backgroundRepeat: "no-repeat",
                    backgroundSize: `100% ${Math.max(0.75, r.h * 0.07)}px`,
                    backgroundPosition: o.style === "underline" ? `0 ${r.h * 0.93 - Math.max(0.75, r.h * 0.07)}px` : `0 ${r.h * 0.55 - Math.max(0.75, r.h * 0.07) / 2}px`,
                  }),
            }}
          />
        ))}
        {selected && <div className="absolute inset-0" style={{ outline: `${1.5 / scale}px dashed var(--color-brand)`, outlineOffset: 2 / scale }} />}
      </div>
    );
  }

  return (
    <div
      className="absolute"
      style={{
        left: o.x - ox,
        top: o.y - oy,
        width: o.w,
        height: o.h,
        transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined,
        pointerEvents: pe,
        cursor: editing ? "text" : interactive ? "move" : undefined,
        touchAction: interactive ? "none" : undefined,
      }}
      onPointerDown={(e) => !editing && onHandle("move", e)}
      onDoubleClick={onDoubleClick}
    >
      <Body o={o} editing={editing} onText={onText} onEndEdit={onEndEdit} />
      {selected && !editing && (
        <>
          <div className="pointer-events-none absolute inset-0" style={{ outline: `${1.5 / scale}px solid var(--color-brand)`, outlineOffset: 1 / scale }} />
          {o.type !== "note" &&
            (["nw", "ne", "sw", "se"] as const).map((k) => (
              <div
                key={k}
                onPointerDown={(e) => onHandle(k, e)}
                className="absolute rounded-[2px] border-brand bg-white"
                style={{
                  width: hs,
                  height: hs,
                  borderWidth: 1.5 / scale,
                  left: k[1] === "w" ? -hs / 2 : undefined,
                  right: k[1] === "e" ? -hs / 2 : undefined,
                  top: k[0] === "n" ? -hs / 2 : undefined,
                  bottom: k[0] === "s" ? -hs / 2 : undefined,
                  cursor: k === "nw" || k === "se" ? "nwse-resize" : "nesw-resize",
                  touchAction: "none",
                }}
              />
            ))}
          {o.type !== "note" && (
            <>
              <div className="pointer-events-none absolute left-1/2 bg-brand" style={{ width: 1 / scale, height: 18 / scale, top: -18 / scale }} />
              <div
                onPointerDown={(e) => onHandle("rotate", e)}
                className="absolute left-1/2 rounded-full border-brand bg-white"
                title="Rotate (hold Shift for 15° steps)"
                style={{ width: hs * 1.2, height: hs * 1.2, borderWidth: 1.5 / scale, top: -18 / scale - hs * 0.6, marginLeft: -hs * 0.6, cursor: "grab", touchAction: "none" }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function Body({ o, editing, onText, onEndEdit }: { o: Exclude<EditorObject, LineObject | { type: "markup" }>; editing: boolean; onText: (t: string) => void; onEndEdit: () => void }) {
  switch (o.type) {
    case "text":
      return editing ? <TextEditor o={o} onText={onText} onEndEdit={onEndEdit} /> : <div style={textStyle(o)}>{o.text || " "}</div>;
    case "image":
      return <img src={o.src} alt="" draggable={false} className="block h-full w-full select-none" style={{ opacity: o.opacity }} />;
    case "shape": {
      const { w, h } = o;
      const sw = o.strokeWidth;
      const common = { stroke: o.stroke ?? "none", strokeWidth: o.stroke ? sw : 0, fill: o.fill ?? "none" };
      return (
        <svg className="absolute inset-0 overflow-visible" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ opacity: o.opacity }}>
          {o.shape === "rect" && <rect x={0} y={0} width={w} height={h} {...common} />}
          {o.shape === "ellipse" && <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...common} />}
          {o.shape === "check" && <path d={`M ${w * 0.08} ${h * 0.55} L ${w * 0.38} ${h * 0.88} L ${w * 0.94} ${h * 0.12}`} stroke={o.stroke ?? "#000"} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="miter" />}
          {o.shape === "cross" && <path d={`M ${w * 0.12} ${h * 0.12} L ${w * 0.88} ${h * 0.88} M ${w * 0.88} ${h * 0.12} L ${w * 0.12} ${h * 0.88}`} stroke={o.stroke ?? "#000"} strokeWidth={sw} fill="none" strokeLinecap="round" />}
        </svg>
      );
    }
    case "ink":
      return (
        <svg className="absolute inset-0 overflow-visible" width={o.w} height={o.h} viewBox={`0 0 ${o.w} ${o.h}`} style={{ opacity: o.opacity }}>
          {o.strokes.map((s, i) => (
            <polyline key={i} points={(s.length === 1 ? [s[0], [s[0][0] + 0.01, s[0][1]]] : s).map((p) => p.join(",")).join(" ")} stroke={o.color} strokeWidth={o.width} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      );
    case "note":
      return (
        <div className="flex h-full w-full items-center justify-center rounded-[3px] shadow-sm" style={{ background: o.color }} title={o.text || "Note"}>
          <StickyNote size={o.w * 0.7} color="#3a2f00" strokeWidth={2} />
        </div>
      );
  }
}

const textStyle = (o: TextObject) =>
  ({
    fontFamily: CSS_FONT[o.font],
    fontSize: o.size,
    lineHeight: LINE_HEIGHT,
    fontWeight: o.bold ? 700 : 400,
    fontStyle: o.italic ? "italic" : "normal",
    color: o.color,
    opacity: o.opacity,
    textAlign: o.align,
    whiteSpace: "pre",
    width: "100%",
    height: "100%",
    userSelect: "none",
  }) as const;

function TextEditor({ o, onText, onEndEdit }: { o: TextObject; onText: (t: string) => void; onEndEdit: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const focus = () => {
      const t = ref.current;
      if (!t || document.activeElement === t) return;
      t.focus({ preventScroll: true });
      t.setSelectionRange(t.value.length, t.value.length);
    };
    focus();
    // and again once the click that made the box has finished, in case it took the focus back
    const timer = setTimeout(focus, 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <textarea
      ref={ref}
      value={o.text}
      spellCheck
      onChange={(e) => onText(e.target.value)}
      onBlur={onEndEdit}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) onEndEdit();
      }}
      aria-label="Text"
      className="block resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
      style={{ ...textStyle(o), userSelect: "text", width: o.w + o.size, height: o.h, outline: `1px dashed var(--color-brand)` }}
    />
  );
}

import { Eraser, FileText, Image as ImageIcon, KeyRound, PenLine, Scissors, Search, Signature, Type, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "../components/shared/Modal";
import { Button } from "../components/shared/Button";
import { useApp } from "../state/AppContext";
import type { FileItem } from "../types";
import { cn } from "../utils/cn";
import { formatBytes } from "../utils/format";
import { parseRange, splitEvery, uid } from "./geometry";
import { loadImage, removeWhiteBackground, trimmedPng, type LoadedImage } from "./images";
import { inputCls, Row } from "./Inspector";
import type { SavedSignature } from "./state";

// ───────────────────────── password ─────────────────────────

export function PasswordDialog({ fileName, wrong, onSubmit, onCancel }: { fileName: string; wrong: boolean; onSubmit: (pw: string) => void; onCancel: () => void }) {
  const [pw, setPw] = useState("");
  return (
    <Modal
      title="This PDF is password-protected"
      subtitle={fileName}
      icon={KeyRound}
      onClose={onCancel}
      width={400}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!pw} onClick={() => onSubmit(pw)}>
            Open
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), pw && onSubmit(pw))}>
        <Row label="Password" hint={wrong ? <span className="text-danger">That password isn't right. Try again.</span> : undefined}>
          <input type="password" autoFocus autoComplete="off" className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} />
        </Row>
      </form>
    </Modal>
  );
}

// ───────────────────────── confirm ─────────────────────────

export function ConfirmDialog({ title, message, confirmLabel, danger, onConfirm, onCancel }: { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      width={420}
      tone={danger ? "danger" : "brand"}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[13.5px] leading-relaxed text-ink-2">{message}</p>
    </Modal>
  );
}

// ───────────────────────── pick files from Zendri Space ─────────────────────────

export function SpacePicker({ kinds, multiple, title, onPick, onCancel, excludeId }: { kinds: FileItem["kind"][]; multiple: boolean; title: string; onPick: (files: FileItem[]) => void; onCancel: () => void; excludeId?: string }) {
  const app = useApp();
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const list = useMemo(
    () =>
      app.files
        .filter((f) => kinds.includes(f.kind) && f.id !== excludeId && f.name.toLowerCase().includes(q.trim().toLowerCase()))
        .sort((a, b) => b.modified.localeCompare(a.modified))
        .slice(0, 300),
    [app.files, kinds, q, excludeId],
  );
  const folder = (f: FileItem) => (f.parentId ? (app.getFile(f.parentId)?.name ?? "") : "Zendri Space");
  const toggle = (id: string) => setChosen((c) => (multiple ? (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]) : [id]));
  return (
    <Modal
      title={title}
      icon={Search}
      onClose={onCancel}
      width={520}
      footer={
        <>
          <span className="mr-auto text-[12.5px] text-ink-3">{chosen.length ? `${chosen.length} selected` : ""}</span>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!chosen.length} onClick={() => onPick(chosen.map((id) => app.getFile(id)!).filter(Boolean))}>
            Add
          </Button>
        </>
      }
    >
      <input autoFocus className={cn(inputCls, "mb-3")} placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
      {!list.length && <p className="py-8 text-center text-[13px] text-ink-3">No {kinds.includes("pdf") && kinds.includes("image") ? "PDFs or pictures" : kinds.includes("pdf") ? "PDFs" : "pictures"} found.</p>}
      <ul className="space-y-0.5">
        {list.map((f) => (
          <li key={f.id}>
            <button
              onClick={() => toggle(f.id)}
              onDoubleClick={() => !multiple && onPick([f])}
              aria-pressed={chosen.includes(f.id)}
              className={cn("focus-ring flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-subtle", chosen.includes(f.id) && "bg-brand-soft hover:bg-brand-soft")}
            >
              {f.kind === "pdf" ? <FileText size={18} className="shrink-0 text-danger" /> : <ImageIcon size={18} className="shrink-0 text-brand" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-ink">{f.name}</span>
                <span className="block truncate text-[11.5px] text-ink-3">
                  {folder(f)} · {formatBytes(f.size)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// ───────────────────────── signatures ─────────────────────────

const SCRIPT_FONTS = [
  "'Segoe Script', 'Snell Roundhand', 'Brush Script MT', cursive",
  "'Brush Script MT', 'Segoe Script', 'Apple Chancery', cursive",
  "'Lucida Handwriting', 'Apple Chancery', 'Segoe Script', cursive",
  "'Ink Free', 'Bradley Hand', 'Segoe Print', cursive",
];

export function SignatureDialog({ saved, onUse, onCancel }: { saved: SavedSignature[]; onUse: (s: SavedSignature, isNew: boolean) => void; onCancel: () => void }) {
  const [tab, setTab] = useState<"draw" | "type" | "upload">("draw");
  const [kind, setKind] = useState<SavedSignature["kind"]>("signature");
  const [color, setColor] = useState("#111827");
  const [result, setResult] = useState<LoadedImage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const done = () => result && onUse({ id: uid(), src: result.src, width: result.width, height: result.height, kind }, true);

  return (
    <Modal
      title="Add a signature"
      subtitle="Kept while this PDF is open, so you can use it again."
      icon={Signature}
      onClose={onCancel}
      width={600}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!result} onClick={done}>
            Place on page
          </Button>
        </>
      }
    >
      {saved.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 text-[12px] font-medium text-ink-2">Used in this document</p>
          <div className="flex flex-wrap gap-2">
            {saved.map((s) => (
              <button key={s.id} onClick={() => onUse(s, false)} className="focus-ring flex h-16 items-center rounded-xl border border-line bg-white px-3 hover:border-brand" title={`Use this ${s.kind}`}>
                <img src={s.src} alt={s.kind} className="max-h-12 max-w-40" />
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-line-strong bg-subtle p-0.5">
          {(
            [
              ["draw", "Draw", PenLine],
              ["type", "Type", Type],
              ["upload", "Upload", Upload],
            ] as const
          ).map(([k, label, Icon]) => (
            <button key={k} onClick={() => (setTab(k), setResult(null), setError(null))} aria-pressed={tab === k} className={cn("focus-ring flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] text-ink-2", tab === k && "bg-surface text-ink shadow-card")}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-lg border border-line-strong bg-subtle p-0.5">
          {(["signature", "initials"] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={cn("focus-ring h-8 rounded-md px-3 text-[13px] text-ink-2 capitalize", kind === k && "bg-surface text-ink shadow-card")}>
              {k}
            </button>
          ))}
        </div>
      </div>
      {tab !== "upload" && (
        <div className="mb-3 flex items-center gap-2 text-[12px] text-ink-2">
          Ink
          {["#111827", "#1d3fbf", "#0b3d91"].map((c) => (
            <button key={c} aria-label={`Ink ${c}`} onClick={() => setColor(c)} className={cn("h-5 w-5 rounded-full ring-1 ring-black/15", color === c && "ring-2 ring-brand ring-offset-2 ring-offset-surface")} style={{ background: c }} />
          ))}
        </div>
      )}
      {tab === "draw" && <DrawPad color={color} onChange={setResult} />}
      {tab === "type" && <TypePad color={color} initials={kind === "initials"} onChange={setResult} />}
      {tab === "upload" && <UploadPad onChange={setResult} onError={setError} />}
      {error && <p className="mt-2 text-[12.5px] text-danger">{error}</p>}
    </Modal>
  );
}

function DrawPad({ color, onChange }: { color: string; onChange: (r: LoadedImage | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[number, number][][]>([]);
  const [empty, setEmpty] = useState(true);

  const redraw = () => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6 * (c.width / c.clientWidth);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokes.current) {
      ctx.beginPath();
      s.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y);
        else {
          // smooth the line through the midpoints
          const [px, py] = s[i - 1];
          ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        }
      });
      const last = s[s.length - 1];
      ctx.lineTo(last[0] + (s.length === 1 ? 0.1 : 0), last[1]);
      ctx.stroke();
    }
  };

  useEffect(() => {
    const c = ref.current!;
    c.width = c.clientWidth * 2;
    c.height = c.clientHeight * 2;
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    redraw();
    if (!empty) onChange(trimmedPng(ref.current!));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color]);

  const point = (e: React.PointerEvent): [number, number] => {
    const c = ref.current!;
    const b = c.getBoundingClientRect();
    return [((e.clientX - b.left) * c.width) / b.width, ((e.clientY - b.top) * c.height) / b.height];
  };

  return (
    <div>
      <div className="relative">
        <canvas
          ref={ref}
          aria-label="Draw your signature here"
          className="block h-48 w-full cursor-crosshair rounded-xl border border-dashed border-line-strong bg-white"
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            strokes.current.push([point(e)]);
            setEmpty(false);
            redraw();
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            strokes.current[strokes.current.length - 1].push(point(e));
            redraw();
          }}
          onPointerUp={() => onChange(trimmedPng(ref.current!))}
        />
        <div className="pointer-events-none absolute right-6 bottom-10 left-6 border-b border-line-strong" />
        {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] text-ink-3">Sign here with your mouse, finger or pen</span>}
      </div>
      <button
        className="mt-2 text-[12.5px] text-brand-ink hover:underline"
        onClick={() => {
          strokes.current = [];
          setEmpty(true);
          redraw();
          onChange(null);
        }}
      >
        Clear
      </button>
    </div>
  );
}

function TypePad({ color, initials, onChange }: { color: string; initials: boolean; onChange: (r: LoadedImage | null) => void }) {
  const [text, setText] = useState("");
  const [font, setFont] = useState(0);
  useEffect(() => {
    if (!text.trim()) return onChange(null);
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    const px = 120;
    ctx.font = `${px}px ${SCRIPT_FONTS[font]}`;
    const w = ctx.measureText(text).width;
    c.width = Math.ceil(w + px);
    c.height = Math.ceil(px * 1.8);
    ctx.font = `${px}px ${SCRIPT_FONTS[font]}`;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    ctx.fillText(text, px / 2, c.height / 2);
    onChange(trimmedPng(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, font, color]);
  return (
    <div className="space-y-3">
      <input autoFocus className={inputCls} placeholder={initials ? "Your initials" : "Your full name"} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        {SCRIPT_FONTS.map((f, i) => (
          <button key={f} onClick={() => setFont(i)} aria-pressed={font === i} className={cn("focus-ring h-16 truncate rounded-xl border bg-white px-3 text-[28px]", font === i ? "border-brand ring-2 ring-brand/30" : "border-line")} style={{ fontFamily: f, color }}>
            {text || (initials ? "A.B." : "Your Name")}
          </button>
        ))}
      </div>
    </div>
  );
}

function UploadPad({ onChange, onError }: { onChange: (r: LoadedImage | null) => void; onError: (m: string | null) => void }) {
  const [orig, setOrig] = useState<LoadedImage | null>(null);
  const [clean, setClean] = useState(true);
  const [shown, setShown] = useState<LoadedImage | null>(null);
  useEffect(() => {
    if (!orig) return;
    let live = true;
    (clean ? removeWhiteBackground(orig.src) : Promise.resolve(orig)).then((r) => {
      if (!live) return;
      setShown(r);
      onChange(r);
    });
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orig, clean]);
  return (
    <div className="space-y-3">
      <label className="focus-within:ring-brand flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-subtle text-[13px] text-ink-2 hover:border-brand">
        <Upload size={18} />
        Choose a picture of your signature (PNG, JPEG…)
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            onError(null);
            try {
              setOrig(await loadImage(f));
            } catch (err) {
              onError((err as Error).message);
            }
          }}
        />
      </label>
      {orig && (
        <>
          <label className="flex items-center gap-2 text-[13px] text-ink">
            <input type="checkbox" className="accent-[var(--color-brand)]" checked={clean} onChange={(e) => setClean(e.target.checked)} />
            <Eraser size={14} className="text-ink-2" /> Remove the white background
          </label>
          {shown && (
            <div className="pdfe-checker flex h-32 items-center justify-center rounded-xl border border-line">
              <img src={shown.src} alt="Signature preview" className="max-h-28 max-w-full" />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ───────────────────────── split / extract ─────────────────────────

export interface SplitPlan {
  groups: number[][];
  names: string[];
  to: "space" | "download";
}

export function SplitDialog({ count, baseName, initialRange, onRun, onCancel }: { count: number; baseName: string; initialRange?: string; onRun: (plan: SplitPlan) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<"extract" | "every" | "single">("extract");
  const [range, setRange] = useState(initialRange ?? "");
  const [every, setEvery] = useState(2);
  const [to, setTo] = useState<"space" | "download">("space");
  let plan: SplitPlan | null = null;
  let error: string | null = null;
  try {
    if (mode === "extract") {
      if (!range.trim()) throw new Error("Type the pages to save, like 1-3, 5.");
      const g = parseRange(range, count);
      if (!g.length) throw new Error("Those pages aren't in this document.");
      plan = { groups: [g], names: [`${baseName} (pages ${range.trim().replace(/\s+/g, "")}).pdf`], to };
    } else {
      const groups = splitEvery(count, mode === "single" ? 1 : Math.max(1, every));
      plan = { groups, names: groups.map((g) => `${baseName} (${g.length === 1 ? `page ${g[0] + 1}` : `pages ${g[0] + 1}-${g[g.length - 1] + 1}`}).pdf`), to };
    }
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <Modal
      title="Split or extract pages"
      subtitle="Makes new PDFs with your changes; this one stays as it is."
      icon={Scissors}
      onClose={onCancel}
      width={460}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!plan} onClick={() => plan && onRun(plan)}>
            {plan && plan.groups.length > 1 ? `Make ${plan.groups.length} files` : "Make file"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2">
          {(
            [
              ["extract", "Save some pages as a new PDF"],
              ["every", "Split every few pages"],
              ["single", "Split into single pages"],
            ] as const
          ).map(([m, label]) => (
            <label key={m} className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-ink">
              <input type="radio" name="pdfe-split" className="accent-[var(--color-brand)]" checked={mode === m} onChange={() => setMode(m)} />
              {label}
            </label>
          ))}
        </div>
        {mode === "extract" && (
          <Row label="Pages" hint={error ?? `${plan?.groups[0].length} of ${count} pages`}>
            <input autoFocus className={inputCls} placeholder="e.g. 1-3, 5" value={range} onChange={(e) => setRange(e.target.value)} />
          </Row>
        )}
        {mode === "every" && (
          <Row label="Pages per file" hint={plan ? `${plan.groups.length} files` : error}>
            <input type="number" min={1} max={count} className={inputCls} value={every} onChange={(e) => setEvery(Math.max(1, Number(e.target.value) || 1))} />
          </Row>
        )}
        <div className="space-y-2 border-t border-line pt-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-ink">
            <input type="radio" name="pdfe-split-to" className="accent-[var(--color-brand)]" checked={to === "space"} onChange={() => setTo("space")} />
            Save to the same folder in Zendri Space
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-ink">
            <input type="radio" name="pdfe-split-to" className="accent-[var(--color-brand)]" checked={to === "download"} onChange={() => setTo("download")} />
            Download to this device
          </label>
        </div>
      </div>
    </Modal>
  );
}

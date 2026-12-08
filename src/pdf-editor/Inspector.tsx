import { AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Bold, Copy, Eraser, ImagePlus, Italic, Lock, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { encodable, textBoxSize } from "./fonts";
import { anchoredBox, parseRange, uid } from "./geometry";
import { patchObject, removeObject, useEditor } from "./state";
import type { EditorObject, FontFamily, HeaderFooter, Permissions, Security, TextObject, Watermark } from "./types";
import { cn } from "../utils/cn";

// ───────────────────────── small controls ─────────────────────────

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] leading-snug text-ink-3">{hint}</span>}
    </label>
  );
}

export const inputCls = "focus-ring h-8 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-[13px] text-ink placeholder:text-ink-3";

function Num({ value, onChange, min, max, step = 1, suffix }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  return (
    <div className="relative">
      <input
        type="number"
        className={cn(inputCls, suffix && "pr-8")}
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
        }}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[12px] text-ink-3">{suffix}</span>}
    </div>
  );
}

function ColorPick({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const swatches = ["#111827", "#1d3fbf", "#d1453b", "#0a7d32", "#f59e0b", "#ffe14d", "#ffffff"];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {swatches.map((c) => (
        <button
          key={c}
          aria-label={`${label} ${c}`}
          onClick={() => onChange(c)}
          className={cn("focus-ring h-6 w-6 rounded-full ring-1 ring-black/15", value.toLowerCase() === c && "ring-2 ring-brand ring-offset-2 ring-offset-surface")}
          style={{ background: c }}
        />
      ))}
      <input type="color" aria-label={`${label}: custom`} value={value} onChange={(e) => onChange(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-line bg-transparent p-0" />
    </div>
  );
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink select-none">
      <input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-line-strong bg-subtle p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          aria-label={o.title}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("focus-ring flex h-7 min-w-8 items-center justify-center gap-1 rounded-md px-2 text-[12.5px] text-ink-2", value === o.value && "bg-surface text-ink shadow-card")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Slider = ({ value, onChange, min = 0, max = 1, step = 0.05 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) => (
  <input type="range" className="w-full accent-[var(--color-brand)]" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
);

const FONT_OPTIONS: { value: FontFamily; label: string }[] = [
  { value: "Helvetica", label: "Sans" },
  { value: "Times", label: "Serif" },
  { value: "Courier", label: "Mono" },
];

// ───────────────────────── selected object ─────────────────────────

export function ObjectPanel({ o, onRemoveWhite }: { o: EditorObject; onRemoveWhite: (src: string) => Promise<string> }) {
  const ed = useEditor();
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<EditorObject>, group = `prop:${o.id}:${Object.keys(patch).join()}`) => ed.update((d) => patchObject(d, o.id, patch), group);
  const setText = (patch: Partial<TextObject>) => {
    if (o.type !== "text") return;
    const next = { ...o, ...patch };
    const size = textBoxSize(next);
    set({ ...patch, ...anchoredBox(o, o.rotation, [1, 1], size.w, size.h) });
  };
  const title = { text: "Text", image: o.type === "image" && o.role === "signature" ? "Signature" : "Picture", shape: "Shape", line: "Line", ink: "Drawing", markup: "Text marking", note: "Note" }[o.type];

  const order = (dir: 1 | -1) =>
    ed.update((d) => {
      const list = d.objects.filter((x) => x.id !== o.id);
      const same = d.objects.filter((x) => x.pageId === o.pageId);
      const i = same.findIndex((x) => x.id === o.id);
      const target = same[i + dir];
      if (!target) return d;
      const at = list.findIndex((x) => x.id === target.id);
      list.splice(dir > 0 ? at + 1 : at, 0, o);
      return { ...d, objects: list };
    });

  const duplicate = () => {
    const id = uid();
    const shift = 12;
    const copy: EditorObject =
      o.type === "line"
        ? { ...o, id, x1: o.x1 + shift, y1: o.y1 + shift, x2: o.x2 + shift, y2: o.y2 + shift }
        : o.type === "markup"
          ? { ...o, id }
          : { ...o, id, x: o.x + shift, y: o.y + shift };
    ed.update((d) => ({ ...d, objects: [...d.objects, copy] }));
    ed.select(id);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
        <div className="flex">
          <IconBtn label="Bring forward" icon={ArrowUpToLine} onClick={() => order(1)} />
          <IconBtn label="Send backward" icon={ArrowDownToLine} onClick={() => order(-1)} />
          <IconBtn label="Duplicate" icon={Copy} onClick={duplicate} />
          <IconBtn label="Delete" icon={Trash2} danger onClick={() => (ed.update((d) => removeObject(d, o.id)), ed.select(null))} />
        </div>
      </div>

      {o.type === "text" && (
        <>
          <Row label="Text" hint={!encodable(o.text, o.font) ? "Some characters aren't in the PDF's built-in fonts, so this text is saved as a sharp picture (it won't be searchable)." : undefined}>
            <textarea className={cn(inputCls, "h-20 resize-y py-1.5")} value={o.text} onChange={(e) => setText({ text: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
          </Row>
          <div className="flex flex-wrap items-center gap-2">
            <Seg value={o.font} options={FONT_OPTIONS} onChange={(font) => (setText({ font }), ed.setDefaults({ font }))} />
            <Seg value={o.bold ? "b" : ""} options={[{ value: "b", label: <Bold size={14} />, title: "Bold" }]} onChange={() => setText({ bold: !o.bold })} />
            <Seg value={o.italic ? "i" : ""} options={[{ value: "i", label: <Italic size={14} />, title: "Italic" }]} onChange={() => setText({ italic: !o.italic })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Row label="Size">
              <Num value={o.size} min={4} max={300} step={0.5} suffix="pt" onChange={(size) => (setText({ size }), ed.setDefaults({ size }))} />
            </Row>
            <Row label="Align">
              <Seg
                value={o.align}
                options={[
                  { value: "left", label: <AlignLeft size={14} />, title: "Align left" },
                  { value: "center", label: <AlignCenter size={14} />, title: "Centre" },
                  { value: "right", label: <AlignRight size={14} />, title: "Align right" },
                ]}
                onChange={(align) => setText({ align })}
              />
            </Row>
          </div>
          <Row label="Colour">
            <ColorPick label="Text colour" value={o.color} onChange={(color) => (set({ color }), ed.setDefaults({ textColor: color }))} />
          </Row>
        </>
      )}

      {o.type === "image" && (
        <button
          className="pdfe-chip w-full justify-center"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              set({ src: await onRemoveWhite(o.src) }, undefined);
            } catch (e) {
              ed.toast((e as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Eraser size={14} /> {busy ? "Working…" : "Remove white background"}
        </button>
      )}

      {o.type === "shape" && (
        <>
          {o.shape !== "check" && o.shape !== "cross" && (
            <Row label="Fill">
              <div className="flex items-center gap-2">
                <Toggle checked={!!o.fill} onChange={(on) => set({ fill: on ? (o.fill ?? "#ffffff") : null })}>
                  Filled
                </Toggle>
                {o.fill && <ColorPick label="Fill colour" value={o.fill} onChange={(fill) => set({ fill })} />}
              </div>
            </Row>
          )}
          <Row label="Outline">
            <div className="space-y-2">
              {o.shape !== "check" && o.shape !== "cross" && (
                <Toggle checked={!!o.stroke} onChange={(on) => set({ stroke: on ? (o.stroke ?? "#111827") : null, strokeWidth: on ? Math.max(1, o.strokeWidth) : o.strokeWidth })}>
                  Outlined
                </Toggle>
              )}
              {o.stroke && <ColorPick label="Outline colour" value={o.stroke} onChange={(stroke) => (set({ stroke }), ed.setDefaults({ stroke }))} />}
            </div>
          </Row>
          {o.stroke && (
            <Row label="Thickness">
              <Num value={o.strokeWidth} min={0.25} max={40} step={0.25} suffix="pt" onChange={(strokeWidth) => (set({ strokeWidth }), ed.setDefaults({ strokeWidth }))} />
            </Row>
          )}
        </>
      )}

      {o.type === "line" && (
        <>
          <Toggle checked={o.arrow} onChange={(arrow) => set({ arrow })}>
            Arrowhead
          </Toggle>
          <Row label="Colour">
            <ColorPick label="Line colour" value={o.color} onChange={(color) => (set({ color }), ed.setDefaults({ stroke: color }))} />
          </Row>
          <Row label="Thickness">
            <Num value={o.width} min={0.25} max={40} step={0.25} suffix="pt" onChange={(width) => (set({ width }), ed.setDefaults({ strokeWidth: width }))} />
          </Row>
        </>
      )}

      {o.type === "ink" && (
        <>
          <Row label="Colour">
            <ColorPick label="Ink colour" value={o.color} onChange={(color) => (set({ color }), ed.setDefaults({ ink: color }))} />
          </Row>
          <Row label="Thickness">
            <Num value={o.width} min={0.25} max={30} step={0.25} suffix="pt" onChange={(width) => (set({ width }), ed.setDefaults({ inkWidth: width }))} />
          </Row>
        </>
      )}

      {o.type === "markup" && (
        <>
          <Seg
            value={o.style}
            options={[
              { value: "highlight", label: "Highlight" },
              { value: "underline", label: "Underline" },
              { value: "strike", label: "Strike" },
            ]}
            onChange={(style) => set({ style })}
          />
          <Row label="Colour">
            <ColorPick label="Marking colour" value={o.color} onChange={(color) => (set({ color }), ed.setDefaults(o.style === "highlight" ? { highlight: color } : { markupLine: color }))} />
          </Row>
        </>
      )}

      {o.type === "note" && (
        <>
          <Row label="Note" hint="Saved as a PDF comment: readers show it as a note icon you can open.">
            <textarea autoFocus className={cn(inputCls, "h-28 resize-y py-1.5")} value={o.text} placeholder="Write a note…" onChange={(e) => set({ text: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
          </Row>
          <Row label="Colour">
            <ColorPick label="Note colour" value={o.color} onChange={(color) => set({ color })} />
          </Row>
        </>
      )}

      {o.type !== "markup" && o.type !== "note" && (
        <Row label={`Opacity · ${Math.round(o.opacity * 100)}%`}>
          <Slider value={o.opacity} min={0.05} onChange={(opacity) => set({ opacity })} />
        </Row>
      )}
      {"rotation" in o && o.type !== "note" && (
        <Row label="Rotation">
          <Num value={o.rotation} min={-180} max={180} suffix="°" onChange={(rotation) => set({ rotation })} />
        </Row>
      )}
    </div>
  );
}

function IconBtn({ label, icon: Icon, onClick, danger }: { label: string; icon: typeof Bold; onClick: () => void; danger?: boolean }) {
  return (
    <button title={label} aria-label={label} onClick={onClick} className={cn("focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-subtle hover:text-ink", danger && "hover:bg-danger-soft hover:text-danger")}>
      <Icon size={16} />
    </button>
  );
}

// ───────────────────────── document settings ─────────────────────────

function Section({ title, on, onToggle, children }: { title: string; on?: boolean; onToggle?: (v: boolean) => void; children: ReactNode }) {
  return (
    <section className="border-b border-line py-4 first:pt-1 last:border-0">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
        {onToggle && (
          <button
            role="switch"
            aria-checked={on}
            aria-label={title}
            onClick={() => onToggle(!on)}
            className={cn("focus-ring relative h-5 w-9 rounded-full transition-colors", on ? "bg-brand" : "bg-line-strong")}
          >
            <span className={cn("absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
          </button>
        )}
      </div>
      {(on ?? true) && <div className="space-y-3">{children}</div>}
    </section>
  );
}

const rangeHint = (range: string, count: number) => {
  try {
    const n = parseRange(range, count).length;
    return range.trim() ? `${n} of ${count} pages` : "All pages. Or type pages like 1-3, 5.";
  } catch (e) {
    return <span className="text-danger">{(e as Error).message}</span>;
  }
};

export function DocumentPanel({ onPickWatermarkImage, openedWithPassword, ownerOnly, formFields, confirm, setConfirm }: { onPickWatermarkImage: () => void; openedWithPassword: boolean; ownerOnly: boolean; formFields: boolean; confirm: string; setConfirm: (v: string) => void }) {
  const ed = useEditor();
  const { watermark: wm, headerFooter: hf, security: sec } = ed.doc;
  const count = ed.doc.pages.length;
  const setWm = (p: Partial<Watermark>) => ed.update((d) => ({ ...d, watermark: { ...d.watermark, ...p } }), `wm:${Object.keys(p).join()}`);
  const setHf = (p: Partial<HeaderFooter>) => ed.update((d) => ({ ...d, headerFooter: { ...d.headerFooter, ...p } }), `hf:${Object.keys(p).join()}`);
  const setSec = (p: Partial<Security>) => ed.update((d) => ({ ...d, security: { ...d.security, ...p } }), `sec:${Object.keys(p).join()}`);
  const setPerm = (p: Partial<Permissions>) => setSec({ permissions: { ...sec.permissions, ...p } });
  const slots: [keyof HeaderFooter, string][] = [
    ["headerLeft", "Top left"],
    ["headerCenter", "Top centre"],
    ["headerRight", "Top right"],
    ["footerLeft", "Bottom left"],
    ["footerCenter", "Bottom centre"],
    ["footerRight", "Bottom right"],
  ];
  const hfBad = slots.some(([k]) => !encodable(String(hf[k])));

  return (
    <div>
      <Section title="Watermark" on={wm.enabled} onToggle={(enabled) => setWm({ enabled })}>
        <Seg value={wm.kind} options={[{ value: "text", label: "Text" }, { value: "image", label: "Picture" }]} onChange={(kind) => setWm({ kind })} />
        {wm.kind === "text" ? (
          <>
            <Row label="Text" hint={!encodable(wm.text) ? <span className="text-danger">Watermarks can only use Western European letters. Use a picture watermark for other scripts.</span> : undefined}>
              <input className={inputCls} value={wm.text} onChange={(e) => setWm({ text: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
            </Row>
            <div className="flex flex-wrap items-center gap-2">
              <Seg value={wm.font} options={FONT_OPTIONS} onChange={(font) => setWm({ font })} />
              <Seg value={wm.bold ? "b" : ""} options={[{ value: "b", label: <Bold size={14} />, title: "Bold" }]} onChange={() => setWm({ bold: !wm.bold })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Row label="Size">
                <Num value={wm.size} min={6} max={300} suffix="pt" onChange={(size) => setWm({ size })} />
              </Row>
              <Row label="Angle">
                <Num value={wm.angle} min={-180} max={180} suffix="°" onChange={(angle) => setWm({ angle })} />
              </Row>
            </div>
            <Row label="Colour">
              <ColorPick label="Watermark colour" value={wm.color} onChange={(color) => setWm({ color })} />
            </Row>
          </>
        ) : (
          <>
            <button className="pdfe-chip w-full justify-center" onClick={onPickWatermarkImage}>
              <ImagePlus size={14} /> {wm.image ? "Change picture…" : "Choose picture…"}
            </button>
            {wm.image && <img src={wm.image} alt="Watermark picture" className="mx-auto max-h-20 rounded border border-line" />}
            <div className="grid grid-cols-2 gap-3">
              <Row label={`Width · ${Math.round(wm.scale * 100)}%`}>
                <Slider value={wm.scale} min={0.1} max={1} onChange={(scale) => setWm({ scale })} />
              </Row>
              <Row label="Angle">
                <Num value={wm.angle} min={-180} max={180} suffix="°" onChange={(angle) => setWm({ angle })} />
              </Row>
            </div>
          </>
        )}
        <Row label={`Opacity · ${Math.round(wm.opacity * 100)}%`}>
          <Slider value={wm.opacity} min={0.05} onChange={(opacity) => setWm({ opacity })} />
        </Row>
        <Seg value={wm.layout} options={[{ value: "center", label: "Once, centred" }, { value: "tile", label: "Repeated" }]} onChange={(layout) => setWm({ layout })} />
        <Row label="Pages" hint={rangeHint(wm.pages, count)}>
          <input className={inputCls} value={wm.pages} placeholder="All" onChange={(e) => setWm({ pages: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
        </Row>
      </Section>

      <Section title="Header, footer & page numbers" on={hf.enabled} onToggle={(enabled) => setHf({ enabled })}>
        <div className="flex flex-wrap gap-1.5">
          <button className="pdfe-chip" onClick={() => setHf({ footerCenter: "Page {n} of {total}", footerRight: "" })}>Page 1 of 9</button>
          <button className="pdfe-chip" onClick={() => setHf({ footerCenter: "", footerRight: "{n}" })}>9 at bottom right</button>
          <button className="pdfe-chip" onClick={() => setHf({ headerLeft: "{name}", headerRight: "{date}" })}>Name & date on top</button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {slots.map(([k, label]) => (
            <input key={k} aria-label={label} title={label} placeholder={label} className={cn(inputCls, "px-2 text-[12px]")} value={String(hf[k])} onChange={(e) => setHf({ [k]: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
          ))}
        </div>
        <p className="text-[11.5px] leading-snug text-ink-3">
          Use <code>{"{n}"}</code> page number, <code>{"{total}"}</code> page count, <code>{"{date}"}</code> today, <code>{"{name}"}</code> file name.
          {hfBad && <span className="block text-danger">Only Western European letters can be used here.</span>}
        </p>
        <div className="grid grid-cols-3 gap-2">
          <Row label="Size">
            <Num value={hf.size} min={5} max={48} suffix="pt" onChange={(size) => setHf({ size })} />
          </Row>
          <Row label="Margin">
            <Num value={hf.margin} min={0} max={200} suffix="pt" onChange={(margin) => setHf({ margin })} />
          </Row>
          <Row label="Start at">
            <Num value={hf.startAt} min={0} max={9999} onChange={(startAt) => setHf({ startAt: Math.round(startAt) })} />
          </Row>
        </div>
        <Row label="Colour">
          <ColorPick label="Header colour" value={hf.color} onChange={(color) => setHf({ color })} />
        </Row>
        <Row label="Pages" hint={rangeHint(hf.pages, count)}>
          <input className={inputCls} value={hf.pages} placeholder="All" onChange={(e) => setHf({ pages: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
        </Row>
      </Section>

      <Section title="Password & permissions">
        <div className="space-y-2">
          {(["keep", "none", "set"] as const).map((m) => (
            <label key={m} className="flex cursor-pointer items-start gap-2.5 text-[13px] text-ink">
              <input type="radio" name="pdfe-sec" className="mt-0.5 accent-[var(--color-brand)]" checked={sec.mode === m} onChange={() => setSec({ mode: m })} />
              <span>
                {m === "keep" && (openedWithPassword ? "Keep the current password" : "No password (as it is now)")}
                {m === "none" && (openedWithPassword ? "Remove the password" : "No password, and lift any restrictions")}
                {m === "set" && "Set a new password"}
              </span>
            </label>
          ))}
          {ownerOnly && sec.mode === "keep" && <p className="text-[11.5px] leading-snug text-ink-3">This file had print or copy restrictions. They are lifted when you save unless you set new ones below.</p>}
        </div>
        {sec.mode === "set" && (
          <div className="space-y-3 rounded-xl bg-subtle p-3">
            <Row label="Password to open" hint="Leave empty to let anyone open it but still restrict editing below.">
              <input type="password" autoComplete="new-password" className={inputCls} value={sec.userPassword} onChange={(e) => setSec({ userPassword: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
            </Row>
            {sec.userPassword && (
              <Row label="Type it again" hint={confirm && confirm !== sec.userPassword ? <span className="text-danger">The passwords don't match.</span> : undefined}>
                <input type="password" autoComplete="new-password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
              </Row>
            )}
            <Toggle checked={sec.restrict} onChange={(restrict) => setSec({ restrict })}>
              <Lock size={14} className="text-ink-2" /> Restrict printing, copying and editing
            </Toggle>
            {sec.restrict && (
              <>
                <Row label="Permissions password" hint="Needed to change the restrictions. If empty, a random one is used, so they can't be lifted.">
                  <input type="password" autoComplete="new-password" className={inputCls} value={sec.ownerPassword} onChange={(e) => setSec({ ownerPassword: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
                </Row>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      ["printing", "Allow printing"],
                      ["copying", "Allow copying text and pictures"],
                      ["modifying", "Allow changes"],
                      ["annotating", "Allow comments"],
                      ["fillingForms", "Allow filling in forms"],
                    ] as [keyof Permissions, string][]
                  ).map(([k, label]) => (
                    <Toggle key={k} checked={sec.permissions[k]} onChange={(v) => setPerm({ [k]: v })}>
                      {label}
                    </Toggle>
                  ))}
                </div>
                <p className="text-[11.5px] leading-snug text-ink-3">Most PDF apps respect these, but not all. Only the password to open truly protects the content.</p>
              </>
            )}
          </div>
        )}
      </Section>

      {formFields && (
        <Section title="Form">
          <p className="text-[12.5px] leading-snug text-ink-2">Fill in the form right on the page.</p>
          <Toggle checked={ed.doc.flattenForm} onChange={(flattenForm) => ed.update((d) => ({ ...d, flattenForm }))}>
            Lock answers when saving (make the form part of the page)
          </Toggle>
        </Section>
      )}
    </div>
  );
}

/** The password panel's settings are ready to save (or a message saying why not). */
export function securityProblem(sec: Security, confirm: string): string | null {
  if (sec.mode !== "set") return null;
  if (!sec.userPassword && !sec.restrict) return "Type a password, or turn on restrictions, before saving.";
  if (sec.userPassword && confirm !== sec.userPassword) return "Type the new password a second time to confirm it.";
  return null;
}

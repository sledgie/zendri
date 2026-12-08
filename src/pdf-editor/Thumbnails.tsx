import { ArrowDown, ArrowUp, Copy, Crop, FilePlus2, FileOutput, MoreHorizontal, Plus, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cropOffset, totalRotation, uid, viewSize } from "./geometry";
import type { PDFPageProxy } from "./pdfjs";
import { patchPage, useEditor } from "./state";
import type { PageRef } from "./types";
import { cn } from "../utils/cn";

const THUMB_W = 132;

interface Props {
  pdfPage: (p: PageRef) => PDFPageProxy | null;
  onJump: (id: string) => void;
  onAddPages: (after: number, anchor: HTMLElement) => void;
  onExtract: (index: number) => void;
}

export function Thumbnails({ pdfPage, onJump, onAddPages, onExtract }: Props) {
  const ed = useEditor();
  const pages = ed.doc.pages;
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [menu, setMenu] = useState<string | null>(null);

  const move = (from: number, to: number) =>
    ed.update((d) => {
      const list = [...d.pages];
      const [p] = list.splice(from, 1);
      list.splice(to > from ? to - 1 : to, 0, p);
      return { ...d, pages: list };
    });

  const rotate = (p: PageRef, by: number) => ed.update((d) => patchPage(d, p.id, { rotation: (((p.rotation + by) % 360) + 360) % 360 }));

  const remove = (p: PageRef) => {
    if (pages.length === 1) return ed.toast("A PDF needs at least one page.", "info");
    ed.update((d) => ({ ...d, pages: d.pages.filter((x) => x.id !== p.id), objects: d.objects.filter((o) => o.pageId !== p.id) }));
  };

  const duplicate = (i: number) =>
    ed.update((d) => {
      const src = d.pages[i];
      const copy: PageRef = { ...src, id: uid() };
      const objs = d.objects.filter((o) => o.pageId === src.id).map((o) => ({ ...o, id: uid(), pageId: copy.id }));
      const list = [...d.pages];
      list.splice(i + 1, 0, copy);
      return { ...d, pages: list, objects: [...d.objects, ...objs] };
    });

  const insertBlank = (i: number) =>
    ed.update((d) => {
      const near = d.pages[i];
      const portrait = totalRotation(near) % 180 === 0 ? near.width <= near.height : near.height <= near.width;
      const blank: PageRef = { id: uid(), from: { kind: "blank" }, width: portrait ? 595.28 : 841.89, height: portrait ? 841.89 : 595.28, baseRotation: 0, rotation: 0, crop: null };
      const list = [...d.pages];
      list.splice(i + 1, 0, blank);
      return { ...d, pages: list };
    });

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <span className="text-[12px] font-semibold tracking-wide text-ink-3 uppercase">Pages · {pages.length}</span>
        <button className="pdfe-chip" onClick={(e) => onAddPages(pages.findIndex((p) => p.id === ed.currentPage), e.currentTarget)} title="Add pages: blank, from a PDF, or pictures">
          <Plus size={14} /> Add
        </button>
      </div>
      <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4" onDragOver={(e) => e.preventDefault()}>
        {pages.map((p, i) => (
          <li
            key={p.id}
            draggable
            onDragStart={(e) => {
              setDragId(p.id);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", p.id);
            }}
            onDragEnd={() => (setDragId(null), setDropAt(null))}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              const b = e.currentTarget.getBoundingClientRect();
              setDropAt(e.clientY < b.top + b.height / 2 ? i : i + 1);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = pages.findIndex((x) => x.id === dragId);
              if (from >= 0 && dropAt !== null && dropAt !== from && dropAt !== from + 1) move(from, dropAt);
              setDragId(null);
              setDropAt(null);
            }}
            className={cn("group relative rounded-xl p-1.5 transition-colors", ed.currentPage === p.id ? "bg-brand-soft" : "hover:bg-subtle", dragId === p.id && "opacity-40")}
          >
            {dropAt === i && <div className="absolute -top-1 right-2 left-2 h-0.5 rounded bg-brand" />}
            {dropAt === i + 1 && i === pages.length - 1 && <div className="absolute right-2 -bottom-1 left-2 h-0.5 rounded bg-brand" />}
            <button className="focus-ring mx-auto block rounded" onClick={() => onJump(p.id)} aria-label={`Go to page ${i + 1}`}>
              <Thumb page={p} pdfPage={pdfPage(p)} />
            </button>
            <div className="mt-1 flex items-center justify-between gap-1">
              <span className="pl-1 text-[12px] text-ink-2 tabular-nums">{i + 1}</span>
              <div className="flex items-center opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                <ThumbBtn label="Rotate left" icon={RotateCcw} onClick={() => rotate(p, -90)} />
                <ThumbBtn label="Rotate right" icon={RotateCw} onClick={() => rotate(p, 90)} />
                <ThumbBtn label="Delete page" icon={Trash2} onClick={() => remove(p)} danger />
                <div className="relative">
                  <ThumbBtn label="More" icon={MoreHorizontal} onClick={() => setMenu(menu === p.id ? null : p.id)} />
                  {menu === p.id && (
                    <PageMenu
                      onClose={() => setMenu(null)}
                      items={[
                        { label: "Insert blank page after", icon: FilePlus2, run: () => insertBlank(i) },
                        { label: "Duplicate page", icon: Copy, run: () => duplicate(i) },
                        { label: "Crop page…", icon: Crop, run: () => (onJump(p.id), ed.setCropping(p.id)) },
                        { label: "Save page as new PDF…", icon: FileOutput, run: () => onExtract(i) },
                        { label: "Move up", icon: ArrowUp, run: () => move(i, i - 1), disabled: i === 0 },
                        { label: "Move down", icon: ArrowDown, run: () => move(i, i + 2), disabled: i === pages.length - 1 },
                      ]}
                    />
                  )}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ThumbBtn({ label, icon: Icon, onClick, danger }: { label: string; icon: typeof Plus; onClick: () => void; danger?: boolean }) {
  return (
    <button title={label} aria-label={label} onClick={onClick} className={cn("focus-ring flex h-6 w-6 items-center justify-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink", danger && "hover:bg-danger-soft hover:text-danger")}>
      <Icon size={13} />
    </button>
  );
}

export interface MenuItem {
  label: string;
  icon: typeof Plus;
  run: () => void;
  disabled?: boolean;
}

export function PageMenu({ items, onClose, align = "right" }: { items: MenuItem[]; onClose: () => void; align?: "left" | "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  return (
    <div ref={ref} role="menu" className={cn("anim-pop absolute top-full z-30 mt-1 w-56 rounded-xl border border-line bg-surface p-1 shadow-pop", align === "right" ? "right-0" : "left-0")}>
      {items.map((it) => (
        <button
          key={it.label}
          role="menuitem"
          disabled={it.disabled}
          onClick={() => (onClose(), it.run())}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink hover:bg-subtle disabled:opacity-40"
        >
          <it.icon size={15} className="text-ink-2" /> {it.label}
        </button>
      ))}
    </div>
  );
}

function Thumb({ page, pdfPage }: { page: PageRef; pdfPage: PDFPageProxy | null }) {
  const vs = viewSize(page);
  const s = THUMB_W / Math.max(vs.w, vs.h * 0.77);
  const ref = useRef<HTMLCanvasElement>(null);
  const rotation = totalRotation(page);
  useEffect(() => {
    const c = ref.current;
    if (!c || !pdfPage) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const full = pdfPage.getViewport({ scale: s * dpr, rotation });
    c.width = Math.floor(full.width);
    c.height = Math.floor(full.height);
    const task = pdfPage.render({ canvas: c, viewport: full });
    task.promise.catch(() => {});
    return () => task.cancel();
  }, [pdfPage, s, rotation]);

  // The canvas holds the whole page; shift it so only the cropped part shows.
  const fullVs = viewSize({ ...page, crop: null });
  const off = cropOffset(page);
  return (
    <div className="relative overflow-hidden rounded-[3px] bg-white shadow-card ring-1 ring-black/10" style={{ width: vs.w * s, height: vs.h * s }}>
      <div className="absolute" style={{ left: -off.x * s, top: -off.y * s, width: fullVs.w * s, height: fullVs.h * s }}>
        {pdfPage && <canvas ref={ref} className="h-full w-full" />}
        {page.from.kind === "image" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <img src={page.from.src} alt="" className="max-h-[88%] max-w-[88%]" style={{ transform: `rotate(${rotation}deg)` }} />
          </div>
        )}
      </div>
    </div>
  );
}

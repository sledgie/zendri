import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../../state/AppContext";
import { MenuList } from "./MenuList";
import { backgroundEntries, itemEntries } from "./menuBuilders";

export function ContextMenu() {
  const app = useApp();
  const { ctxMenu, closeContextMenu } = app;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!ctxMenu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      x: Math.min(ctxMenu.x, window.innerWidth - r.width - 8),
      y: Math.min(ctxMenu.y, window.innerHeight - r.height - 8),
    });
  }, [ctxMenu]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => closeContextMenu();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
    };
  }, [ctxMenu, closeContextMenu]);

  if (!ctxMenu) return null;
  const items = ctxMenu.ids.length ? itemEntries(app, ctxMenu.ids) : backgroundEntries(app);
  const flip = pos.x > window.innerWidth - 480;

  return (
    <div className="fixed inset-0 z-[90]" onMouseDown={closeContextMenu} onContextMenu={(e) => { e.preventDefault(); closeContextMenu(); }}>
      <div
        ref={ref}
        onMouseDown={(e) => e.stopPropagation()}
        className="anim-pop absolute rounded-xl border border-line bg-surface/95 shadow-pop backdrop-blur"
        style={{ left: pos.x || ctxMenu.x, top: pos.y || ctxMenu.y }}
      >
        {ctxMenu.ids.length > 1 && (
          <div className="border-b border-line px-3.5 py-2 text-[12px] font-medium text-ink-2">{ctxMenu.ids.length} items selected</div>
        )}
        <MenuList items={items} onClose={closeContextMenu} flip={flip} />
      </div>
    </div>
  );
}

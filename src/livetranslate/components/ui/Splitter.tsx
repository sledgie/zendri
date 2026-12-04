import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "../../utils/cn";

interface SplitterProps {
  /** "vertical" = a bar between left/right panels (drags horizontally). */
  orientation?: "vertical" | "horizontal";
  /** Receives the pixel delta since the last call. */
  onDrag: (delta: number) => void;
  onDragState?: (dragging: boolean) => void;
  onReset?: () => void;
  label: string;
  className?: string;
}

/**
 * Draggable panel divider with a visible hover/active state, the correct resize cursor,
 * double-click to reset and arrow-key support.
 */
export function Splitter({ orientation = "vertical", onDrag, onDragState, onReset, label, className }: SplitterProps) {
  const draggingRef = useRef(false);
  const lastRef = useRef(0);
  const vertical = orientation === "vertical";

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    lastRef.current = vertical ? e.clientX : e.clientY;
    document.body.style.cursor = vertical ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";
    onDragState?.(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const cur = vertical ? e.clientX : e.clientY;
    const delta = cur - lastRef.current;
    if (delta !== 0) {
      lastRef.current = cur;
      onDrag(delta);
    }
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    onDragState?.(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const back = vertical ? "ArrowLeft" : "ArrowUp";
    const fwd = vertical ? "ArrowRight" : "ArrowDown";
    if (e.key === back) onDrag(-24);
    if (e.key === fwd) onDrag(24);
    if (e.key === "Home" && onReset) onReset();
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={cn(
        "group/split relative z-10 shrink-0 touch-none select-none outline-none",
        vertical ? "w-[7px] cursor-col-resize -mx-[3px]" : "h-[7px] cursor-row-resize -my-[3px]",
        className,
      )}
    >
      <span
        className={cn(
          "absolute bg-stroke transition-colors duration-150 group-hover/split:bg-accent/70 group-focus-visible/split:bg-accent group-active/split:bg-accent",
          vertical ? "inset-y-0 left-1/2 w-px -translate-x-1/2" : "inset-x-0 top-1/2 h-px -translate-y-1/2",
        )}
      />
      <span
        className={cn(
          "absolute rounded-full bg-accent opacity-0 transition-opacity duration-150 group-hover/split:opacity-60 group-active/split:opacity-100",
          vertical ? "inset-y-[calc(50%-18px)] left-1/2 h-9 w-[3px] -translate-x-1/2" : "inset-x-[calc(50%-18px)] top-1/2 h-[3px] w-9 -translate-y-1/2",
        )}
      />
    </div>
  );
}

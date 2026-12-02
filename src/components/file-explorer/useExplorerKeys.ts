import { useEffect } from "react";
import { useApp } from "../../state/AppContext";

/** Windows-style keyboard shortcuts for a list of visible item ids. */
export function useExplorerKeys(orderedIds: string[]) {
  const app = useApp();
  const { selection, dialog, setSelection, openItem, openDialog, copyToClipboard, paste, clipboard, loc } = app;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || dialog) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelection(orderedIds);
      } else if (e.key === "Escape") {
        setSelection([]);
      } else if (e.key === "Delete" && selection.length) {
        openDialog({ type: "delete", ids: selection });
      } else if (e.key === "F2" && selection.length === 1) {
        openDialog({ type: "rename", id: selection[0] });
      } else if (e.key === "Enter" && e.altKey && selection.length === 1) {
        openDialog({ type: "properties", id: selection[0] });
      } else if (e.key === "Enter" && selection.length === 1) {
        openItem(selection[0]);
      } else if (mod && e.key.toLowerCase() === "c" && selection.length) {
        copyToClipboard(selection, "copy");
      } else if (mod && e.key.toLowerCase() === "x" && selection.length) {
        copyToClipboard(selection, "cut");
      } else if (mod && e.key.toLowerCase() === "v" && clipboard && loc.page === "files") {
        paste();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [orderedIds, selection, dialog, clipboard, loc.page, setSelection, openItem, openDialog, copyToClipboard, paste]);
}

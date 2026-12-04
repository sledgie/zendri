import { useEffect, useSyncExternalStore } from "react";

/**
 * The desktop browser is a native view drawn above the web page, so React menus and dialogs
 * cannot appear over it. Anything that opens over the app registers here; while the count is
 * above zero the browser view is swapped for a still image of itself.
 */
let count = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useCoversBrowser(open: boolean) {
  useEffect(() => {
    if (!open) return;
    count += 1;
    emit();
    return () => {
      count -= 1;
      emit();
    };
  }, [open]);
}

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => count > 0,
  );
}

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

/** Reads a JSON value from localStorage, falling back when missing or unreadable. */
export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/**
 * useState that mirrors its value into localStorage.
 * `merge` lets callers fill in newly added fields when an older saved object is loaded.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  merge?: (stored: T) => T,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const stored = readStored<T | null>(key, null);
    if (stored === null) return initial;
    return merge ? merge(stored) : stored;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage may be unavailable (private mode); the session still works in memory */
    }
  }, [key, value]);

  return [value, setValue];
}

import { useCallback, useRef, useState } from "react";

const LIMIT = 200;

/**
 * Document state with undo and redo. Changes made with the same `group` key one after another
 * (one drag, one typing burst) count as a single step.
 */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState(initial);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const lastGroup = useRef<string | null>(null);
  const current = useRef(initial);
  const [, bump] = useState(0);

  const set = useCallback((next: T | ((s: T) => T), group?: string) => {
    const value = typeof next === "function" ? (next as (s: T) => T)(current.current) : next;
    if (value === current.current) return;
    if (!group || group !== lastGroup.current) {
      past.current.push(current.current);
      if (past.current.length > LIMIT) past.current.shift();
    }
    future.current = [];
    lastGroup.current = group ?? null;
    current.current = value;
    setState(value);
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (prev === undefined) return;
    future.current.push(current.current);
    current.current = prev;
    lastGroup.current = null;
    setState(prev);
    bump((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next === undefined) return;
    past.current.push(current.current);
    current.current = next;
    lastGroup.current = null;
    setState(next);
    bump((n) => n + 1);
  }, []);

  /** Ends the current group, so the next change is a new step. */
  const seal = useCallback(() => void (lastGroup.current = null), []);

  /** Replace everything and forget the history (e.g. after loading). */
  const reset = useCallback((value: T) => {
    past.current = [];
    future.current = [];
    lastGroup.current = null;
    current.current = value;
    setState(value);
  }, []);

  return { state, set, undo, redo, seal, reset, canUndo: past.current.length > 0, canRedo: future.current.length > 0, get: () => current.current };
}

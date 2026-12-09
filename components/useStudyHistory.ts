"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

/** In-memory editor history only. Does not change saved study versions or browser recovery. */
export function useStudyHistory<T>(
  value: T | null,
  setValue: Dispatch<SetStateAction<T | null>>,
  enabled: boolean,
  afterRestore: () => void,
) {
  const previous = useRef<string | null>(null);
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });
  const restoring = useRef<string | null>(null);

  useEffect(() => {
    if (value === null) return;
    const serialized = JSON.stringify(value);
    if (previous.current === null) { previous.current = serialized; return; }
    if (serialized === previous.current) return;
    if (restoring.current === serialized) {
      restoring.current = null;
      previous.current = serialized;
      return;
    }
    if (!enabled) {
      // Loading a different study or a saved/recovered draft starts a fresh history.
      previous.current = serialized;
      past.current = [];
      future.current = [];
      setCounts({ undo: 0, redo: 0 });
      return;
    }
    past.current.push(previous.current);
    if (past.current.length > 35) past.current.shift();
    previous.current = serialized;
    future.current = [];
    setCounts({ undo: past.current.length, redo: 0 });
  }, [value, enabled]);

  function restore(direction: "undo" | "redo") {
    if (!enabled || value === null) return;
    const source = direction === "undo" ? past.current : future.current;
    const destination = direction === "undo" ? future.current : past.current;
    if (source.length === 0) return;
    const current = JSON.stringify(value);
    const next = source.pop()!;
    destination.push(current);
    if (destination.length > 35) destination.shift();
    restoring.current = next;
    previous.current = next;
    setValue(JSON.parse(next) as T);
    setCounts({ undo: past.current.length, redo: future.current.length });
    afterRestore();
  }
  return {
    canUndo: enabled && counts.undo > 0,
    canRedo: enabled && counts.redo > 0,
    undo: () => restore("undo"),
    redo: () => restore("redo"),
  };
}

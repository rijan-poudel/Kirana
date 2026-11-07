"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useEntryDraft<T>(key: string, initial: T) {
  const storageKey = `kirana:draft:${key}`;
  const [value, setValue] = useState(initial);
  const latest = useRef(initial);
  const currentKey = useRef(storageKey);
  const [saved, setSaved] = useState<T | null>(null);

  useEffect(() => {
    if (currentKey.current !== storageKey) {
      currentKey.current = storageKey;
      latest.current = initial;
      setValue(initial);
      setSaved(null);
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && initial && typeof initial === "object" &&
            Object.keys(initial).every((key) => Object.hasOwn(parsed, key))) {
          setSaved(parsed as T);
        }
      }
    } catch {}
  }, [storageKey]);

  const update = useCallback((change: T | ((current: T) => T)) => {
    const next = typeof change === "function" ? (change as (current: T) => T)(latest.current) : change;
    latest.current = next;
    setSaved(null);
    setValue(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
  }, [storageKey]);

  function set<K extends keyof T>(key: K, change: T[K] | ((value: T[K]) => T[K])) {
    update((current) => ({
      ...current,
      [key]: typeof change === "function" ? (change as (value: T[K]) => T[K])(current[key]) : change,
    }));
  }

  function resume() {
    if (saved !== null) {
      latest.current = saved;
      setValue(saved);
    }
    setSaved(null);
  }

  function clear(next: T) {
    setSaved(null);
    latest.current = next;
    setValue(next);
    try { localStorage.removeItem(storageKey); } catch {}
  }

  return { value, update, set, saved, resume, clear };
}

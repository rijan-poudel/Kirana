"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { restoreEntryDraft } from "@/lib/entry-draft";

export function useEntryDraft<T>(key: string, initial: T) {
  const storageKey = `kirana:draft:${key}`;
  const [value, setValue] = useState(initial);
  const latest = useRef(initial);
  const currentKey = useRef(storageKey);
  const failedStorage = useRef(new Set<string>());
  const [saved, setSaved] = useState<T | null>(null);
  const warningId = `entry-draft-storage:${storageKey}`;

  function storageFailure(action: "read" | "write" | "clear") {
    failedStorage.current.add(storageKey);
    const description = action === "clear"
      ? "The old draft may appear again when you reopen this form. पुरानो मस्यौदा फेरि देखिन सक्छ।"
      : action === "read"
        ? "The saved draft could not be read. Keep this form open while you work. सुरक्षित मस्यौदा पढ्न सकिएन।"
        : "Your latest edits are on this screen only. Keep it open and try editing again to save the draft. पछिल्ला परिवर्तन यही स्क्रिनमा मात्र छन्। फारम खुला राख्नुहोस्।";
    queueMicrotask(() => {
      if (!failedStorage.current.has(storageKey)) return;
      toast.warning("Draft storage unavailable / मस्यौदा सुरक्षित गर्न सकिएन", {
        id: warningId, description, duration: Infinity, closeButton: true,
      });
    });
  }

  useEffect(() => {
    if (currentKey.current !== storageKey) {
      currentKey.current = storageKey;
      latest.current = initial;
      setValue(initial);
      setSaved(null);
    }
    try {
      const raw = localStorage.getItem(storageKey);
      setSaved(restoreEntryDraft(raw, initial, () => {
        try { localStorage.setItem(`${storageKey}:damaged`, raw!); } catch {}
        queueMicrotask(() => toast.warning("Saved draft needs review / मस्यौदा जाँच्नुहोस्", {
          id: `entry-draft-recovery:${storageKey}`, duration: Infinity, closeButton: true,
          description: "This draft could not be safely restored. Re-enter the details before saving. यो मस्यौदा खोल्न सकिएन। विवरण फेरि लेख्नुहोस्।",
        }));
      }));
    } catch { storageFailure("read"); }
    // Keyed on storageKey alone: `initial` is an object literal from the caller
    // and would be new every render, re-reading storage and resetting the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const update = useCallback((change: T | ((current: T) => T)) => {
    // Ignore late callbacks from a different record's editor.
    if (currentKey.current !== storageKey) return;
    const next = typeof change === "function" ? (change as (current: T) => T)(latest.current) : change;
    latest.current = next;
    setSaved(null);
    setValue(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      failedStorage.current.delete(storageKey);
      toast.dismiss(warningId);
    } catch { storageFailure("write"); }
    // storageFailure and warningId are both derived from storageKey, so the
    // array already covers every value the body can read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  function set<K extends keyof T>(key: K, change: T[K] | ((value: T[K]) => T[K])) {
    update((current) => ({
      ...current,
      [key]: typeof change === "function" ? (change as (value: T[K]) => T[K])(current[key]) : change,
    }));
  }

  function resume() {
    if (currentKey.current !== storageKey) return;
    if (saved !== null) {
      latest.current = saved;
      setValue(saved);
    }
    setSaved(null);
  }

  function clear(next: T) {
    if (currentKey.current === storageKey) {
      setSaved(null);
      latest.current = next;
      setValue(next);
    }
    // A completed save can clear its own old draft after another editor opens,
    // but must never clear or reset that new editor's state.
    try {
      localStorage.removeItem(storageKey);
      failedStorage.current.delete(storageKey);
      toast.dismiss(warningId);
    } catch { storageFailure("clear"); }
  }

  return { value, update, set, saved, resume, clear };
}

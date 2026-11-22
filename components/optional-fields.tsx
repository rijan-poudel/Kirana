"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Keep secondary fields available without crowding a new entry. */
export function OptionalFields({ title, hasValues = false, invalid = false, children }: {
  title: string;
  hasValues?: boolean;
  invalid?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(hasValues || invalid);
  useEffect(() => { if (hasValues || invalid) setOpen(true); }, [hasValues, invalid]);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="rounded-control border border-border">
      <summary className="min-h-11 cursor-pointer rounded-control px-3 py-3 text-sm font-semibold text-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring">{title}</summary>
      <div className="space-y-4 border-t border-border p-3">{children}</div>
    </details>
  );
}

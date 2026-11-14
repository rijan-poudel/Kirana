"use client";

import { Loader2 } from "lucide-react";
import { useLanguage } from "@/components/language";

export default function Loading() {
  const { t } = useLanguage();
  return (
    <div className="min-h-[50vh] space-y-6 py-3" aria-busy="true">
      <p role="status" className="flex items-center gap-2 text-sm font-medium text-ink-muted">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {t("Loading your shop…", "पसल खोलिँदैछ…")}
      </p>
      <div aria-hidden="true" className="space-y-5 animate-pulse">
        <div className="h-7 w-44 rounded-lg bg-surface-muted" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-24 rounded-2xl border border-border bg-surface-muted/60" />)}
        </div>
        <div className="rounded-2xl border border-border p-4 space-y-4">
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-9 rounded-lg bg-surface-muted/60" />)}
        </div>
      </div>
    </div>
  );
}

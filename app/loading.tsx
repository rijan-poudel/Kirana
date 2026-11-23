"use client";

import { Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/language";

export default function Loading() {
  const { t } = useLanguage();
  const isCounter = usePathname() === "/";
  return (
    <div className={isCounter ? "grid gap-3.5 md:h-full md:grid-cols-12" : "space-y-4"}>
      <div className={isCounter ? "surface-card space-y-4 p-4 md:col-span-7" : "surface-card space-y-4 p-4 sm:p-5"}>
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-ink-muted">
          <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          {isCounter ? t("Opening the counter…", "काउन्टर खोलिँदैछ…") : t("Opening workspace…", "कार्यस्थल खोलिँदैछ…")}
        </p>
        <div aria-hidden="true" className="h-11 rounded-control bg-surface-muted" />
      </div>
      {isCounter && <div aria-hidden="true" className="surface-card hidden md:col-span-5 md:block" />}
    </div>
  );
}

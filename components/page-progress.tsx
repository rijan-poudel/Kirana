"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useLanguage } from "@/components/language";

export function PageProgress() {
  const { t } = useLanguage();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [active, setActive] = useState(false);
  const delay = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(delay.current);
    setActive(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = e.target instanceof Element ? e.target.closest("a") : null;
      if (!target) return;
      const href = target.getAttribute("href");
      if (
        href &&
        href.startsWith("/") &&
        !target.hasAttribute("download") &&
        e.button === 0 &&
        target.target !== "_blank" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !e.altKey
      ) {
        const next = new URL(href, window.location.href);
        const current = window.location;
        if (next.origin === current.origin && !next.pathname.startsWith("/api/") && (next.pathname !== current.pathname || next.search !== current.search)) {
          clearTimeout(delay.current);
          delay.current = setTimeout(() => setActive(true), 150);
        }
      }
    }

    document.addEventListener("click", handleClick, { capture: true });
    return () => {
      clearTimeout(delay.current);
      document.removeEventListener("click", handleClick, { capture: true });
    };
  }, []);

  if (!active) return null;

  return (
    <div
      className="pointer-events-none fixed top-0 left-0 right-0 z-[100] h-[3px] overflow-hidden bg-brand/10"
      role="progressbar"
      aria-label={t("Loading page", "पाना खोलिँदैछ")}
    >
      <div className="h-full w-full bg-accent origin-left transition-transform duration-150 ease-out animate-[page-progress_0.5s_cubic-bezier(0.16,1,0.3,1)_forwards]" />
    </div>
  );
}

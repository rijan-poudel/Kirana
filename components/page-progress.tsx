"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Top navigation progress bar. Fires instantly on any internal link click or
 * shortcut, giving the cashier immediate tactile feedback (0ms perceived latency)
 * while the next screen's React tree mounts.
 */
export function PageProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [active, setActive] = useState(false);

  useEffect(() => {
    setActive(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = (e.target as HTMLElement).closest("a");
      if (!target) return;
      const href = target.getAttribute("href");
      if (
        href &&
        href.startsWith("/") &&
        !href.startsWith("#") &&
        target.target !== "_blank" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !e.altKey
      ) {
        const current = window.location.pathname + window.location.search;
        if (href !== current) {
          setActive(true);
        }
      }
    }

    document.addEventListener("click", handleClick, { capture: true });
    return () => document.removeEventListener("click", handleClick, { capture: true });
  }, []);

  if (!active) return null;

  return (
    <div
      className="pointer-events-none fixed top-0 left-0 right-0 z-[100] h-[2.5px] overflow-hidden bg-eager-green/20"
      role="progressbar"
      aria-label="Loading page"
    >
      <div className="h-full w-full bg-eager-green transition-transform duration-300 ease-out animate-[page-progress_1.2s_ease-in-out_infinite]" />
    </div>
  );
}

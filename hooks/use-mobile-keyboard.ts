"use client";

import { useEffect } from "react";

/** Keep app navigation out of the typing area without mistaking browser chrome for a keyboard. */
export function useMobileKeyboard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let baselineHeight = window.innerHeight;
    let baselineWidth = window.innerWidth;
    function update() {
      if (Math.abs(window.innerWidth - baselineWidth) > 16) {
        baselineWidth = window.innerWidth;
        baselineHeight = window.innerHeight;
      }
      const active = document.activeElement;
      const typing = active instanceof HTMLElement && (active.matches('input:not([readonly]):not([type="checkbox"]):not([type="radio"]), textarea:not([readonly])') || active.isContentEditable);
      const open = window.innerWidth < 1024 && typing && baselineHeight - viewport!.height > 160;
      document.documentElement.dataset.mobileKeyboardOpen = String(open);
      if (!open && viewport!.height > baselineHeight) baselineHeight = viewport!.height;
    }
    update();
    viewport.addEventListener("resize", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      viewport.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      delete document.documentElement.dataset.mobileKeyboardOpen;
    };
  }, []);
}

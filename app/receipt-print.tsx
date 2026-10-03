"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

/**
 * Prints a receipt through the body portal instead of the old position:fixed
 * block — fixed elements can't paginate, so a long wholesale basket used to
 * cut off at page 1 with its totals never reaching paper. While mounted, the
 * body carries `print-receipt` and the print CSS (globals.css) hides every
 * other body child and flows #receipt-print normally across pages.
 */
export default function ReceiptPrintPortal({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.body.classList.add("print-receipt");
    return () => document.body.classList.remove("print-receipt");
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div id="receipt-print" className="hidden print:block">
      {children}
    </div>,
    document.body,
  );
}

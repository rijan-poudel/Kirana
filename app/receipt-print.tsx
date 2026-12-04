"use client";

import { useLayoutEffect } from "react";
import { createPortal } from "react-dom";

/**
 * Prints a receipt through the body portal instead of the old position:fixed
 * block — fixed elements can't paginate, so a long wholesale basket used to
 * cut off at page 1 with its totals never reaching paper. While mounted, the
 * body carries `print-receipt` and the print CSS (globals.css) hides every
 * other body child and flows #receipt-print normally across pages.
 */
export default function ReceiptPrintPortal({
  children,
  widthMm = 76,
}: {
  children: React.ReactNode;
  /** Paper width of the shop's receipt printer (58/76/80). */
  widthMm?: number;
}) {
  useLayoutEffect(() => {
    document.body.classList.add("print-receipt");
    return () => document.body.classList.remove("print-receipt");
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div id="receipt-print" className="hidden print:block" style={{ "--receipt-width": `${widthMm}mm` } as React.CSSProperties}>
      {children}
    </div>,
    document.body,
  );
}

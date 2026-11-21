"use client";

import { useEffect, useState } from "react";
import { Keyboard } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/components/language";

/**
 * Press ? anywhere for the shortcut cheat-sheet. The app has real keyboard
 * helpers never discover any of it on their own, so it's written down and
 * one keypress away.
 */

const ROWS: { keys: string; en: string; ne: string }[] = [
  { keys: "1–7", en: "Jump to screens (Sales, Khata, Stock, Purchases, etc.)", ne: "स्क्रिनहरूमा जानुहोस् (बिक्री, खाता, स्टक, खरिद...)" },
  { keys: "⌘K / Ctrl+K", en: "Command palette: search every screen", ne: "कमान्ड प्यालेट: सबै स्क्रिन र सेटिङ" },
  { keys: "/", en: "Focus counter search bar", ne: "काउन्टरको खोजपटीमा जानुहोस्" },
  { keys: "Enter", en: "Search: add match to cart / Complete sale", ne: "खोज: सामान थप्नुहोस् / बिक्री सम्पन्न" },
  { keys: "F2", en: "Open payment checkout", ne: "चालु बिलको भुक्तानी" },
  { keys: "C / Q / U / S", en: "In Payment: Cash / QR / Udharo / Split", ne: "भुक्तानीमा: नगद / क्यूआर / उधारो / स्प्लिट" },
  { keys: "Ctrl+Shift+B", en: "Open, minimize or restore the barcode camera", ne: "बारकोड क्यामेरा खोल्नुहोस्, सानो बनाउनुहोस् वा फर्काउनुहोस्" },
  { keys: "Alt+R", en: "Recent bills recall & reprint", ne: "हालैका बिलहरू र रसिद" },
  { keys: "N", en: "New sale (after checkout)", ne: "नयाँ बिल (भुक्तानी पछि)" },
  { keys: "F6", en: "Choose a customer for this bill", ne: "बिलको ग्राहक छान्नुहोस्" },
  { keys: "F7", en: "Open the discount controls", ne: "छुट खोल्नुहोस्" },
  { keys: "+ / −", en: "Change the selected bill line quantity", ne: "छानिएको बिल लाइनको मात्रा बदल्नुहोस्" },
  { keys: "F8", en: "Hold / park the current bill", ne: "चालु बिल थाँती राख्नुहोस्" },
  { keys: "Esc", en: "Close modal / cancel checkout", ne: "मोडल वा भुक्तानी बन्द" },
  { keys: "F1 / ?", en: "Open this keyboard cheat-sheet", ne: "यो सर्टकट सूची खोल्नुहोस्" },
];

export default function ShortcutHelp() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing = !!target?.closest("input, textarea, select, [contenteditable='true']");
      if ((event.key === "?" || event.key === "F1") && !event.metaKey && !event.ctrlKey && !event.altKey && !typing) {
        event.preventDefault();
        setOpen((v) => !v);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!open) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard size={17} aria-hidden="true" /> {t("Keyboard shortcuts", "किबोर्ड सर्टकट")}
          </DialogTitle>
          <DialogDescription>{t("Use these keys to move around the shop and finish bills faster.", "पसलका स्क्रिन र बिल छिटो चलाउन यी कुञ्जी प्रयोग गर्नुहोस्।")}</DialogDescription>
        </DialogHeader>
        <ul className="mt-3 divide-y divide-border/60">
          {ROWS.map((row) => (
            <li key={row.keys} className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3">
              <span className="order-2 min-w-0 text-sm text-foreground sm:order-1">{t(row.en, row.ne)}</span>
              <kbd className="order-1 w-fit shrink-0 rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-bold text-muted-foreground sm:order-2">
                {row.keys}
              </kbd>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{t("Press ? again or Escape to close.", "फेरि ? वा Escape थिच्नुहोस् — बन्द हुन्छ।")}</p>
      </DialogContent>
    </Dialog>
  );
}

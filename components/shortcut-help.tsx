"use client";

import { useEffect, useState } from "react";
import { Keyboard } from "lucide-react";
import { useLanguage } from "@/components/language";

/**
 * Press ? anywhere for the shortcut cheat-sheet. The app has real keyboard
 * speed (1–9 screens, F2/F4/F8 at the counter, ⌘K palette, / to search) —
 * helpers never discover any of it on their own, so it's written down and
 * one keypress away.
 */

const ROWS: { keys: string; en: string; ne: string }[] = [
  { keys: "1–9", en: "Jump to screens (Counter, Khata, Stock, etc.)", ne: "स्क्रिनहरूमा जानुहोस् (काउन्टर, खाता, स्टक...)" },
  { keys: "⌘K / Ctrl+K", en: "Command palette: search every screen", ne: "कमान्ड प्यालेट: सबै स्क्रिन र सेटिङ" },
  { keys: "/", en: "Focus counter search bar", ne: "काउन्टरको खोजपटीमा जानुहोस्" },
  { keys: "Enter", en: "Search: add match to cart / Complete sale", ne: "खोज: सामान थप्नुहोस् / बिक्री सम्पन्न" },
  { keys: "F2", en: "Open payment checkout", ne: "चालु बिलको भुक्तानी" },
  { keys: "C / Q / U / S", en: "In Payment: Cash / QR / Udharo / Split", ne: "भुक्तानीमा: नगद / क्यूआर / उधारो / स्प्लिट" },
  { keys: "Alt+R", en: "Recent bills recall & reprint", ne: "हालैका बिलहरू र रसिद" },
  { keys: "N", en: "New sale (after checkout)", ne: "नयाँ बिल (भुक्तानी पछि)" },
  { keys: "F4", en: "Switch Retail ⇄ Wholesale", ne: "खुद्रा ⇄ थोक बदल्नुहोस्" },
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
      const target = event.target as HTMLElement | null;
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
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("Keyboard shortcuts", "किबोर्ड सर्टकट")}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-[2px]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-border bg-popover p-5 text-popover-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="flex items-center gap-2 text-base font-extrabold">
          <Keyboard size={17} className="text-brand" /> {t("Keyboard shortcuts", "किबोर्ड सर्टकट")}
        </h2>
        <ul className="mt-3 divide-y divide-border/60">
          {ROWS.map((row) => (
            <li key={row.keys} className="flex items-center justify-between gap-3 py-2">
              <span className="text-sm text-foreground">{t(row.en, row.ne)}</span>
              <kbd className="shrink-0 rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-bold text-muted-foreground">
                {row.keys}
              </kbd>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{t("Press ? again or Escape to close.", "फेरि ? वा Escape थिच्नुहोस् — बन्द हुन्छ।")}</p>
      </div>
    </div>
  );
}

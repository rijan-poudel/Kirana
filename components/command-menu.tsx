"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  BarChart3,
  BookUser,
  ClipboardList,
  CalendarClock,
  Languages,
  History,
  Settings,
  Package,
  PackagePlus,
  QrCode,
  ReceiptText,
  Search,
  ShoppingCart,
  Truck,
  Warehouse,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { canWarmShopRoute } from "@/hooks/use-counter-route-warmup";

const GROUPS = [
  {
    en: "Daily sales",
    ne: "दैनिक काउन्टर",
    items: [
      { id: "counter", href: "/", en: "Sales", ne: "काउन्टर", hint: "Billing counter · scan, search & checkout [1]", neHint: "बिलिङ काउन्टर · स्क्यान, खोज र भुक्तानी [1]", icon: ShoppingCart },
      { id: "khata", href: "/khata", en: "Udharo Khata", ne: "उधारो खाता", hint: "Credit balances & customer history [2]", neHint: "उधारो बाँकी र ग्राहक खाता [2]", icon: BookUser },
    ],
  },
  {
    en: "Shop Operations",
    ne: "पसल व्यवस्थापन",
    items: [
      { id: "stock-overview", href: "/inventory/overview", en: "Stock overview", ne: "स्टक अवस्था", hint: "Shortages and stock activity", neHint: "कम स्टक र कारोबार", icon: Package },
      { id: "stock-movement", href: "/inventory/move", en: "Stock movement", ne: "स्टक दाखिला तथा निकासा", hint: "Receive or issue goods without a bill", neHint: "बिल बिना स्टक दाखिला वा निकासा", icon: PackagePlus },
      { id: "stock", href: "/inventory", en: "Stock & Inventory", ne: "स्टक तथा सामान", hint: "Products, purchases & levels [3]", neHint: "सामान, खरिद र मात्रा [3]", icon: Package },
      { id: "suppliers", href: "/suppliers", en: "Suppliers & Purchases", ne: "सप्लायर तथा खरिद", hint: "Vendors & payables [4]", neHint: "बिक्रेता र तिर्नु पर्ने [4]", icon: Warehouse },
      { id: "delivery", href: "/delivery", en: "Deliveries", ne: "डेलिभरी", hint: "Dispatch & track [5]", neHint: "थोक ढुवानी [5]", icon: Truck },
      { id: "closing", href: "/closing", en: "Close the day", ne: "दिनको हिसाब बन्द गर्नुहोस्", hint: "Count the drawer and review the closing summary", neHint: "दराजको नगद गन्नुहोस् र बन्दी सारांश हेर्नुहोस्", icon: CalendarClock },
      { id: "reports", href: "/reports", en: "Reports & Accounts", ne: "रिपोर्ट तथा हिसाब", hint: "Day & range reports, CSV [6]", neHint: "दैनिक/अवधि रिपोर्ट, CSV [6]", icon: BarChart3 },
    ],
  },
  {
    en: "Tools & Forms",
    ne: "उपकरण तथा फारम",
    items: [
      { id: "bills", href: "/bills", en: "Purchase Bills & VAT", ne: "खरिद बिल तथा भ्याट", hint: "Vendor bills, QR records & input VAT [7]", neHint: "खरिद बिल, QR र भ्याट [7]", icon: ReceiptText },
      { id: "reorder", href: "/reorder", en: "Reorder Sheet", ne: "पुनः अर्डर फारम", hint: "Low stock with suggested order quantities [8]", neHint: "कम स्टक र सुझाव गरिएको परिमाण [8]", icon: PackagePlus },
      { id: "count", href: "/count", en: "Stock Count", ne: "स्टक गणना", hint: "Walk the shelves and count what is there [9]", neHint: "सेल्फ गनी बिल खडेरी मिलाउनु [9]", icon: ClipboardList },
      { id: "stock-history", href: "/inventory/history", en: "Stock history", ne: "स्टक इतिहास", hint: "Find stock received, sold or adjusted", neHint: "स्टक थपिएको, बिक्री वा मिलान भएको खोज्नुहोस्", icon: History },
      { id: "settings", href: "/settings", en: "Shop settings", ne: "पसलको सेटिङ", hint: "Backups, receipts, owner access & phone setup", neHint: "ब्याकअप, बिल, मालिकको पहुँच र फोन सेटअप", icon: Settings },
      { id: "scan", href: "/scan", en: "Phone Barcode Scanner", ne: "मोबाइल बारकोड स्क्यानर", hint: "Wireless phone camera scanner with live PC beam", neHint: "मोबाइललाई वायरलेस बारकोड स्क्यानर बनाउनुहोस्", icon: QrCode },
    ],
  },
] as const;

export function CommandMenu() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { lang, setLang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) setQuery(""); }, [open]);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label={t("Jump to a screen", "स्क्रिनमा जानुहोस्")}
      contentClassName="fixed inset-x-0 top-[10vh] z-[60] mx-auto flex w-[calc(100%-2rem)] max-w-xl flex-col overflow-hidden rounded-panel border border-border bg-popover text-popover-foreground shadow-dialog"
      overlayClassName="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm"
    >
      <div className="flex items-center gap-2 border-b border-border px-4">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <Command.Input
          ref={inputRef}
          value={query}
          onValueChange={setQuery}
          aria-label={t("Search screens", "स्क्रिन खोज्नुहोस्")}
          placeholder={t("Find a screen…", "स्क्रिन खोज्नुहोस्…")}
          className="h-14 min-w-0 w-full bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
        />
        <Button type="button" variant="ghost" size="icon" aria-label={t("Close screen search", "स्क्रिन खोजी बन्द गर्नुहोस्")} onClick={() => setOpen(false)}><X aria-hidden="true" /></Button>
      </div>

      <Command.List className="max-h-[50vh] overflow-y-auto p-2">
        <Command.Empty className="px-4 py-8 text-center text-sm text-muted-foreground">
          <p className="[overflow-wrap:anywhere]">{t("No matching screens", "मिल्ने स्क्रिन छैन")}</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onKeyDown={(event) => event.stopPropagation()} onClick={() => { setQuery(""); inputRef.current?.focus({ preventScroll: true }); }}>{t("Clear search", "खोजी खाली गर्नुहोस्")}</Button>
        </Command.Empty>

        {GROUPS.map((group) => (
          <Command.Group key={group.en} heading={t(group.en, group.ne)}>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <Command.Item
                  key={item.id}
                  value={`${t(item.en, item.ne)} ${item.hint} ${item.neHint}`}
                  onMouseEnter={() => { if (canWarmShopRoute(item.href) && navigator.onLine) router.prefetch(item.href); }}
                  onSelect={() => {
                    setOpen(false);
                    router.push(item.href);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left data-[selected=true]:bg-brand-soft data-[selected=true]:text-ink",
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink ring-1 ring-brand/15">
                    <Icon size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{t(item.en, item.ne)}</span>
                    <span className="block text-xs text-muted-foreground">{t(item.hint, item.neHint)}</span>
                  </span>
                </Command.Item>
              );
            })}
          </Command.Group>
        ))}

        <Command.Group heading={t("Quick Preferences", "द्रुत सेटिङ")}>
          <Command.Item
            value={`Switch Language ${lang === "ne" ? "English" : "नेपाली"} भाषा फेर्नुहोस्`}
            onSelect={() => {
              setLang(lang === "ne" ? "en" : "ne");
              setOpen(false);
            }}
            className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left data-[selected=true]:bg-brand-soft data-[selected=true]:text-ink"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink ring-1 ring-brand/15">
              <Languages size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">
                {lang === "ne" ? "Switch to English" : "नेपाली भाषामा बदल्नुहोस्"}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("Currently in English", "अहिले नेपालीमा छ")}
              </span>
            </span>
          </Command.Item>

        </Command.Group>

      </Command.List>
      <div className="border-t border-border px-4 py-2 text-xs text-ink-muted">
        {t("↑ ↓ to choose · Enter to open", "↑ ↓ छान्नुहोस् · Enter खोल्नुहोस्")}
      </div>
    </Command.Dialog>
  );
}

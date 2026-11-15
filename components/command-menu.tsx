"use client";

import { useEffect, useState } from "react";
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
  Moon,
  Package,
  PackagePlus,
  QrCode,
  ReceiptText,
  Search,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  Warehouse,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useShopProfile } from "@/components/shop-profile";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

const GROUPS = [
  {
    en: "Daily Counter",
    ne: "दैनिक काउन्टर",
    items: [
      { id: "counter", href: "/", en: "Counter", ne: "काउन्टर", hint: "Scan, search & checkout [1]", neHint: "स्क्यान, खोज र भुक्तानी [1]", icon: ShoppingCart },
      { id: "khata", href: "/khata", en: "Udharo Khata", ne: "उधारो खाता", hint: "Credit balances & customer history [2]", neHint: "उधारो बाँकी र ग्राहक खाता [2]", icon: BookUser },
    ],
  },
  {
    en: "Shop Operations",
    ne: "पसल व्यवस्थापन",
    items: [
      { id: "stock", href: "/inventory", en: "Stock & Inventory", ne: "स्टक तथा सामान", hint: "Products, purchases & levels [3]", neHint: "सामान, खरिद र मात्रा [3]", icon: Package },
      { id: "suppliers", href: "/suppliers", en: "Suppliers & Purchases", ne: "सप्लायर तथा खरिद", hint: "Vendors & payables [4]", neHint: "बिक्रेता र तिर्नु पर्ने [4]", icon: Warehouse },
      { id: "delivery", href: "/delivery", en: "Deliveries", ne: "डेलिभरी", hint: "Wholesale dispatches [5]", neHint: "थोक ढुवानी [5]", icon: Truck },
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
  const shop = useShopProfile();
  const router = useRouter();
  const { lang, setLang, t } = useLanguage();
  const { setTheme, resolvedTheme } = useTheme();
  const [open, setOpen] = useState(false);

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
      contentClassName="fixed inset-x-0 top-[10vh] z-[60] mx-auto flex w-[calc(100%-2rem)] max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl shadow-black/10"
      overlayClassName="fixed inset-0 z-[60] bg-ink/30 dark:bg-black/60 backdrop-blur-xs"
    >
      <div className="flex items-center gap-2 border-b border-border px-4">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <Command.Input
          placeholder={`${t("Go to a screen…", "स्क्रिन खोज्नुहोस्…")} (${shop.name})`}
          className="h-14 w-full bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
        />
        <kbd className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-bold text-muted-foreground">
          ESC
        </kbd>
      </div>

      <Command.List className="max-h-[50vh] overflow-y-auto p-2">
        <Command.Empty className="px-4 py-8 text-center text-sm text-muted-foreground">
          {t("No screens match — try “stock” or “khata”.", "कुनै स्क्रिन मिलेन — “स्टक” वा “खाता” खोज्नुहोस्.")}
        </Command.Empty>

        {GROUPS.map((group) => (
          <Command.Group key={group.en} heading={t(group.en, group.ne)}>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <Command.Item
                  key={item.id}
                  value={`${t(item.en, item.ne)} ${item.hint} ${item.neHint}`}
                  onMouseEnter={() => router.prefetch(item.href)}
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

          <Command.Item
            value={`Toggle Dark Light Mode थिम बदल्नुहोस् ${resolvedTheme === "dark" ? "light daylight" : "dark night"}`}
            onSelect={() => {
              setTheme(resolvedTheme === "dark" ? "light" : "dark");
              setOpen(false);
            }}
            className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left data-[selected=true]:bg-brand-soft data-[selected=true]:text-ink"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink ring-1 ring-brand/15">
              {resolvedTheme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">
                {resolvedTheme === "dark"
                  ? t("Switch to Light Mode", "लाइट मोडमा बदल्नुहोस्")
                  : t("Switch to Dark Mode", "डार्क मोडमा बदल्नुहोस्")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {resolvedTheme === "dark" ? t("Crisp day paper theme", "उज्यालो थिम") : t("Soft night screen theme", "रात्रिकालीन थिम")}
              </span>
            </span>
          </Command.Item>
        </Command.Group>

        <div className="flex items-center justify-between border-t border-border px-3.5 py-2.5">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Store size={12} /> {shop.name} · {shop.address}
          </span>
          <span className="text-xs font-medium text-muted-foreground">
            {t("Press 1–9 anywhere, or ↑↓ Enter", "जहाँबाट पनि 1–9 थिच्नुहोस्, वा ↑↓ Enter")}
          </span>
        </div>
      </Command.List>
    </Command.Dialog>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookUser,
  ClipboardList,
  Package,
  PackagePlus,
  ReceiptText,
  ShoppingCart,
  Sprout,
  Truck,
  Warehouse,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { APP_LOCATION, APP_NAME, APP_VERSION } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { LanguageToggle, useLanguage } from "@/components/language";

type NavItem = { href: string; label: string; subLabel?: string; icon: LucideIcon; shortcut: string; exact: boolean };

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Billing",
    items: [
      { href: "/", label: "Counter", subLabel: "बिक्री", icon: ShoppingCart, shortcut: "1", exact: true },
    ],
  },
  {
    label: "Manage",
    items: [
      { href: "/inventory", label: "Stock", subLabel: "स्टक", icon: Package, shortcut: "2", exact: false },
      { href: "/khata", label: "Udharo Khata", subLabel: "खाता", icon: BookUser, shortcut: "3", exact: false },
      { href: "/suppliers", label: "Suppliers", subLabel: "सप्लायर", icon: Warehouse, shortcut: "4", exact: false },
      { href: "/delivery", label: "Deliveries", subLabel: "डेलिभरी", icon: Truck, shortcut: "5", exact: false },
      { href: "/bills", label: "Bills & VAT", subLabel: "बिलहरू", icon: ReceiptText, shortcut: "6", exact: false },
      { href: "/reports", label: "Reports", subLabel: "रिपोर्ट", icon: BarChart3, shortcut: "7", exact: false },
      { href: "/reorder", label: "Reorder", subLabel: "पुनः अर्डर", icon: PackagePlus, shortcut: "8", exact: false },
      { href: "/count", label: "Stock Count", subLabel: "गणना", icon: ClipboardList, shortcut: "9", exact: false },
    ],
  },
];

function isActive(item: NavItem, pathname: string) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, t } = useLanguage();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  // Clear optimistic active state once navigation completes
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  // Pre-warm all 9 app routes in browser idle time so transitions are instant
  useEffect(() => {
    const routes = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.href);
    const timer = setTimeout(() => {
      for (const r of routes) {
        router.prefetch(r);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [router]);

  // Numbered screen shortcuts (1–9). A hardware scanner types its whole
  // barcode as a keystroke burst from wherever focus is, and its first digit
  // used to fire the matching screen's navigation mid-scan. A navigation is
  // therefore deferred a beat and cancelled by any further keypress (or the
  // counter pulling focus into its search box) — a human's single tap still
  // navigates, a scanner's stream never does.
  const digitNavTimer = useRef<number | null>(null);

  useEffect(() => {
    function cancelPendingDigitNav() {
      if (digitNavTimer.current !== null) {
        window.clearTimeout(digitNavTimer.current);
        digitNavTimer.current = null;
      }
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        cancelPendingDigitNav();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='combobox']")) {
        // Focus moved into a field (the counter's scan detector does this on
        // the second burst character) — whatever digit started the countdown
        // was a scanner, not a shortcut.
        cancelPendingDigitNav();
        return;
      }
      const item = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.shortcut === event.key);
      if (!item) {
        // Any other key mid-burst (letters, the scanner's trailing Enter)
        // also cancels the pending navigation.
        cancelPendingDigitNav();
        return;
      }
      event.preventDefault();
      cancelPendingDigitNav();
      if (isActive(item, pathname)) return;
      digitNavTimer.current = window.setTimeout(() => {
        digitNavTimer.current = null;
        setPendingHref(item.href);
        router.push(item.href);
      }, 80);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      cancelPendingDigitNav();
      window.removeEventListener("keydown", onKey);
    };
  }, [router, pathname]);

  const targetPath = pendingHref ?? pathname;

  return (
    <>
      {/* ── Mobile: clean solid top bar with scrolling nav ────────────── */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 text-sidebar-foreground backdrop-blur-md md:hidden">
        <div className="flex items-center gap-2.5 px-4 pt-3.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-md shadow-eager-green/30">
            <Sprout size={18} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-tight font-extrabold">{APP_NAME}</p>
            <p className="truncate text-xs leading-tight text-sidebar-foreground/60">{APP_LOCATION}</p>
          </div>
          <LanguageToggle compact />
        </div>
        <nav className="flex gap-1.5 overflow-x-auto px-3 py-2 scrollbar-none">
          {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
            const active = isActive(item, targetPath);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  if (!isActive(item, pathname)) setPendingHref(item.href);
                }}
                onMouseEnter={() => router.prefetch(item.href)}
                onTouchStart={() => router.prefetch(item.href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring coarse:min-h-11",
                  active
                    ? "bg-eager-green text-white shadow-sm shadow-eager-green/25"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900",
                )}
              >
                <Icon size={14} className={active ? "text-white" : "text-slate-500"} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      {/* ── Desktop: solid, clean rail with crisp divider ── */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-white border-r border-slate-200/90 text-sidebar-foreground shadow-2xs md:flex">
        <div className="flex items-center gap-3 px-4 pt-6 pb-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-lg shadow-eager-green/30">
            <Sprout size={22} strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-lg leading-tight font-extrabold tracking-tight">{APP_NAME}</p>
            <p className="truncate text-xs leading-tight text-sidebar-foreground/60">{APP_LOCATION}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 text-xs font-extrabold tracking-widest text-sidebar-foreground/65 uppercase">
                {group.label === "Billing" ? t("Billing", "बिलिङ") : t("Manage", "व्यवस्थापन")}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const active = isActive(item, targetPath);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => {
                        if (!isActive(item, pathname)) setPendingHref(item.href);
                      }}
                      onMouseEnter={() => router.prefetch(item.href)}
                      onTouchStart={() => router.prefetch(item.href)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition-all outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
                        active
                          ? "bg-eager-green font-extrabold text-white shadow-md shadow-eager-green/25"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-950",
                      )}
                    >
                      <Icon
                        size={19}
                        className={cn(
                          "shrink-0 transition-transform group-hover:scale-105",
                          active ? "text-white" : "text-slate-500 group-hover:text-slate-800",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate leading-tight">{lang === "ne" && item.subLabel ? item.subLabel : item.label}</span>
                        {lang === "ne" && item.subLabel && (
                          <span
                            className={cn(
                              "block text-xs leading-none opacity-60 font-normal",
                              active ? "text-white" : "text-slate-500",
                            )}
                          >
                            {item.subLabel}
                          </span>
                        )}
                      </div>
                      <kbd
                        className={cn(
                          "ml-auto flex h-5 min-w-5 items-center justify-center rounded px-1 text-xs font-mono font-bold",
                          active
                            ? "bg-white/20 text-white"
                            : "border border-slate-200 bg-slate-100 text-slate-500",
                        )}
                        title={`Press ${item.shortcut} on keyboard`}
                      >
                        {item.shortcut}
                      </kbd>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="flex items-center justify-between border-t border-sidebar-border px-4 py-3">
          <p className="text-xs font-semibold text-sidebar-foreground/65">{t("Language", "भाषा")}</p>
          <div className="flex items-center gap-2">
            <span
              className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-500"
              title={`Milan Grocery v${APP_VERSION}`}
            >
              v{APP_VERSION}
            </span>
            <LanguageToggle />
          </div>
        </div>
      </aside>
    </>
  );
}
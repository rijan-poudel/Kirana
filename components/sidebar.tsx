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
    label: "Daily Counter",
    items: [
      { href: "/", label: "Counter", subLabel: "बिक्री", icon: ShoppingCart, shortcut: "1", exact: true },
      { href: "/khata", label: "Udharo Khata", subLabel: "उधारो खाता", icon: BookUser, shortcut: "2", exact: false },
    ],
  },
  {
    label: "Shop Operations",
    items: [
      { href: "/inventory", label: "Stock & Inventory", subLabel: "स्टक तथा सामान", icon: Package, shortcut: "3", exact: false },
      { href: "/suppliers", label: "Suppliers & Purchases", subLabel: "सप्लायर तथा खरिद", icon: Warehouse, shortcut: "4", exact: false },
      { href: "/delivery", label: "Deliveries", subLabel: "डेलिभरी", icon: Truck, shortcut: "5", exact: false },
      { href: "/reports", label: "Reports & Accounts", subLabel: "रिपोर्ट तथा हिसाब", icon: BarChart3, shortcut: "6", exact: false },
    ],
  },
];

const SECONDARY_SHORTCUTS: Record<string, string> = {
  "7": "/bills",
  "8": "/reorder",
  "9": "/count",
};

function isActive(item: NavItem, pathname: string) {
  if (item.href === "/inventory") {
    return pathname === "/inventory" || pathname === "/count" || pathname === "/reorder";
  }
  if (item.href === "/suppliers") {
    return pathname === "/suppliers" || pathname === "/bills";
  }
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
      const secondaryHref = SECONDARY_SHORTCUTS[event.key];
      const targetHref = item?.href ?? secondaryHref;
      if (!targetHref) {
        // Any other key mid-burst (letters, the scanner's trailing Enter)
        // also cancels the pending navigation.
        cancelPendingDigitNav();
        return;
      }
      event.preventDefault();
      cancelPendingDigitNav();
      if (item ? isActive(item, pathname) : pathname === targetHref) return;
      digitNavTimer.current = window.setTimeout(() => {
        digitNavTimer.current = null;
        setPendingHref(targetHref);
        router.push(targetHref);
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
                <span>{lang === "ne" && item.subLabel ? item.subLabel : item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      {/* ── Desktop: solid, clean rail with crisp divider ── */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-white border-r border-slate-200/90 text-sidebar-foreground shadow-2xs md:flex">
        <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-fresh-leaf to-eager-green text-white shadow-md shadow-eager-green/20 shrink-0">
              <Sprout size={20} strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading text-base leading-tight font-extrabold tracking-tight text-slate-900">{APP_NAME}</p>
              <p className="truncate text-xs leading-tight text-slate-400 font-medium" title={`Milan Grocery v${APP_VERSION}`}>
                {APP_LOCATION}
              </p>
            </div>
          </div>
          <LanguageToggle compact />
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 text-xs font-extrabold tracking-widest text-sidebar-foreground/65 uppercase">
                {group.label === "Daily Counter" ? t("Daily Counter", "दैनिक काउन्टर") : t("Shop Operations", "पसल व्यवस्थापन")}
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
                      title={item.subLabel ? (lang === "ne" ? item.label : item.subLabel) : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold transition-all outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
                        active
                          ? "bg-eager-green font-extrabold text-white shadow-md shadow-eager-green/25"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-950",
                      )}
                    >
                      <Icon
                        size={18}
                        className={cn(
                          "shrink-0 transition-transform group-hover:scale-105",
                          active ? "text-white" : "text-slate-500 group-hover:text-slate-800",
                        )}
                      />
                      <span className="truncate flex-1 leading-tight">
                        {lang === "ne" && item.subLabel ? item.subLabel : item.label}
                      </span>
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
      </aside>
    </>
  );
}
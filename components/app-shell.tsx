"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookUser,
  Check,
  ChevronDown,
  CircleHelp,
  Clock,
  Compass,
  Download,
  Laptop,
  LayoutDashboard,
  Moon,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  Warehouse,
  Wifi,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { APP_LOCATION, APP_NAME, APP_VERSION } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { ShiftDialog } from "@/components/shifts/shift-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface NavItem {
  href: string;
  label: string;
  subLabel: string;
  icon: LucideIcon;
  shortcut: string;
  exact?: boolean;
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Counter", subLabel: "बिक्री", icon: ShoppingCart, shortcut: "1", exact: true },
  { href: "/dashboard", label: "Dashboard", subLabel: "ड्यासबोर्ड", icon: LayoutDashboard, shortcut: "0" },
  { href: "/khata", label: "Khata", subLabel: "उधारो", icon: BookUser, shortcut: "2" },
  { href: "/inventory", label: "Stock", subLabel: "स्टक", icon: Package, shortcut: "3" },
  { href: "/suppliers", label: "Suppliers", subLabel: "खरिद", icon: Warehouse, shortcut: "4" },
  { href: "/delivery", label: "Deliveries", subLabel: "डेलिभरी", icon: Truck, shortcut: "5" },
  { href: "/reports", label: "Reports", subLabel: "हिसाब", icon: BarChart3, shortcut: "6" },
];

export function isNavActive(item: NavItem, pathname: string) {
  if (item.href === "/inventory") {
    return pathname === "/inventory" || pathname === "/count" || pathname === "/reorder";
  }
  if (item.href === "/suppliers") {
    return pathname === "/suppliers" || pathname === "/bills";
  }
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, t } = useLanguage();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Pre-warm routes in idle time for instant transitions
  useEffect(() => {
    const routes = MAIN_NAV_ITEMS.map((i) => i.href).concat(["/count", "/reorder", "/bills"]);
    const timer = setTimeout(() => {
      for (const r of routes) {
        router.prefetch(r);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [router]);

  // Numbered screen keyboard shortcuts (1–6).
  // Scanner barcode protection: single tap navigates, rapid stream is ignored.
  const digitNavTimer = useRef<number | null>(null);

  useEffect(() => {
    function cancelPendingDigitNav() {
      if (digitNavTimer.current !== null) {
        window.clearTimeout(digitNavTimer.current);
        digitNavTimer.current = null;
      }
    }

    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        cancelPendingDigitNav();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          cancelPendingDigitNav();
          return;
        }
      }

      const match = MAIN_NAV_ITEMS.find((item) => item.shortcut === event.key);
      if (match) {
        cancelPendingDigitNav();
        digitNavTimer.current = window.setTimeout(() => {
          digitNavTimer.current = null;
          router.push(match.href);
        }, 120);
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      cancelPendingDigitNav();
    };
  }, [router]);

  // Command palette opener shortcut helper
  function openCommandMenu() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
  }

  function openShortcutHelp() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }));
  }

  const [alerts, setAlerts] = useState<{
    lowStockCount: number;
    expiringCount: number;
    khataExceededCount: number;
    overduePayablesCount: number;
    overduePayablesAmount?: number;
    backupOverdue: boolean;
    backupCritical7Days?: boolean;
    hoursSinceBackup: number | null;
    daysSinceBackup?: number | null;
    totalAlerts: number;
  }>({
    lowStockCount: 0,
    expiringCount: 0,
    khataExceededCount: 0,
    overduePayablesCount: 0,
    overduePayablesAmount: 0,
    backupOverdue: false,
    backupCritical7Days: false,
    hoursSinceBackup: null,
    daysSinceBackup: null,
    totalAlerts: 0,
  });

  useEffect(() => {
    async function loadAlerts() {
      try {
        const res = await fetch("/api/alerts");
        const data = await res.json();
        if (data.ok) {
          setAlerts(data);
        }
      } catch {
        // best effort
      }
    }
    loadAlerts();
    const interval = setInterval(loadAlerts, 60000);
    return () => clearInterval(interval);
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink antialiased w-full max-w-full overflow-x-clip">
      {/* ── TOP NAVIGATION BAR ── */}
      <header className="sticky top-0 z-30 px-3 py-2 sm:px-4 lg:px-6">
        <div className="mx-auto flex w-full max-w-[1520px] items-center justify-between gap-2 rounded-full border border-border bg-surface/90 px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-xs backdrop-blur-md min-w-0">
          {/* Brand Logo & Location */}
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-full py-1 pr-2.5 pl-1.5 transition-opacity hover:opacity-90"
            title={`${APP_NAME} (${APP_LOCATION})`}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-accent font-bold shadow-xs">
              <Store className="h-4.5 w-4.5" />
            </div>
            <div className="hidden sm:block">
              <div className="flex items-center gap-1.5 leading-none">
                <span className="font-heading text-sm font-bold tracking-tight text-ink">
                  {lang === "ne" ? "मिलन किराना" : APP_NAME}
                </span>
                <span className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent-foreground">
                  POS
                </span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                {lang === "ne" ? "गैंडाकोट-१" : APP_LOCATION}
              </p>
            </div>
          </Link>

          {/* Desktop Nav Items: Rounded Pill Container */}
          <nav className="hidden lg:flex items-center gap-1 rounded-full bg-surface-muted/70 p-1 border border-border/70 min-w-0 shrink overflow-x-auto scrollbar-none">
            {MAIN_NAV_ITEMS.map((item) => {
              const active = isNavActive(item, pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group relative flex items-center gap-1.5 xl:gap-2 rounded-full px-2.5 xl:px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 shrink-0",
                    active
                      ? "bg-brand text-brand-foreground shadow-xs"
                      : "text-ink-muted hover:bg-surface hover:text-ink"
                  )}
                >
                  <Icon className={cn("h-3.5 w-3.5 transition-colors", active ? "text-accent" : "text-ink-muted group-hover:text-ink")} />
                  <span>{lang === "ne" ? item.subLabel : item.label}</span>
                  <span
                    className={cn(
                      "hidden 2xl:flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-mono",
                      active
                        ? "bg-white/20 text-brand-foreground"
                        : "bg-surface-muted text-ink-muted/80 group-hover:bg-border"
                    )}
                  >
                    {item.shortcut}
                  </span>
                </Link>
              );
            })}
          </nav>

          {/* Right Controls: Circular Icon Buttons + Avatar Chip */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {/* Search / Command palette */}
            <button
              type="button"
              onClick={openCommandMenu}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition-all hover:border-brand/40 hover:bg-surface-muted hover:text-ink active:scale-95"
              title={`${lang === "ne" ? "खोज्नुहोस्" : "Quick Search"} (⌘K)`}
              aria-label="Search"
            >
              <Search className="h-4 w-4" />
            </button>

            {/* Language toggle: EN / ने */}
            <button
              type="button"
              onClick={() => setLang(lang === "en" ? "ne" : "en")}
              className="flex h-9 min-w-9 items-center justify-center rounded-full border border-border bg-surface px-2.5 text-xs font-semibold text-ink transition-all hover:border-brand/40 hover:bg-surface-muted active:scale-95"
              title="Switch Language / भाषा फेर्नुहोस्"
            >
              {lang === "en" ? "ने" : "EN"}
            </button>

            {/* Dark Mode toggle */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition-all hover:border-brand/40 hover:bg-surface-muted hover:text-ink active:scale-95"
              title="Toggle theme (Light / Dark)"
              aria-label="Toggle theme"
            >
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-ink-muted" />
              )}
            </button>

            {/* Notifications Bell */}
            <DropdownMenu>
              <DropdownMenuTrigger className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition-all hover:border-brand/40 hover:bg-surface-muted hover:text-ink active:scale-95 outline-none cursor-pointer">
                <Bell className="h-4 w-4" />
                {alerts.totalAlerts > 0 ? (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-danger-text px-1 text-[10px] font-bold text-white shadow-2xs">
                    {alerts.totalAlerts}
                  </span>
                ) : (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-surface" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 rounded-2xl border-border bg-surface p-2 shadow-lg">
                <DropdownMenuLabel className="flex items-center justify-between px-2 py-1.5 text-xs font-semibold text-ink">
                  <span>{lang === "ne" ? "सक्रिय सूचनाहरू" : "Active Alerts"}</span>
                  <span className="rounded-full bg-brand/10 text-brand px-2 py-0.5 text-[10px] font-bold">
                    {alerts.totalAlerts} {lang === "ne" ? "चेतावनी" : "alerts"}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-border" />

                <div className="space-y-1.5 p-1 text-xs max-h-80 overflow-y-auto">
                  {/* Critical 7-day backup alert */}
                  {alerts.backupCritical7Days ? (
                    <div className="rounded-xl border border-danger/40 bg-status-danger-bg p-2.5 text-status-danger-text">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-danger mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-xs text-danger">
                            {lang === "ne" ? "अति जरुरी: ७ दिनदेखि ब्याकअप छैन!" : "CRITICAL: No backup in 7+ days!"}
                          </p>
                          <p className="text-[11px] mt-0.5 opacity-90 leading-tight">
                            {lang === "ne"
                              ? "१ हप्ताभन्दा बढी समयदेखि ब्याकअप लिइएको छैन। डाटा हराउने उच्च जोखिम छ।"
                              : `Last backup was ${alerts.daysSinceBackup ?? "7+"} days ago. High data loss risk.`}
                          </p>
                          <a
                            href="/api/backup"
                            download
                            className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-danger hover:bg-danger/90 text-white px-2.5 py-1 text-[11px] font-bold shadow-2xs transition-colors"
                          >
                            <Download className="h-3 w-3" />
                            <span>{lang === "ne" ? "तुरुन्त ब्याकअप लिनुहोस्" : "Backup Now"}</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  ) : alerts.backupOverdue ? (
                    /* 24-hour backup prompt */
                    <div className="rounded-xl border border-amber-200 bg-status-warning-bg p-2.5 text-status-warning-text">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-xs">
                            {lang === "ne" ? "डाटाबेस ब्याकअप आवश्यक!" : "Database Backup Overdue"}
                          </p>
                          <p className="text-[11px] mt-0.5 opacity-90 leading-tight">
                            {lang === "ne"
                              ? "२४ घण्टाभन्दा बढी समयदेखि ब्याकअप लिइएको छैन।"
                              : `Last backup was ${alerts.hoursSinceBackup ?? ">24"} hours ago.`}
                          </p>
                          <a
                            href="/api/backup"
                            download
                            className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 text-[11px] font-bold shadow-2xs transition-colors"
                          >
                            <Download className="h-3 w-3" />
                            <span>{lang === "ne" ? "अहिले ब्याकअप लिनुहोस्" : "Backup Now"}</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Low Stock Alert */}
                  {alerts.lowStockCount > 0 && (
                    <Link
                      href="/reorder"
                      className="flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-muted/60 transition-colors text-ink"
                    >
                      <Package className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs">
                          {alerts.lowStockCount} {lang === "ne" ? "सामान स्टक कम वा सकियो" : "items low or out of stock"}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {lang === "ne" ? "पुनः अर्डर सूची हेर्नुहोस्" : "Review reorder sheet"}
                        </p>
                      </div>
                    </Link>
                  )}

                  {/* Near Expiry Alert */}
                  {alerts.expiringCount > 0 && (
                    <Link
                      href="/inventory"
                      className="flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-muted/60 transition-colors text-ink"
                    >
                      <Clock className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs">
                          {alerts.expiringCount} {lang === "ne" ? "सामान १५ दिनमा म्याद सकिँदै" : "items expiring within 15 days"}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {lang === "ne" ? "स्टक विवरणमा हेर्नुहोस्" : "Check batch inventory"}
                        </p>
                      </div>
                    </Link>
                  )}

                  {/* Khata credit limit exceeded */}
                  {alerts.khataExceededCount > 0 && (
                    <Link
                      href="/khata"
                      className="flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-muted/60 transition-colors text-ink"
                    >
                      <BookUser className="h-4 w-4 shrink-0 text-indigo-500 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs">
                          {alerts.khataExceededCount} {lang === "ne" ? "ग्राहकको उधारो सीमा नाघ्यो" : "customers over credit limit"}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {lang === "ne" ? "खाता खातामा हेर्नुहोस्" : "View customer ledgers"}
                        </p>
                      </div>
                    </Link>
                  )}

                  {/* Overdue payables to suppliers */}
                  {alerts.overduePayablesCount > 0 && (
                    <Link
                      href="/bills"
                      className="flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-muted/60 transition-colors text-ink"
                    >
                      <Truck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs">
                          {alerts.overduePayablesCount} {lang === "ne" ? "आपूर्तिकर्तालाई तिर्न बाँकी" : "suppliers with payables due"}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {alerts.overduePayablesAmount ? `कुल रु. ${alerts.overduePayablesAmount.toLocaleString("en-IN")} • ` : ""}
                          {lang === "ne" ? "बिल तथा भुक्तानी हेर्नुहोस्" : "View supplier bills"}
                        </p>
                      </div>
                    </Link>
                  )}

                  {/* All healthy empty state */}
                  {alerts.totalAlerts === 0 && (
                    <div className="flex items-center gap-2.5 rounded-xl p-2.5 bg-status-success-bg text-status-success-text">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <p className="font-semibold text-xs">{lang === "ne" ? "सबै प्रणाली सामान्य छ" : "All systems normal"}</p>
                        <p className="text-[11px] opacity-80">{lang === "ne" ? "कुनै सक्रिय चेतावनी छैन" : "No active warnings"}</p>
                      </div>
                    </div>
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Shop Avatar / Profile Dropdown Chip */}
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 rounded-full border border-border bg-surface py-1 pr-2.5 pl-1.5 text-left text-xs font-semibold text-ink transition-all hover:border-brand/40 hover:bg-surface-muted outline-none">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand font-bold">
                  M
                </div>
                <div className="hidden xl:block leading-none">
                  <div className="flex items-center gap-1 font-semibold text-ink">
                    <span>Gaindakot</span>
                    <ChevronDown className="h-3 w-3 text-ink-muted" />
                  </div>
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl border-border bg-surface p-2 shadow-lg">
                <DropdownMenuLabel className="px-2 py-1.5 text-xs">
                  <p className="font-semibold text-ink">{APP_NAME}</p>
                  <p className="text-[11px] text-ink-muted font-normal">{APP_LOCATION} • v{APP_VERSION}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-border" />
                <DropdownMenuItem
                  onClick={() => setShiftDialogOpen(true)}
                  className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                >
                  <Clock className="h-4 w-4 text-brand" />
                  <span>{lang === "ne" ? "सिफ्ट व्यवस्थापन (Shift)" : "Cashier Shift"}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={openShortcutHelp}
                  className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                >
                  <CircleHelp className="h-4 w-4 text-ink-muted" />
                  <span>{lang === "ne" ? "किबोर्ड सर्टकट ( ? )" : "Keyboard Shortcuts ( ? )"}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={
                    <Link
                      href="/reports#backup"
                      className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                    />
                  }
                >
                  <Wifi className="h-4 w-4 text-emerald-600" />
                  <span>{lang === "ne" ? "ब्याकअप तथा फोन QR" : "Backup & Phone QR"}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT CANVAS ── */}
      <main className="mx-auto w-full max-w-[1520px] flex-1 px-3 py-3 sm:px-6 sm:py-5 pb-24 lg:pb-6">
        <div className="surface-card min-h-[calc(100vh-120px)] p-4 sm:p-7">
          {children}
        </div>
      </main>

      {/* ── MOBILE BOTTOM NAVIGATION BAR (Phones & Compact Viewports) ── */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface/95 px-3 py-2 backdrop-blur-lg">
        <div className="flex items-center justify-around gap-1 max-w-md mx-auto">
          {MAIN_NAV_ITEMS.slice(0, 4).map((item) => {
            const active = isNavActive(item, pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-3 text-[11px] font-semibold transition-all",
                  active
                    ? "bg-brand text-brand-foreground"
                    : "text-ink-muted hover:text-ink active:bg-surface-muted"
                )}
              >
                <Icon className={cn("h-4 w-4", active ? "text-accent" : "text-ink-muted")} />
                <span>{lang === "ne" ? item.subLabel : item.label}</span>
              </Link>
            );
          })}

          {/* "More" Sheet trigger for remaining items */}
          <DropdownMenu open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
            <DropdownMenuTrigger className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-2xl py-1 px-3 text-[11px] font-semibold transition-all outline-none",
              pathname === "/delivery" || pathname === "/reports" || pathname === "/bills" || pathname === "/count" || pathname === "/reorder"
                ? "bg-brand text-brand-foreground"
                : "text-ink-muted hover:text-ink active:bg-surface-muted"
            )}>
              <Compass className="h-4 w-4" />
              <span>{lang === "ne" ? "थप" : "More"}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="w-56 mb-2 rounded-2xl border-border bg-surface p-2 shadow-xl">
              <DropdownMenuItem
                render={<Link href="/delivery" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Truck className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "डेलिभरी" : "Deliveries"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/reports" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <BarChart3 className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "रिपोर्ट तथा हिसाब" : "Reports & Accounts"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/bills" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Warehouse className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "खरिद बिल तथा भ्याट" : "Vendor Bills & VAT"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/reorder" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <Package className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "अर्डर पाना" : "Reorder Sheet"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href="/count" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold" />}
              >
                <BookUser className="h-4 w-4 text-brand" />
                <span>{lang === "ne" ? "स्टक गणना" : "Stock Count"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Cashier Shift Modal */}
      <ShiftDialog
        isOpen={shiftDialogOpen}
        onClose={() => setShiftDialogOpen(false)}
        onShiftChanged={() => router.refresh()}
      />
    </div>
  );
}
export default AppShell;

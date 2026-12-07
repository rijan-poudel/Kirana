"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { KiranaDesktopAPI } from "@/electron/preload";
import { useDesktopUpdate, desktopUpdateMessage } from "@/hooks/use-desktop-update";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { useMobileKeyboard } from "@/hooks/use-mobile-keyboard";
import { canWarmShopRoute } from "@/hooks/use-counter-route-warmup";
import { MAIN_NAV_ITEMS, WORKFLOW_GROUPS, isNavActive } from "@/components/navigation-items";
import { InventorySubNav } from "@/components/sub-nav";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BookUser,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Download,
  Languages,
  Package,
  ShieldCheck,
  Store,
  Volume2,
  VolumeX,
  Truck,
  Settings,
  Keyboard,
} from "lucide-react";
import { useShopProfile } from "@/components/shop-profile";
import { isScanSoundOn, setScanSound, subscribeScanSound } from "@/lib/scan-sound";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const ShiftDialog = dynamic(() => import("@/components/shifts/shift-dialog").then((module) => module.ShiftDialog));

const PRIMARY_NAV_ITEMS = [MAIN_NAV_ITEMS[2], MAIN_NAV_ITEMS[0], MAIN_NAV_ITEMS[1]];
const navControlClass = "relative z-10 flex min-h-11 cursor-pointer select-none items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-2 sm:px-4";

const profileActionClass = "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm text-ink transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring";

function WorkflowMenu({ pathname, warm }: { pathname: string; warm: (href: string) => void }) {
  const { t } = useLanguage();
  const active = !PRIMARY_NAV_ITEMS.some(item => isNavActive(item, pathname)) &&
    WORKFLOW_GROUPS.some((group) => group.links.some((item) => item.href === pathname));

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger data-shop-nav-active={active || undefined} className={cn(
        navControlClass,
        active ? "selected-pill" : "text-ink-muted hover:bg-brand-soft hover:text-ink data-popup-open:bg-brand-soft"
      )}>
        <Compass className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
        {t("Workflows", "कामहरू")}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" className="w-64 p-2">
        {WORKFLOW_GROUPS.map((group, index) => (
          <DropdownMenuGroup key={group.label}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{t(group.label, group.labelNe)}</DropdownMenuLabel>
            {group.links.filter(link => !PRIMARY_NAV_ITEMS.some(item => item.href === link.href)).map(({ href, label, labelNe, icon: Icon }) => (
              <DropdownMenuItem
                key={href}
                render={<Link href={href} prefetch={false} aria-current={pathname === href ? "page" : undefined} onPointerEnter={() => warm(href)} onFocus={() => warm(href)} />}
                className="gap-2 px-2 py-2.5"
              >
                <Icon aria-hidden="true" />
                {t(label, labelNe)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const headerRef = useRef<HTMLElement>(null);
  const navigationRef = useRef<HTMLElement>(null);
  const [highlight, setHighlight] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  useMobileKeyboard();
  const shop = useShopProfile();
  const pathname = usePathname();
  const { lang, setLang, t } = useLanguage();
  useLayoutEffect(() => {
    const nav = navigationRef.current;
    if (!nav) return;
    const measure = () => {
      const active = nav.querySelector<HTMLElement>('[aria-current="page"], [data-shop-nav-active="true"]');
      if (!active) { setHighlight(null); return; }
      const item = active.getBoundingClientRect();
      const track = nav.getBoundingClientRect();
      const next = { x: item.left - track.left - nav.clientLeft, y: item.top - track.top - nav.clientTop, width: item.width, height: item.height };
      setHighlight((current) => current?.x === next.x && current.y === next.y &&
        current.width === next.width && current.height === next.height ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    nav.querySelectorAll("a, button").forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [pathname, lang]);

  const router = useRouter();
  function warmOnIntent(href: string) {
    if (href !== pathname && navigator.onLine && canWarmShopRoute(href)) router.prefetch(href);
  }
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const desktopUpdate = useDesktopUpdate(true);
  const updateReady = desktopUpdate.status?.phase === "ready";
  const updateVisible = updateReady || desktopUpdate.status?.phase === "downloading" || desktopUpdate.status?.phase === "installing" ||
    desktopUpdate.status?.phase === "connection-required";
  const [scanSoundOn, setScanSoundOnState] = useState(true);

  // Scan-beep preference (shared with the counter's scanner via lib/scan-sound)
  useEffect(() => {
    setScanSoundOnState(isScanSoundOn());
    return subscribeScanSound(setScanSoundOnState);
  }, []);

  // Close profile popover on navigation
  useEffect(() => {
    setProfileOpen(false);
  }, [pathname]);

  // Numbered screen keyboard shortcuts (1–7).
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
      if (event.defaultPrevented || event.isComposing || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        cancelPendingDigitNav();
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable || target.closest('[role="dialog"], [role="menu"], [role="listbox"], [role="combobox"]')) {
          cancelPendingDigitNav();
          return;
        }
      }

      // Every subsequent key cancels a pending digit, including the Enter
      // terminating a scanner barcode. Only an isolated digit navigates.
      cancelPendingDigitNav();
      const match = MAIN_NAV_ITEMS.find((item) => item.shortcut === event.key);
      if (match) {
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
    const controller = new AbortController();
    async function loadAlerts() {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/alerts", { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (data.ok) {
          setAlerts(data);
        }
      } catch {
        // best effort
      }
    }
    const firstCheck = window.setTimeout(loadAlerts, pathname === "/" ? 900 : 0);
    const interval = setInterval(loadAlerts, 60000);
    document.addEventListener("visibilitychange", loadAlerts);
    return () => {
      controller.abort();
      window.clearTimeout(firstCheck);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", loadAlerts);
    };
  }, [pathname]);

  const isCounter = pathname === "/";
  const [windowsCaption, setWindowsCaption] = useState(false);
  useEffect(() => {
    setWindowsCaption(Boolean((window as Window & { kiranaDesktop?: KiranaDesktopAPI }).kiranaDesktop?.hasWindowsCaption));
  }, []);

  useLayoutEffect(() => {
    const header = headerRef.current;
    const shell = header?.parentElement;
    if (!header || !shell) return;

    const positionOverlays = () => {
      const top = parseFloat(getComputedStyle(header).top) || 0;
      const bottom = top + header.getBoundingClientRect().height;
      shell.style.setProperty("--app-header-bottom", `${bottom}px`);
    };

    positionOverlays();
    const observer = new ResizeObserver(positionOverlays);
    observer.observe(header);
    window.addEventListener("resize", positionOverlays);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", positionOverlays);
      shell.style.removeProperty("--app-header-bottom");
    };
  }, [windowsCaption]);

  return (
    <div
      data-windows-caption={windowsCaption || undefined}
      className={cn(
        "shop-shell flex flex-col bg-canvas text-ink antialiased w-full max-w-full overflow-x-clip pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]",
        isCounter
          ? "min-h-screen md:h-[100dvh] md:max-h-[100dvh] md:overflow-hidden"
          : "min-h-screen"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(0.75rem+env(safe-area-inset-top))] focus:left-[calc(0.75rem+env(safe-area-inset-left))] focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-brand-foreground"
      >
        {t("Skip to main content", "मुख्य सामग्रीमा जानुहोस्")}
      </a>
      <header ref={headerRef} id="shop-header" className="shop-header sticky top-0 z-30 w-full shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-[1520px] min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 sm:px-6 lg:px-8">
          {/* Shop identity */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/inventory/overview"
              prefetch={false}
              onPointerEnter={() => warmOnIntent("/inventory/overview")}
              onFocus={() => warmOnIntent("/inventory/overview")}
              className="group relative flex h-11 w-11 sm:h-10.5 sm:w-10.5 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              title={shop.name}
              aria-label={`${shop.name} Home`}
            >
              {shop.logo ? <img src={shop.logo} alt="" className="size-9 rounded-xl bg-surface-elevated object-contain" /> : <Store className="h-5 w-5 " />}
            </Link>
            <div className="flex flex-col min-w-0 max-w-32 sm:max-w-48 lg:hidden xl:flex">
              <span className="font-heading text-sm font-bold tracking-tight text-ink leading-tight truncate">
                {shop.name}
              </span>
            </div>
          </div>

          {/* Top navigation at every screen size */}
          <nav ref={navigationRef} data-nav-highlight-ready={highlight ? "true" : undefined} aria-label={t("Shop navigation", "पसलको नेभिगेसन")} className="shop-nav-track relative isolate order-3 grid w-full grid-cols-[repeat(3,minmax(0,1fr))_auto] items-center gap-0.5 rounded-full p-1 sm:order-2 sm:ml-auto sm:flex sm:w-auto">
            {highlight && <span aria-hidden="true" data-nav-highlight className="shop-nav-highlight left-0 top-0" style={{ transform: `translate(${highlight.x}px, ${highlight.y}px)`, width: highlight.width, height: highlight.height }} />}
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = isNavActive(item, pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onPointerEnter={() => warmOnIntent(item.href)}
                  onFocus={() => warmOnIntent(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    navControlClass,
                    active
                      ? "selected-pill"
                      : "text-ink-muted hover:bg-brand-soft hover:text-ink"
                  )}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {/* Devanagari reads smaller than Latin at equal px — bump it
                      so both languages sit at the same optical size, and keep
                      pills nowrap so switching never reflows the bar. */}
                  <span
                    className={cn(
                      "whitespace-nowrap",
                      lang === "ne" ? "text-[14px] xl:text-[15px] leading-none" : "leading-none"
                    )}
                  >
                    {lang === "ne" ? item.subLabel : item.label}
                  </span>
                </Link>
              );
            })}
            <WorkflowMenu pathname={pathname} warm={warmOnIntent} />
          </nav>

          {/* Navigation and quick settings */}
          <div className="order-2 ml-auto flex shrink-0 items-center gap-1.5 sm:order-3 sm:ml-0 sm:gap-2">
            <Popover open={profileOpen} onOpenChange={setProfileOpen}>
              <PopoverTrigger
                className="relative ml-1 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-popup-open:bg-brand-soft"
                title={t("Profile & quick settings", "प्रोफाइल तथा सेटिङ")}
                aria-label={t("Profile and quick settings", "प्रोफाइल तथा छिटो सेटिङ")}
              >
                {shop.logo ? <img src={shop.logo} alt="" className="size-8 rounded-full object-contain" /> : Array.from(shop.name.trim())[0]?.toLocaleUpperCase() || <Store className="size-5" aria-hidden="true" />}
                {(alerts.totalAlerts > 0 || updateReady) && <span className="absolute right-0 top-0 size-2.5 rounded-full bg-status-warning-text ring-2 ring-canvas">
                  <span className="sr-only">{alerts.totalAlerts > 0 ? (alerts.totalAlerts === 1 ? t("1 alert", "१ सूचना") : t(`${alerts.totalAlerts} alerts`, `${alerts.totalAlerts} सूचना`)) : t("Update ready", "अपडेट तयार")}</span>
                </span>}
              </PopoverTrigger>

              <PopoverContent
                align="end"
                side="bottom"
                sideOffset={10}
                aria-label={t("Profile & quick settings", "प्रोफाइल तथा सेटिङ")}
                className="w-[320px] max-w-[calc(100vw-24px)] max-h-[min(640px,var(--available-height))] overflow-y-auto overscroll-contain rounded-panel border border-border bg-surface-elevated p-0 gap-0 shadow-float text-ink outline-none"
              >
                <div className="border-b border-border px-4 py-4">
                  <h2 className="truncate text-sm font-semibold text-ink">{shop.name}</h2>
                </div>

                {updateVisible && (
                  <div className="mx-3 mt-3 space-y-2 rounded-xl border border-border bg-surface-muted p-3">
                    <p role="status" className="text-sm">{desktopUpdateMessage(desktopUpdate.status)}</p>
                    {updateReady && desktopUpdate.status?.version && (
                      <Button size="sm" onClick={() => void desktopUpdate.restart(desktopUpdate.status!.version!)}>
                        {t("Restart to update", "अपडेट गर्न पुनः सुरु गर्नुहोस्")}
                      </Button>
                    )}
                    {desktopUpdate.status?.phase === "connection-required" && (
                      <Link href="/settings?section=updates" className="text-sm font-semibold text-brand-ink underline">
                        {t("Connect updates in Settings", "सेटिङमा अपडेट जोड्नुहोस्")}
                      </Link>
                    )}
                    {desktopUpdate.error && <p role="alert" className="text-sm text-danger">{desktopUpdate.error}</p>}
                  </div>
                )}

                <div className="space-y-1 border-b border-border px-4 py-3">
                  <div className="flex min-h-12 items-center justify-between gap-3">
                    <span className="flex items-center gap-2.5 text-sm"><Languages className="size-4 text-ink-muted" aria-hidden="true" />{t("Language", "भाषा")}</span>
                    <div role="group" aria-label={t("Language", "भाषा")} className="flex rounded-lg bg-surface-muted p-1">
                      {(["en", "ne"] as const).map((language) => <button
                        key={language}
                        type="button"
                        aria-label={language === "en" ? "English language" : "नेपाली भाषा"}
                        aria-pressed={lang === language}
                        onClick={() => setLang(language)}
                        className={cn("min-h-9 min-w-12 cursor-pointer rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring coarse:min-h-11", lang === language ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink")}
                      >{language === "en" ? "EN" : "नेपाली"}</button>)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScanSound(!scanSoundOn)}
                    aria-label={t("Toggle scan sound", "स्क्यानको आवाज बदल्नुहोस्")}
                    aria-pressed={scanSoundOn}
                    className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-lg text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="flex items-center gap-2.5">{scanSoundOn ? <Volume2 className="size-4 text-ink-muted" aria-hidden="true" /> : <VolumeX className="size-4 text-ink-muted" aria-hidden="true" />}{t("Scan sound", "स्क्यानको आवाज")}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-ink-muted">{scanSoundOn ? t("On", "चालु") : t("Off", "बन्द")}</span>
                      <span aria-hidden="true" className={cn("flex h-6 w-10 items-center rounded-full p-0.5 transition-colors", scanSoundOn ? "bg-brand" : "bg-control-border")}>
                        <span className={cn("size-5 rounded-full bg-surface-elevated shadow-xs motion-safe:transition-transform", scanSoundOn && "translate-x-4")} />
                      </span>
                    </span>
                  </button>
                </div>

                <details className="group border-b border-border px-4 py-1">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-lg text-sm focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    <Bell className="size-4 text-ink-muted" aria-hidden="true" />
                    <span className="flex-1">{t("Alerts", "सूचनाहरू")}</span>
                    <span className={cn("text-xs", alerts.totalAlerts > 0 ? "text-status-warning-text" : "text-ink-muted")}>
                      {alerts.totalAlerts > 0 ? t(`${alerts.totalAlerts} to review`, `${alerts.totalAlerts} सूचना`) : t("All clear", "सबै सामान्य")}
                    </span>
                    <ChevronDown className="size-3.5 text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  {alerts.totalAlerts > 0 ? (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5 text-xs">
                      {/* Critical 7-day backup */}
                      {alerts.backupCritical7Days ? (
                        <div className="rounded-xl border border-danger/40 bg-status-danger-bg p-2 text-status-danger-text">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-danger mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-xs text-danger">
                                {lang === "ne" ? "अति जरुरी: ७ दिनदेखि ब्याकअप छैन!" : "CRITICAL: No backup in 7+ days!"}
                              </p>
                              <a
                                href="/api/backup"
                                download
                                className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-status-danger-text text-on-status px-2 py-0.5 text-xs font-bold shadow-2xs"
                              >
                                <Download className="h-3 w-3" />
                                <span>{lang === "ne" ? "ब्याकअप डाउनलोड" : "Backup Now"}</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      ) : alerts.backupOverdue ? (
                        <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-2 text-status-warning-text">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-status-warning-text mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-xs">
                                {lang === "ne" ? "डाटाबेस ब्याकअप आवश्यक!" : "Database Backup Overdue"}
                              </p>
                              <a
                                href="/api/backup"
                                download
                                className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-status-warning-text text-on-status px-2 py-0.5 text-xs font-bold shadow-2xs"
                              >
                                <Download className="h-3 w-3" />
                                <span>{lang === "ne" ? "ब्याकअप डाउनलोड" : "Backup Now"}</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Low Stock */}
                      {alerts.lowStockCount > 0 && (
                        <Link
                          href="/reorder"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-brand-soft p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Package className="h-3.5 w-3.5 shrink-0 text-status-warning-text" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.lowStockCount} {lang === "ne" ? "सामान कम स्टक वा सकियो" : alerts.lowStockCount === 1 ? "low stock item" : "low stock items"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand-ink shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}

                      {/* Near Expiry */}
                      {alerts.expiringCount > 0 && (
                        <Link
                          href="/inventory?filter=expiring"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-brand-soft p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-status-danger-text" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.expiringCount} {lang === "ne" ? "सामान १५ दिनमा म्याद सकिँदै" : "expiring within 15 days"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand-ink shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}

                      {/* Khata credit limit exceeded */}
                      {alerts.khataExceededCount > 0 && (
                        <Link
                          href="/khata"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-brand-soft p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BookUser className="h-3.5 w-3.5 shrink-0 text-status-info-text" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.khataExceededCount} {lang === "ne" ? "ग्राहकको सीमा नाघ्यो" : alerts.khataExceededCount === 1 ? "customer over limit" : "customers over limit"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand-ink shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}

                      {/* Overdue payables */}
                      {alerts.overduePayablesCount > 0 && (
                        <Link
                          href="/bills"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center justify-between rounded-xl bg-surface-muted/60 hover:bg-brand-soft p-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Truck className="h-3.5 w-3.5 shrink-0 text-brand-ink" />
                            <span className="text-xs font-medium text-ink truncate">
                              {alerts.overduePayablesCount} {lang === "ne" ? "सप्लायर बाँकी रकम" : alerts.overduePayablesCount === 1 ? "overdue supplier bill" : "overdue supplier bills"}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-brand-ink shrink-0">
                            {lang === "ne" ? "हेर्नुहोस् →" : "View →"}
                          </span>
                        </Link>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-xl bg-status-success-bg/60 p-2 text-xs text-status-success-text">
                      <ShieldCheck className="h-4 w-4 text-brand-ink shrink-0" />
                      <span className="text-xs font-medium">
                        {lang === "ne" ? "कुनै सक्रिय चेतावनी छैन, सबै सामान्य छ" : "All systems healthy, no active warnings"}
                      </span>
                    </div>
                  )}
                </details>

                <div className="p-2">
                  <Link href="/settings" onClick={() => setProfileOpen(false)} className={profileActionClass}>
                    <Settings className="size-4 text-ink-muted" aria-hidden="true" />
                    <span className="flex-1">{t("Shop settings", "पसलको सेटिङ")}</span>
                    <ChevronRight className="size-3.5 text-ink-muted" aria-hidden="true" />
                  </Link>
                  <button type="button" onClick={() => { setProfileOpen(false); setShiftDialogOpen(true); }} className={profileActionClass}>
                    <Clock className="size-4 text-ink-muted" aria-hidden="true" />
                    <span className="flex-1 text-left">{t("Cashier shift", "सिफ्ट व्यवस्थापन")}</span>
                    <ChevronRight className="size-3.5 text-ink-muted" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => { setProfileOpen(false); openShortcutHelp(); }} className={profileActionClass}>
                    <Keyboard className="size-4 text-ink-muted" aria-hidden="true" />
                    <span className="flex-1 text-left">{t("Keyboard shortcuts", "किबोर्ड सर्टकटहरू")}</span>
                    <span aria-hidden="true" className="text-xs text-ink-muted">?</span>
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </header>

      <Toaster />

      {/* ── MAIN CONTENT CANVAS ── */}
      <main
        id="main-content"
        tabIndex={-1}
        className={cn(
          "app-main mx-auto min-h-0 w-full max-w-[1520px] flex-1 px-3 pt-3 sm:px-6 lg:px-8",
          isCounter
            ? "counter-main flex flex-col md:overflow-hidden"
            : "standard-main"
        )}
      >
        <div
          className={cn(
            isCounter
              ? "pb-2 md:flex md:h-full md:min-h-0 md:flex-col md:overflow-hidden"
              : "min-h-[calc(100vh-120px)] pb-4 sm:pb-7"
          )}
        >
          {isNavActive(MAIN_NAV_ITEMS[2], pathname) && <InventorySubNav />}
          {children}
        </div>
      </main>



      {/* Cashier Shift Modal */}
      {shiftDialogOpen && <ShiftDialog
        isOpen={shiftDialogOpen}
        onClose={() => setShiftDialogOpen(false)}
        onShiftChanged={() => router.refresh()}
      />}
    </div>
  );
}
export default AppShell;

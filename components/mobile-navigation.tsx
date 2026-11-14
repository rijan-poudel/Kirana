"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Barcode, Check, ChevronRight, Grid2X2, Settings, X } from "lucide-react";
import { useLanguage } from "@/components/language";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MAIN_NAV_ITEMS, WORKFLOW_GROUPS, isNavActive } from "@/components/navigation-items";
import { useMobileKeyboard } from "@/hooks/use-mobile-keyboard";
import { cn } from "@/lib/utils";

const mobileLabels: Record<string, [string, string]> = {
  "/count": ["Count stock", "स्टक गन्नुहोस्"],
  "/reorder": ["Reorder", "पुनः अर्डर"],
  "/suppliers": ["Suppliers", "सप्लायर"],
  "/bills": ["Purchase bills", "खरिद बिल"],
  "/delivery": ["Deliveries", "डेलिभरी"],
  "/reports": ["Reports", "हिसाब"],
  "/closing": ["Daily closing", "दैनिक हिसाब"],
};

const tabClass = "mobile-nav-item group flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring";
const indicatorClass = "flex h-8 w-16 items-center justify-center rounded-full transition-colors group-hover:bg-surface-muted group-aria-[current=page]:bg-brand-soft group-aria-[current=page]:text-brand-ink dark:group-aria-[current=page]:bg-accent/15 dark:group-aria-[current=page]:text-accent";

export function MobileNavigation({ pathname }: { pathname: string }) {
  const { t, lang } = useLanguage();
  const [open, setOpen] = useState(false);
  useMobileKeyboard();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  const primary = MAIN_NAV_ITEMS.slice(0, 3);
  const moreActive = !primary.some((item) => isNavActive(item, pathname));
  const groups = [...WORKFLOW_GROUPS, {
    label: "App", labelNe: "एप",
    links: [
      { href: "/scan", label: "Phone scanner", labelNe: "फोन स्क्यानर", icon: Barcode },
      { href: "/settings", label: "Settings", labelNe: "सेटिङ", icon: Settings },
    ],
  }];

  return <nav aria-label={t("Shop navigation", "पसलको नेभिगेसन")} className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface-elevated lg:hidden">
    <div className="mx-auto grid max-w-lg grid-cols-4 gap-1">
      {primary.map((item) => {
        const active = isNavActive(item, pathname);
        const Icon = item.icon;
        return <Link key={item.href} href={item.href} prefetch={false} aria-current={active ? "page" : undefined} className={tabClass}>
          <span className={indicatorClass}><Icon aria-hidden="true" className="size-6" strokeWidth={active ? 2.3 : 1.8} /></span>
          <span className={cn(lang === "ne" ? "text-[13px] leading-4" : "text-xs leading-4", active ? "font-semibold text-ink" : "font-medium")}>{t(item.label, item.subLabel)}</span>
        </Link>;
      })}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger aria-current={moreActive ? "page" : undefined} className={tabClass}>
          <span className={indicatorClass}><Grid2X2 aria-hidden="true" className="size-6" strokeWidth={moreActive ? 2.3 : 1.8} /></span>
          <span className={cn(lang === "ne" ? "text-[13px] leading-4" : "text-xs leading-4", moreActive ? "font-semibold text-ink" : "font-medium")}>{t("More", "अरू")}</span>
        </DialogTrigger>
        <DialogContent showCloseButton={false} className="mobile-navigation-sheet top-auto right-0 bottom-0 left-0 w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-none rounded-t-3xl p-0 max-h-[85dvh] sm:left-1/2 sm:max-w-lg sm:-translate-x-1/2 motion-safe:data-open:zoom-in-100 motion-safe:data-closed:zoom-out-100">
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-surface px-5 pt-5 pb-4">
            <DialogHeader className="min-w-0 flex-1 pr-0">
              <DialogTitle>{t("More", "अरू")}</DialogTitle>
              <DialogDescription>{t("Purchases, deliveries and the day’s accounts.", "खरिद, डेलिभरी र दैनिक हिसाब।")}</DialogDescription>
            </DialogHeader>
            <DialogClose aria-label={t("Close", "बन्द गर्नुहोस्")} className="grid shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-ring"><X aria-hidden="true" className="size-5" /></DialogClose>
          </div>
          <div className="space-y-5 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {groups.map((group) => <section key={group.label} aria-label={t(group.label, group.labelNe)}>
            <h3 className="mb-2 text-xs font-semibold text-ink-muted">{t(group.label, group.labelNe)}</h3>
            <div className="grid grid-cols-2 gap-2">
              {group.links.map(({ href, label, labelNe, icon: Icon }) => {
                const title = mobileLabels[href];
                return <Link key={href} href={href} prefetch={false} aria-current={pathname === href ? "page" : undefined} onClick={() => setOpen(false)} className="flex min-h-16 min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-3 text-sm font-medium text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:border-brand aria-[current=page]:bg-brand-soft">
                  <Icon aria-hidden="true" className="size-5 shrink-0 text-brand-ink" />
                  <span className="min-w-0 flex-1 leading-snug">{title ? t(...title) : t(label, labelNe)}</span>
                  {pathname === href ? <Check aria-hidden="true" className="size-4 shrink-0 text-brand-ink" /> : <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />}
                </Link>;
              })}
            </div>
          </section>)}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  </nav>;
}

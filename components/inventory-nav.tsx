"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Package, PackagePlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

export function InventoryNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const { t } = useLanguage();

  const links = [
    {
      href: "/inventory",
      label: t("Products & Stock", "सामान तथा मौज्दात"),
      icon: Package,
      shortcut: "3",
      active: pathname === "/inventory",
    },
    {
      href: "/count",
      label: t("Stock Count", "स्टक गणना"),
      icon: ClipboardList,
      shortcut: "9",
      active: pathname === "/count",
    },
    {
      href: "/reorder",
      label: t("Reorder List", "पुनः अर्डर सूची"),
      icon: PackagePlus,
      shortcut: "8",
      active: pathname === "/reorder",
    },
  ];

  return (
    <nav className={cn("flex items-center gap-2 mb-4 overflow-x-auto sm:flex-wrap pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x", className)} aria-label="Inventory navigation">
      {links.map((link) => {
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            prefetch={true}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all shadow-2xs border coarse:min-h-11",
              link.active
                ? "bg-slate-900 border-slate-900 text-white shadow-sm"
                : "bg-white border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300",
            )}
          >
            <Icon size={15} className={link.active ? "text-emerald-400" : "text-slate-500"} />
            <span>{link.label}</span>
            <kbd
              className={cn(
                "hidden sm:inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[10px] font-mono font-bold",
                link.active ? "bg-white/20 text-white" : "border border-slate-200 bg-slate-100 text-slate-500",
              )}
            >
              {link.shortcut}
            </kbd>
          </Link>
        );
      })}
    </nav>
  );
}

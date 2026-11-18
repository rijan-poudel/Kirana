import { BarChart3, BookUser, CalendarClock, ClipboardList, Package, ReceiptText, ShoppingCart, Truck, Warehouse } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  subLabel: string;
  icon: LucideIcon;
  shortcut: string;
  exact?: boolean;
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Sales", subLabel: "बिक्री", icon: ShoppingCart, shortcut: "1", exact: true },
  { href: "/khata", label: "Khata", subLabel: "उधारो", icon: BookUser, shortcut: "2" },
  { href: "/inventory", label: "Stock", subLabel: "स्टक", icon: Package, shortcut: "3" },
  { href: "/bills", label: "Purchases", subLabel: "खरिद बिल", icon: ReceiptText, shortcut: "7" },
  { href: "/suppliers", label: "Suppliers", subLabel: "खरिद", icon: Warehouse, shortcut: "4" },
  { href: "/delivery", label: "Deliveries", subLabel: "डेलिभरी", icon: Truck, shortcut: "5" },
  { href: "/reports", label: "Reports", subLabel: "हिसाब", icon: BarChart3, shortcut: "6" },
];

export function isNavActive(item: NavItem, pathname: string) {
  if (item.href === "/inventory") {
    return pathname === "/inventory" || pathname.startsWith("/inventory/") || pathname === "/count" || pathname === "/reorder" || pathname.startsWith("/reorder/");
  }
  if (item.href === "/suppliers") {
    return pathname === "/suppliers";
  }
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export const WORKFLOW_GROUPS = [
  {
    label: "Stock & purchasing", labelNe: "स्टक र खरिद",
    links: [
      { href: "/count", label: "Count stock", labelNe: "स्टक गन्नुहोस्", icon: ClipboardList },
      { href: "/reorder", label: "Plan a reorder", labelNe: "पुनः अर्डर", icon: Package },
      { href: "/suppliers", label: "Manage suppliers", labelNe: "सप्लायर", icon: Warehouse },
      { href: "/bills", label: "Record purchase bills", labelNe: "खरिद बिल", icon: ReceiptText },
    ],
  },
  {
    label: "Deliver & review", labelNe: "डेलिभरी र हिसाब",
    links: [
      { href: "/delivery", label: "Dispatch & track deliveries", labelNe: "डेलिभरी पठाउनुहोस् र हेर्नुहोस्", icon: Truck },
      { href: "/reports", label: "Review sales", labelNe: "बिक्री समीक्षा", icon: BarChart3 },
      { href: "/closing", label: "Close the day", labelNe: "दिनको हिसाब बन्द गर्नुहोस्", icon: CalendarClock },
    ],
  },
];


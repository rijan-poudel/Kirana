"use client";

import type { ReactNode } from "react";
import { pillBadge, statusPillColors } from "@/lib/pill-styles";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

export type StatusPillVariant = keyof typeof statusPillColors;

const STATUS_MAP: Record<
  string,
  { variant: StatusPillVariant; labelEn: string; labelNe: string }
> = {
  // Payment / Transaction statuses
  PAID: { variant: "success", labelEn: "Paid", labelNe: "चुक्ता" },
  UDHARO: { variant: "danger", labelEn: "Udharo", labelNe: "उधारो" },
  PARTIAL: { variant: "warning", labelEn: "Partial", labelNe: "आंशिक" },
  VOID: { variant: "danger", labelEn: "Voided", labelNe: "रद्द" },
  VOIDED: { variant: "danger", labelEn: "Voided", labelNe: "रद्द" },
  PAYMENT: { variant: "info", labelEn: "Payment In", labelNe: "रकम दाखिला" },
  PAYOUT: { variant: "warning", labelEn: "Payout / Refund", labelNe: "फिर्ता" },

  // Types
  RETAIL: { variant: "neutral", labelEn: "Sale", labelNe: "बिक्री" },
  WHOLESALE: { variant: "neutral", labelEn: "Sale", labelNe: "बिक्री" },

  // Delivery statuses
  PENDING: { variant: "warning", labelEn: "Pending", labelNe: "बाँकी" },
  ASSIGNED: { variant: "info", labelEn: "Assigned", labelNe: "तोकिएको" },
  LOADED: { variant: "info", labelEn: "Loaded", labelNe: "लोड भएको" },
  IN_TRANSIT: { variant: "info", labelEn: "In Transit", labelNe: "बाटोमा" },
  DELIVERED: { variant: "success", labelEn: "Delivered", labelNe: "डेलिभर भयो" },
  SETTLED: { variant: "success", labelEn: "Settled", labelNe: "हिसाब मिल्यो" },
  RETURNED: { variant: "danger", labelEn: "Returned", labelNe: "फिर्ता" },
  CANCELLED: { variant: "danger", labelEn: "Cancelled", labelNe: "रद्द" },

  STOCK_IN: { variant: "success", labelEn: "Stock in", labelNe: "स्टक दाखिला" },
  STOCK_OUT: { variant: "neutral", labelEn: "Stock out", labelNe: "स्टक निकासा" },
  EXPIRED: { variant: "warning", labelEn: "Expired goods", labelNe: "म्याद सकिएको" },
  // Stock statuses
  IN_STOCK: { variant: "success", labelEn: "In Stock", labelNe: "स्टकमा छ" },
  LOW_STOCK: { variant: "warning", labelEn: "Low Stock", labelNe: "कम स्टक" },
  OUT_OF_STOCK: { variant: "danger", labelEn: "Out of Stock", labelNe: "सकियो" },
};

const DOT_CLASSES: Record<StatusPillVariant, string> = {
  success: "bg-status-success-text",
  warning: "bg-status-warning-text",
  danger: "bg-status-danger-text",
  info: "bg-status-info-text",
  wholesale: "bg-status-wholesale-text",
  neutral: "bg-ink-muted",
};

export function StatusPill({
  status,
  variant,
  children,
  withDot = true,
  className,
}: {
  status?: string;
  variant?: StatusPillVariant;
  children?: ReactNode;
  withDot?: boolean;
  className?: string;
}) {
  const { t } = useLanguage();
  const resolved = status ? STATUS_MAP[status.toUpperCase()] : undefined;
  const activeVariant = variant ?? resolved?.variant ?? "neutral";
  const label = children ?? (resolved ? t(resolved.labelEn, resolved.labelNe) : status);

  return (
    <span
      className={cn(
        pillBadge,
        statusPillColors[activeVariant],
        className
      )}
    >
      {withDot && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOT_CLASSES[activeVariant])}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusPillVariant =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "wholesale"
  | "neutral";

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
  RETAIL: { variant: "neutral", labelEn: "Retail", labelNe: "खुद्रा" },
  WHOLESALE: { variant: "wholesale", labelEn: "Wholesale", labelNe: "थोक" },

  // Delivery statuses
  PENDING: { variant: "warning", labelEn: "Pending", labelNe: "बाँकी" },
  ASSIGNED: { variant: "info", labelEn: "Assigned", labelNe: "तोकिएको" },
  LOADED: { variant: "info", labelEn: "Loaded", labelNe: "लोड भएको" },
  IN_TRANSIT: { variant: "info", labelEn: "In Transit", labelNe: "बाटोमा" },
  DELIVERED: { variant: "success", labelEn: "Delivered", labelNe: "डेलिभर भयो" },
  SETTLED: { variant: "success", labelEn: "Settled", labelNe: "हिसाब मिल्यो" },
  RETURNED: { variant: "danger", labelEn: "Returned", labelNe: "फिर्ता" },
  CANCELLED: { variant: "danger", labelEn: "Cancelled", labelNe: "रद्द" },

  // Stock statuses
  IN_STOCK: { variant: "success", labelEn: "In Stock", labelNe: "स्टकमा छ" },
  LOW_STOCK: { variant: "warning", labelEn: "Low Stock", labelNe: "कम स्टक" },
  OUT_OF_STOCK: { variant: "danger", labelEn: "Out of Stock", labelNe: "सकियो" },
};

const VARIANT_CLASSES: Record<StatusPillVariant, string> = {
  success:
    "bg-status-success-bg text-status-success-text border-status-success-border/60 dark:border-status-success-border",
  warning:
    "bg-status-warning-bg text-status-warning-text border-status-warning-border/60 dark:border-status-warning-border",
  danger:
    "bg-status-danger-bg text-status-danger-text border-status-danger-border/60 dark:border-status-danger-border",
  info:
    "bg-status-info-bg text-status-info-text border-status-info-border/60 dark:border-status-info-border",
  wholesale:
    "bg-status-wholesale-bg text-status-wholesale-text border-status-wholesale-border/60 dark:border-status-wholesale-border",
  neutral:
    "bg-surface-muted text-ink-muted border-border",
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
  const resolved = status ? STATUS_MAP[status.toUpperCase()] : undefined;
  const activeVariant = variant || resolved?.variant || "neutral";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight transition-colors",
        VARIANT_CLASSES[activeVariant],
        className
      )}
    >
      {withDot && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOT_CLASSES[activeVariant])}
          aria-hidden="true"
        />
      )}
      <span>{children ?? resolved?.labelEn ?? status}</span>
    </span>
  );
}

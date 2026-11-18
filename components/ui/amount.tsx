"use client";

import * as React from "react";
import { formatNPR, round2 } from "@/lib/format";
import { NprFlow } from "@/components/number-flow";
import { cn } from "@/lib/utils";

export type AmountSize = "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
export type AmountColor =
  | "default"
  | "brand"
  | "success"
  | "danger"
  | "warning"
  | "muted"
  | "accent";

export interface AmountProps extends React.HTMLAttributes<HTMLSpanElement> {
  value: number;
  size?: AmountSize;
  color?: AmountColor;
  weight?: "normal" | "medium" | "semibold" | "bold";
  animated?: boolean;
  prefix?: string;
  showSign?: boolean;
}

const SIZE_CLASSES: Record<AmountSize, string> = {
  xs: "text-xs",
  sm: "text-xs sm:text-sm",
  md: "text-sm",
  lg: "text-base",
  xl: "text-xl sm:text-2xl",
  "2xl": "text-2xl sm:text-[28px]",
};

const COLOR_CLASSES: Record<AmountColor, string> = {
  default: "text-ink",
  brand: "text-brand-ink",
  success: "text-status-success-text",
  danger: "text-status-danger-text",
  warning: "text-status-warning-text",
  muted: "text-ink-muted",
  accent: "text-accent-foreground",
};

const WEIGHT_CLASSES = {
  normal: "font-normal",
  medium: "font-medium",
  semibold: "font-semibold",
  bold: "font-bold",
};

/**
 * Standardized Amount component
 * Ensures uniform typography, formatting, weight and color for all currency values across the app.
 */
export function Amount({
  value,
  size = "md",
  color = "default",
  weight = "bold",
  animated = false,
  prefix,
  showSign = false,
  className,
  ...props
}: AmountProps) {
  const rounded = round2(value);
  const sign = showSign && rounded > 0 ? "+" : "";

  return (
    <span
      className={cn(
        "inline-flex items-baseline tabular-nums tracking-tight whitespace-nowrap",
        SIZE_CLASSES[size],
        COLOR_CLASSES[color],
        WEIGHT_CLASSES[weight],
        className
      )}
      {...props}
    >
      {animated ? (
        <NprFlow value={rounded} />
      ) : prefix !== undefined ? (
        `${sign}${prefix}${Math.abs(rounded).toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      ) : (
        `${sign}${formatNPR(rounded)}`
      )}
    </span>
  );
}

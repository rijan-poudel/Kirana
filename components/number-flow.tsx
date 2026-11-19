"use client";

import { round2 } from "@/lib/format";
import { cn } from "@/lib/utils";

const money = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});
const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

type FlowProps = {
  value: number;
  className?: string;
  /** Retained for callers; values now update immediately without motion. */
  willChange?: boolean;
};

/** Financial values must be correct on first paint and steady during entry. */
export function NprFlow({ value, className }: FlowProps) {
  return <span className={cn("tabular-nums", className)}>Rs. {money.format(round2(value))}</span>;
}

export function QtyFlow({ value, className }: FlowProps) {
  return <span className={cn("tabular-nums", className)}>{quantity.format(round2(value))}</span>;
}

/** Keep existing report callers while rendering the real total from the server. */
export function CountUpNpr(props: FlowProps & { start?: number; trend?: 1 | -1 | 0 }) {
  return <NprFlow value={props.value} className={props.className} />;
}

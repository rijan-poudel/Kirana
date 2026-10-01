"use client";

import * as React from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

/* ── Chip — the one filter/category pill ───────────────────────────────────
   aria-pressed toggle used for category rails, status filters and view
   options. Inactive chips are paper-white with the shop's thick border;
   pressed chips fill with brand green. `tone="danger"` keeps a filter
   legible when it means "something needs attention" (e.g. Overdue). */
const chipVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-semibold transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      pressed: {
        true: "border-eager-green bg-eager-green text-white hover:bg-eager-green/90",
        false:
          "border-border bg-white text-foreground/80 hover:border-eager-green/40 hover:bg-storybook-green/40 hover:text-foreground",
      },
      tone: {
        brand: "",
        danger: "",
      },
      size: {
        sm: "h-7 px-2.5 text-xs coarse:h-9",
        md: "h-8 px-3 text-xs coarse:h-10",
        lg: "h-10 px-4 text-sm coarse:h-11",
      },
    },
    compoundVariants: [
      {
        tone: "danger",
        pressed: false,
        class: "border-red-200 bg-white text-red-600 hover:border-red-300 hover:bg-red-50",
      },
      {
        tone: "danger",
        pressed: true,
        class: "border-destructive bg-destructive text-white hover:bg-destructive/90",
      },
    ],
    defaultVariants: {
      pressed: false,
      tone: "brand",
      size: "md",
    },
  },
);

function Chip({
  className,
  pressed,
  tone,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof chipVariants>) {
  return (
    <ButtonPrimitive
      data-slot="chip"
      aria-pressed={pressed ?? false}
      className={cn(chipVariants({ pressed, tone, size }), className)}
      {...props}
    />
  );
}

/* ── Segmented — the one radio-group control ───────────────────────────────
   A muted track holding mutually-exclusive options (role=radiogroup).
   Used for mode switches (Retail/Both/Wholesale, None/Rs/% discounts,
   Existing/New customer) — anywhere one choice out of 2–4 is picked. */
function Segmented({
  className,
  "aria-label": ariaLabel,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-slot="segmented"
      className={cn(
        "inline-flex items-stretch gap-0.5 rounded-lg border border-border bg-muted/50 p-0.5",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function SegmentedItem({
  checked,
  className,
  ...props
}: ButtonPrimitive.Props & { checked?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="segmented-item"
      role="radio"
      aria-checked={checked}
      className={cn(
        "inline-flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/30 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 coarse:min-h-10 [&_svg]:size-4 [&_svg]:shrink-0",
        checked
          ? "bg-eager-green text-white"
          : "text-pencil-gray hover:bg-white hover:text-charcoal",
        className,
      )}
      {...props}
    />
  );
}

export { Chip, Segmented, SegmentedItem };

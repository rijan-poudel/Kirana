"use client";

import * as React from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { pillControl, pillTrack, pressFeedback } from "@/lib/pill-styles";
import { cn } from "@/lib/utils";

/* ── Chip — the one filter/category pill ───────────────────────────────────
   aria-pressed toggle used for category rails, status filters and view
   options. Inactive chips are surface-white with the crisp border;
   pressed chips fill with brand deep green. `tone="danger"` keeps a filter
   legible when it means "something needs attention" (e.g. Overdue). */
const chipVariants = cva(
  [pillControl, pressFeedback, "inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0"],
  {
    variants: {
      pressed: {
        true: "border-transparent bg-brand text-brand-foreground shadow-xs",
        false:
          "border-border bg-surface text-ink-muted hover:border-brand/40 hover:bg-surface-muted hover:text-ink",
      },
      tone: {
        brand: "",
        accent: "",
        danger: "",
      },
    },
    compoundVariants: [
      {
        tone: "accent",
        pressed: true,
        class: "border-transparent bg-accent text-accent-foreground shadow-xs",
      },
      {
        tone: "danger",
        pressed: false,
        class: "border-status-danger-border bg-surface text-status-danger-text hover:bg-status-danger-bg/40",
      },
      {
        tone: "danger",
        pressed: true,
        class: "border-transparent bg-status-danger-text text-white hover:bg-red-700",
      },
    ],
    defaultVariants: {
      pressed: false,
      tone: "brand",
    },
  },
);

function Chip({
  className,
  pressed,
  tone,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof chipVariants>) {
  return (
    <ButtonPrimitive
      data-slot="chip"
      aria-pressed={pressed ?? false}
      className={cn(chipVariants({ pressed, tone }), className)}
      {...props}
    />
  );
}

/* ── Segmented — radio-group pill switch ───────────────────────────────────
   A muted rounded-full track holding mutually-exclusive options. */
function Segmented({
  className,
  "aria-label": ariaLabel,
  onKeyDown,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-slot="segmented"
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;
        const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
        const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
        if (!forward && !back && event.key !== "Home" && event.key !== "End") return;
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(
          'button[data-slot="segmented-item"]:not(:disabled):not([aria-disabled="true"])',
        ));
        const current = buttons.indexOf(event.target as HTMLButtonElement);
        if (current === -1) return;
        event.preventDefault();
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 :
          (current + (forward ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next].focus();
        buttons[next].click();
      }}
      className={cn(
        "inline-flex flex-wrap items-stretch",
        pillTrack,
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
      aria-checked={checked ?? false}
      tabIndex={checked ? 0 : -1}
      className={cn(
        "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0",
        pillControl,
        pressFeedback,
        checked
          ? "bg-brand text-brand-foreground shadow-xs"
          : "text-ink-muted hover:bg-surface hover:text-ink",
        className,
      )}
      {...props}
    />
  );
}

export { Chip, Segmented, SegmentedItem };

"use client"

import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { pillBadge, statusPillColors } from "@/lib/pill-styles"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  [pillBadge, "group/badge w-fit justify-center overflow-hidden border-transparent whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&>svg]:pointer-events-none [&>svg]:size-3!"],
  {
    variants: {
      variant: {
        default: "bg-brand text-brand-foreground border-transparent shadow-2xs",
        accent: "bg-accent text-accent-foreground font-bold border-transparent",
        secondary: "bg-surface-muted text-ink border-border",
        destructive: statusPillColors.danger,
        outline: "border-border bg-surface text-ink",
        ghost: "hover:bg-brand-soft hover:text-ink",
        success: statusPillColors.success,
        warning: statusPillColors.warning,
        info: statusPillColors.info,
        muted: statusPillColors.neutral,
        wholesale: statusPillColors.wholesale,
        wholesaleSolid: "bg-status-wholesale-text text-on-status border-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    // Forwarded, not dropped: the props type advertises `render`, so a caller
    // asking for a badge on an <a> or a <button> used to get a <span> back.
    render,
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
  })
}

export { Badge, badgeVariants }

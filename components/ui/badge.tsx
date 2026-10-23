"use client"

import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5.5 w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-brand text-brand-foreground border-transparent shadow-2xs",
        accent: "bg-accent text-accent-foreground font-bold border-transparent",
        secondary: "bg-surface-muted text-ink border-border",
        destructive: "bg-status-danger-bg text-status-danger-text border-status-danger-border",
        outline: "border-border bg-surface text-ink",
        ghost: "hover:bg-surface-muted hover:text-ink",
        success: "bg-status-success-bg text-status-success-text border-status-success-border",
        warning: "bg-status-warning-bg text-status-warning-text border-status-warning-border",
        info: "bg-status-info-bg text-status-info-text border-status-info-border",
        muted: "bg-surface-muted text-ink-muted border-border",
        wholesale: "bg-status-wholesale-bg text-status-wholesale-text border-status-wholesale-border",
        wholesaleSolid: "bg-indigo-600 text-white border-transparent",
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

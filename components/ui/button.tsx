import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { pressFeedback } from "@/lib/pill-styles"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  [pressFeedback, "group/button inline-flex shrink-0 items-center justify-center rounded-full border bg-clip-padding text-sm font-semibold whitespace-nowrap outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer"],
  {
    variants: {
      variant: {
        /* Primary CTA: Dark brand green pill with white text + optional lime badge */
        default:
          "border-transparent bg-brand text-brand-foreground shadow-xs hover:bg-brand-hover hover:shadow-sm",
        /* Accent CTA: Lime pill with dark-green text */
        accent:
          "border-transparent bg-accent text-accent-foreground shadow-xs hover:bg-accent-hover hover:shadow-sm font-bold",
        /* Secondary: Soft gray pill */
        secondary:
          "border-transparent bg-surface-muted text-ink hover:bg-border/70",
        /* Outline: Crisp bordered pill */
        outline:
          "border-border bg-surface text-ink hover:border-brand/40 hover:bg-surface-muted aria-expanded:bg-surface-muted",
        /* Dark ink CTA: Kept for specific intense moments */
        dark:
          "border-transparent bg-ink text-surface hover:bg-ink/90",
        /* Wholesale mode CTA: Royal indigo pill */
        wholesale:
          "border-status-wholesale-border bg-status-wholesale-bg text-status-wholesale-text hover:bg-status-wholesale-bg/80",
        ghost:
          "border-transparent text-ink hover:bg-surface-muted aria-expanded:bg-surface-muted",
        destructive:
          "border-status-danger-border bg-status-danger-bg text-status-danger-text hover:bg-status-danger-bg/80 focus-visible:border-status-danger-text/40 focus-visible:ring-status-danger-text/20",
        "destructive-solid":
          "border-transparent bg-status-danger-text text-white hover:bg-red-700",
        link:
          "border-transparent text-brand-ink underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-10 gap-2 px-4 text-sm font-semibold coarse:min-h-11",
        xs:
          "h-7 gap-1.5 px-2.5 text-xs font-semibold [&_svg:not([class*='size-'])]:size-3 coarse:min-h-9",
        sm:
          "h-8 gap-1.5 px-3 text-xs font-semibold [&_svg:not([class*='size-'])]:size-3.5 coarse:min-h-10",
        lg:
          "h-11 gap-2.5 px-5 text-sm font-bold coarse:min-h-12",
        xl:
          "h-12 gap-3 px-6 text-base font-bold coarse:min-h-14",
        icon:
          "size-9 rounded-full coarse:size-11",
        "icon-xs":
          "size-7 rounded-full [&_svg:not([class*='size-'])]:size-3 coarse:size-9",
        "icon-sm":
          "size-8 rounded-full [&_svg:not([class*='size-'])]:size-3.5 coarse:size-10",
        "icon-lg":
          "size-10 rounded-full coarse:size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }

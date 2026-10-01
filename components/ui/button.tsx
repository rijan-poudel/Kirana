import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border bg-clip-padding text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-eager-green bg-eager-green text-white hover:bg-eager-green/90",
        /* Dark ink CTA — the "money moment" (Checkout). Spared for one per view. */
        dark: "border-night-ink bg-night-ink text-white hover:bg-night-ink/90",
        /* Wholesale mode CTA — same shape, royal indigo. */
        wholesale:
          "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700",
        outline:
          "border-border bg-white text-foreground hover:border-eager-green/40 hover:bg-storybook-green/40 aria-expanded:bg-storybook-green/40 aria-expanded:text-foreground",
        secondary:
          "border-transparent bg-storybook-green text-charcoal hover:bg-storybook-green/70",
        ghost:
          "border-transparent hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "border-destructive/20 bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        /* Solid danger — reserved for confirmations that really delete money/data. */
        "destructive-solid":
          "border-destructive bg-destructive text-white hover:bg-destructive/90",
        link: "border-transparent text-spark-blue underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 coarse:min-h-11",
        xs: "h-7 gap-1 rounded-md px-2 text-xs in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3 coarse:min-h-9",
        sm: "h-8 gap-1 rounded-lg px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5 coarse:min-h-10",
        lg: "h-11 gap-1.5 px-4 text-base has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3 coarse:min-h-12",
        icon: "size-9 coarse:size-11",
        "icon-xs":
          "size-7 rounded-md in-data-[slot=button-group]:rounded-md [&_svg:not([class*='size-'])]:size-3 coarse:size-9",
        "icon-sm":
          "size-8 rounded-lg in-data-[slot=button-group]:rounded-md coarse:size-10",
        "icon-lg": "size-10 coarse:size-11",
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

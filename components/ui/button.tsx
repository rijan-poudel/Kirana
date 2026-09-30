import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-xl border-2 border-transparent bg-clip-padding text-sm font-bold whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-eager-green text-white border-eager-green hover:bg-eager-green/90 shadow-[0_3px_0_0_#065f46] active:shadow-none active:translate-y-[2px]",
        /* Dark ink CTA — the "money moment" (Checkout). Spared for one per view. */
        dark: "bg-night-ink text-white border-night-ink hover:bg-night-ink/90 shadow-[0_3px_0_0_#000226] active:shadow-none active:translate-y-[2px]",
        /* Wholesale mode CTA — same shape as primary, royal indigo. */
        wholesale:
          "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700 shadow-[0_3px_0_0_#3730a3] active:shadow-none active:translate-y-[2px]",
        outline:
          "border-faded-gray bg-white text-charcoal hover:bg-storybook-green/40 hover:border-eager-green/50 aria-expanded:bg-storybook-green aria-expanded:text-charcoal",
        secondary:
          "bg-storybook-green text-charcoal border-storybook-green hover:bg-storybook-green/80",
        ghost:
          "hover:bg-storybook-green/40 hover:text-charcoal aria-expanded:bg-storybook-green aria-expanded:text-charcoal",
        destructive:
          "bg-destructive/10 text-destructive border-destructive/20 hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        /* Solid danger — reserved for confirmations that really delete money/data. */
        "destructive-solid":
          "bg-destructive text-white border-destructive hover:bg-destructive/90 shadow-[0_3px_0_0_#991b1b] active:shadow-none active:translate-y-[2px]",
        link: "text-spark-blue underline-offset-4 hover:underline border-transparent",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        xs: "h-7 gap-1 rounded-lg px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1 rounded-xl px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-1.5 px-4 text-base has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        icon: "size-9",
        "icon-xs":
          "size-7 rounded-lg in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-8 rounded-xl in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-10",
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

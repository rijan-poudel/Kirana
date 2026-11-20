import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-control border border-control-border bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-ink placeholder:text-ink-muted hover:border-brand/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-50 aria-invalid:border-status-danger-border aria-invalid:ring-2 aria-invalid:ring-status-danger-border/20 md:text-sm coarse:h-11",
        className
      )}
      {...props}
    />
  )
}

export { Input }

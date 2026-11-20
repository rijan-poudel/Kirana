import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Native mobile pickers with the same theme, focus and touch treatment as Input. */
export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "native-select h-10 min-w-0 rounded-control border border-control-border bg-surface py-2 pl-3 pr-9 text-sm font-medium text-ink outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-50 aria-invalid:border-status-danger-border coarse:min-h-11",
        className,
      )}
      {...props}
    />
  );
}

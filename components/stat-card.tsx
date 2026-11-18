import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatCardVariant =
  | "default"
  | "brand"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "wholesale";

const iconTone: Record<StatCardVariant, string> = {
  default: "text-ink-muted", brand: "text-brand-ink", success: "text-success",
  warning: "text-warning", danger: "text-danger", info: "text-info", wholesale: "text-ink-muted",
};

export function StatCard({
  label,
  value,
  subtitle,
  icon: Icon,
  variant = "default",
  trend,
  actions,
  className,
  onClick,
}: {
  label: string;
  value: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  variant?: StatCardVariant;
  trend?: {
    value: string;
    direction: "up" | "down" | "neutral";
  };
  actions?: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={cn(
        "relative flex min-w-0 flex-col justify-between rounded-2xl bg-surface-muted p-4",
        onClick && "cursor-pointer hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <p className="text-sm font-medium text-ink-muted">
            {label}
          </p>
          <div className="text-xl font-semibold tracking-tight tabular-nums text-ink sm:text-2xl">
            {value}
          </div>
        </div>

        {Icon && (
          <Icon aria-hidden="true" className={cn("size-5 shrink-0", iconTone[variant])} />
        )}
      </div>

      {(subtitle || trend || actions) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            {trend && (
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold",
                  trend.direction === "up" && "bg-status-success-bg text-status-success-text",
                  trend.direction === "down" && "bg-status-danger-bg text-status-danger-text",
                  trend.direction === "neutral" && "bg-surface-muted text-ink-muted"
                )}
              >
                {trend.direction === "up" && "↑"}
                {trend.direction === "down" && "↓"} {trend.value}
              </span>
            )}
            {subtitle && <span>{subtitle}</span>}
          </div>
          {actions && <div>{actions}</div>}
        </div>
      )}
    </div>
  );
}

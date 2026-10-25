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

const VARIANT_STYLES: Record<
  StatCardVariant,
  {
    bg: string;
    border: string;
    iconBg: string;
    iconText: string;
    valueText: string;
  }
> = {
  default: {
    bg: "bg-surface",
    border: "border-border",
    iconBg: "bg-surface-muted text-ink-muted",
    iconText: "text-ink-muted",
    valueText: "text-ink",
  },
  brand: {
    bg: "bg-brand-soft/40 dark:bg-brand-soft/20",
    border: "border-brand/20",
    iconBg: "bg-brand text-accent",
    iconText: "text-accent",
    valueText: "text-ink dark:text-ink",
  },
  success: {
    bg: "bg-status-success-bg/40 dark:bg-status-success-bg/25",
    border: "border-status-success-border/60",
    iconBg: "bg-status-success-bg text-status-success-text",
    iconText: "text-status-success-text",
    valueText: "text-status-success-text",
  },
  warning: {
    bg: "bg-status-warning-bg/40 dark:bg-status-warning-bg/25",
    border: "border-status-warning-border/60",
    iconBg: "bg-status-warning-bg text-status-warning-text",
    iconText: "text-status-warning-text",
    valueText: "text-status-warning-text",
  },
  danger: {
    bg: "bg-status-danger-bg/40 dark:bg-status-danger-bg/25",
    border: "border-status-danger-border/60",
    iconBg: "bg-status-danger-bg text-status-danger-text",
    iconText: "text-status-danger-text",
    valueText: "text-status-danger-text",
  },
  info: {
    bg: "bg-status-info-bg/40 dark:bg-status-info-bg/25",
    border: "border-status-info-border/60",
    iconBg: "bg-status-info-bg text-status-info-text",
    iconText: "text-status-info-text",
    valueText: "text-status-info-text",
  },
  wholesale: {
    bg: "bg-status-wholesale-bg/40 dark:bg-status-wholesale-bg/25",
    border: "border-status-wholesale-border/60",
    iconBg: "bg-status-wholesale-bg text-status-wholesale-text",
    iconText: "text-status-wholesale-text",
    valueText: "text-status-wholesale-text",
  },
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
  const styles = VARIANT_STYLES[variant];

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
        "group relative flex flex-col justify-between rounded-[22px] border p-4.5 sm:p-5 transition-all duration-150 hover:shadow-xs",
        onClick && "cursor-pointer select-none active:scale-[0.99]",
        styles.bg,
        styles.border,
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase truncate">
            {label}
          </p>
          <div className={cn("text-xl sm:text-2xl font-bold tracking-tight whitespace-nowrap truncate", styles.valueText)}>
            {value}
          </div>
        </div>

        {Icon && (
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-xs transition-transform duration-150 group-hover:scale-105",
              styles.iconBg
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      {(subtitle || trend || actions) && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/40 pt-2.5 text-xs text-ink-muted">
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

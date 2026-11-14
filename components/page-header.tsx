import type { ReactNode } from "react";

/**
 * Standard Page Header (v2)
 *
 * Implements the new design language:
 * - Geometric typography (24-28px page title, 14-15px subtitle)
 * - Soft brand icon tile
 * - Rounded pill action buttons container
 * - Secondary filter / tab row slot
 */
export function PageHeader({
  title,
  subtitle,
  icon,
  actions,
  filter,
}: {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  filter?: ReactNode;
}) {
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          {icon && (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-ink dark:bg-brand-soft/30 dark:text-accent shadow-xs">
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 text-sm font-medium text-ink-muted">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2.5">
            {actions}
          </div>
        )}
      </div>
      {filter && <div className="mt-4">{filter}</div>}
    </header>
  );
}

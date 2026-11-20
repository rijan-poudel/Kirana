import type { ReactNode } from "react";
import { InfoTip } from "@/components/ui/info-tip";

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
            <span aria-hidden="true" className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-brand-ink sm:flex">
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
              {subtitle && <InfoTip label={`About ${title}`}>{subtitle}</InfoTip>}
            </div>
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

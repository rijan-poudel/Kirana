import type { ReactNode } from "react";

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
    <header className="surface-card mb-4 px-4 py-4 sm:mb-5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-[min(100%,24rem)] items-center gap-3">
          {icon && (
            <span aria-hidden="true" className="hidden size-11 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-ink sm:flex">
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-[28px]">{title}</h1>
            {subtitle && <div className="mt-1 max-w-prose text-sm leading-relaxed text-ink-muted">{subtitle}</div>}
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

import type { ReactNode } from "react";

/**
 * The one heading block for every screen: a brand-tinted icon tile, the
 * screen title, supporting context, and room for actions on the right.
 * Pass `filter` for the search/filter row that sits under the title line —
 * the composition stays free per page, the rhythm stays the same.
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
    <header className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {icon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary ring-1 ring-primary/20 ring-inset">
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="font-heading text-xl font-extrabold tracking-tight text-foreground md:text-2xl">
              {title}
            </h1>
            {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {filter && <div className="mt-3.5">{filter}</div>}
    </header>
  );
}

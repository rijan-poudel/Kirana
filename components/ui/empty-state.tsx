import type { ReactNode } from "react";
import { cn } from "cn";

/* The one empty-state treatment (modeled on the Bills screen's): a dashed
   "shelf waiting to be filled" card with a brand-tinted icon tile, a bold
   verdict, one supporting sentence and the actions that get you out of it. */
export function EmptyState({
  icon,
  title,
  description,
  children,
  className,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-10 text-center",
        className,
      )}
    >
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-ink">
        {icon}
      </span>
      <div className="min-w-0 max-w-md [overflow-wrap:anywhere]">
        <p className="text-lg font-semibold">{title}</p>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {children && <div className="flex max-w-full flex-wrap justify-center gap-2 [&_button]:max-w-full [&_button]:whitespace-normal [&_a]:max-w-full [&_a]:whitespace-normal">{children}</div>}
    </div>
  );
}

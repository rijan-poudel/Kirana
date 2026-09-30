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
        "flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-border bg-card px-6 py-12 text-center",
        className,
      )}
    >
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-storybook-green to-accent text-eager-green">
        {icon}
      </span>
      <div className="max-w-md">
        <p className="text-lg font-extrabold">{title}</p>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

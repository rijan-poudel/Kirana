import type { ReactNode } from "react";

/** Shared, theme-aware recovery screen for missing routes and load failures. */
export function PageRecovery({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="surface-card mx-auto flex max-w-md flex-col items-center px-5 py-12 text-center sm:mt-8">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-2xl bg-status-warning-bg text-status-warning-text"
      >
        {icon}
      </span>
      <h1 className="mt-4 font-heading text-2xl font-bold tracking-tight text-ink">
        {title}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        {description}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>
    </section>
  );
}

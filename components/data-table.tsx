"use client";

import { useHorizontalWheel } from "@/hooks/use-horizontal-wheel";
import * as React from "react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";

export interface Column<T> {
  header: React.ReactNode;
  cell: (row: T, index: number) => React.ReactNode;
  className?: string;
  headerClassName?: string;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  caption,
  emptyTitle = "No records found",
  emptyDescription = "There are no entries to display for this view.",
  emptyIcon,
  emptyAction,
  className,
}: {
  data: T[];
  columns: Column<T>[];
  keyExtractor: (row: T, index: number) => string | number;
  caption?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: React.ReactNode;
  emptyAction?: React.ReactNode;
  className?: string;
}) {
  const scrollRef = useHorizontalWheel(data.length > 0);
  if (data.length === 0) {
    return (
      <div className="surface-card">
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
        >
          {emptyAction}
        </EmptyState>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      role="region"
      aria-label={caption ?? "Data table"}
      className={cn(
        "surface-card relative w-full overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      <table className="w-full text-left text-sm tabular-nums border-collapse">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="sticky top-0 z-10 border-b border-border bg-surface-muted text-xs text-ink-muted">
          <tr>
            {columns.map((col, idx) => (
              <th
                key={idx}
                scope="col"
                className={cn("px-4 py-3 sm:px-5 font-semibold", col.headerClassName ?? col.className)}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {data.map((row, rowIdx) => (
            <tr
              key={keyExtractor(row, rowIdx)}
              className="group transition-colors duration-150 hover:bg-brand-soft"
            >
              {columns.map((col, colIdx) => (
                <td
                  key={colIdx}
                  className={cn("px-4 py-3.5 sm:px-5 text-ink align-middle", col.className)}
                >
                  {col.cell(row, rowIdx)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

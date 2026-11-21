"use client";

import { Fragment, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export interface RowActionItem {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  variant?: "default" | "destructive";
  disabled?: boolean;
}

export function RowActionsMenu({
  actions,
  children,
  align = "end",
  label = "Row actions",
  className,
}: {
  actions?: RowActionItem[];
  children?: ReactNode;
  align?: "start" | "end" | "center";
  label?: string;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex h-8 w-8 coarse:h-11 coarse:w-11 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
        aria-label={label}
      >
        <MoreVertical className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="w-56 max-w-[calc(100vw-2rem)] rounded-2xl border-border bg-surface p-1.5 shadow-lg"
      >
        {actions
          ? actions.map((action, idx) => (
            <Fragment key={idx}>
              {action.variant === "destructive" && idx > 0 && actions[idx - 1].variant !== "destructive" && <DropdownMenuSeparator />}
              <DropdownMenuItem
                variant={action.variant}
                disabled={action.disabled}
                onClick={action.onClick}
                className={cn(
                  "flex cursor-pointer items-center gap-2 min-h-10 whitespace-normal rounded-xl px-3 py-2 coarse:min-h-11 text-sm font-semibold transition-colors",
                  action.variant === "destructive"
                    ? "text-status-danger-text hover:bg-status-danger-bg/40 focus:bg-status-danger-bg/40"
                    : "text-ink hover:bg-brand-soft focus:bg-brand-soft"
                )}
              >
                {action.icon && (
                  <action.icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      action.variant === "destructive" ? "text-status-danger-text" : "text-ink-muted"
                    )}
                  />
                )}
                <span className="min-w-0 break-words">{action.label}</span>
              </DropdownMenuItem>
            </Fragment>
            ))
          : children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";

import type { ReactNode } from "react";
import { MoreVertical } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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
          "flex h-8 w-8 coarse:h-11 coarse:w-11 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition-all hover:border-brand/40 hover:bg-surface-muted hover:text-ink active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
        aria-label={label}
      >
        <MoreVertical className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="w-44 rounded-2xl border-border bg-surface p-1.5 shadow-lg"
      >
        {actions
          ? actions.map((action, idx) => (
              <DropdownMenuItem
                key={idx}
                disabled={action.disabled}
                onClick={action.onClick}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 coarse:min-h-11 text-xs font-semibold transition-colors",
                  action.variant === "destructive"
                    ? "text-status-danger-text hover:bg-status-danger-bg/40 focus:bg-status-danger-bg/40"
                    : "text-ink hover:bg-surface-muted focus:bg-surface-muted"
                )}
              >
                {action.icon && (
                  <action.icon
                    className={cn(
                      "h-3.5 w-3.5",
                      action.variant === "destructive" ? "text-status-danger-text" : "text-ink-muted"
                    )}
                  />
                )}
                <span>{action.label}</span>
              </DropdownMenuItem>
            ))
          : children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

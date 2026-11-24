"use client";

import { useRef, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { useLanguage } from "@/components/language";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ListSearch({ value, onValueChange, label, placeholder, inputRef, type = "text", clearLabel, className }: {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  placeholder: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  type?: "text" | "search";
  clearLabel?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const localRef = useRef<HTMLInputElement>(null);
  const target = inputRef ?? localRef;
  function clear() {
    onValueChange("");
    target.current?.focus({ preventScroll: true });
  }
  return <div className={cn("relative min-w-0 w-full", className)}>
    <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
    <Input
      ref={target}
      type={type}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && value && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          clear();
        }
      }}
      aria-label={label}
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      enterKeyHint="search"
      className="h-12 pl-10 pr-12 text-base font-normal coarse:h-12 [&::-webkit-search-cancel-button]:appearance-none"
    />
    {value && <Button type="button" variant="ghost" size="icon" onClick={clear} aria-label={clearLabel ?? t("Clear search", "खोजी खाली गर्नुहोस्")} className="absolute right-0.5 top-1/2 size-11 -translate-y-1/2 text-ink-muted hover:text-ink">
      <X aria-hidden="true" className="size-4" />
    </Button>}
  </div>;
}

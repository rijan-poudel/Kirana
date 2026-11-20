"use client";

import { useState, type AriaAttributes } from "react";
import { useLanguage } from "@/components/language";
import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";

export function ChoiceInput({ id, value, onChange, options, label, placeholder, disabled, matchesOption, autoFocus, "aria-describedby": describedBy, "aria-invalid": invalid }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  matchesOption?: (option: string, term: string) => boolean;
  autoFocus?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
}) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const term = value.trim().toLowerCase();
  const exact = options.find((option) => option.toLowerCase() === term);
  const matches = options.filter((option) => !editing || option.toLowerCase().includes(term) || matchesOption?.(option, term));
  const create = Boolean(term && !exact);
  if (editing && exact) {
    matches.splice(matches.indexOf(exact), 1);
    matches.unshift(exact);
  }
  const items = [...matches, ...(create ? [value.trim()] : [])];

  return (
    <Combobox.Root<string> items={items} filter={null} autoHighlight disabled={disabled}
      inputValue={value} onInputValueChange={(next, details) => {
        if (details.reason === "input-change") {
          setEditing(true);
          onChange(next);
        }
      }}
      onOpenChange={(open) => { if (!open) setEditing(false); }}
      onValueChange={(next) => {
        if (!next) return;
        onChange(next);
        const input = document.getElementById(id);
        const nextField = input?.closest("form")?.querySelector<HTMLElement>(`[data-after-choice="${id}"]`);
        if (input && nextField) requestAnimationFrame(() => {
          // A cashier may have already moved to another field before this
          // frame runs. Never pull their typing back into the pack size.
          if (input.isConnected && nextField.isConnected && document.activeElement === input) nextField.focus();
        });
      }}
    >
      <Combobox.InputGroup className="relative">
        <Combobox.Input id={id} aria-label={label} aria-describedby={describedBy} aria-invalid={invalid} placeholder={placeholder} autoFocus={autoFocus} onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing || event.currentTarget.getAttribute("aria-expanded") === "true") return;
          const nextField = event.currentTarget.closest("form")?.querySelector<HTMLElement>(`[data-after-choice="${id}"]`);
          if (nextField && exact) {
            event.preventDefault();
            if (!event.repeat) nextField.focus();
          }
        }} render={<Input className="pr-10" />} />
        <Combobox.Trigger tabIndex={-1} aria-label={label ? t(`Show ${label.toLowerCase()} options`, `${label} का विकल्पहरू`) : t("Show options", "विकल्प देखाउनुहोस्")} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink-muted">
          <ChevronDown size={16} />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={5} className="z-[60] w-(--anchor-width)">
          <Combobox.Popup className="max-h-[min(15rem,var(--available-height))] overflow-auto rounded-card border border-border bg-surface p-1 text-sm shadow-lg">
            <Combobox.List>
              {(item: string) => (
                <Combobox.Item key={item} value={item} className="cursor-default min-h-10 rounded-lg px-3 py-2 text-ink coarse:min-h-11 data-highlighted:bg-accent data-highlighted:text-accent-foreground">
                  {create && item === value.trim() ? t(`Use “${item}”`, `“${item}” प्रयोग गर्नुहोस्`) : item}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

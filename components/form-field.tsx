import { Children, cloneElement, isValidElement, type AriaAttributes, type ReactNode } from "react";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";

/**
 * Shared form-field wrapper on the shadcn Field primitives: label on top, the
 * control below, and exactly one helper line underneath — a helpful description
 * or, when the field is invalid, a readable error in place of it.
 */
export function FormField({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label?: ReactNode;
  htmlFor?: string;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const messageId = htmlFor && (error || hint) ? `${htmlFor}-message` : undefined;
  const controls = Children.map(children, (child) => {
    if (!messageId || !isValidElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: AriaAttributes["aria-invalid"] }>(child) || child.props.id !== htmlFor) return child;
    const descriptions = new Set(child.props["aria-describedby"]?.match(/\S+/g));
    descriptions.add(messageId);
    return cloneElement(child, {
      "aria-describedby": [...descriptions].join(" "),
      "aria-invalid": error ? true : child.props["aria-invalid"],
    });
  });
  return (
    <Field className={className}>
      {label && (htmlFor ? <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel> : <FieldTitle>{label}</FieldTitle>)}
      <FieldContent>
        {controls}
        {error ? <FieldError id={messageId}>{error}</FieldError> : hint ? <FieldDescription id={messageId}>{hint}</FieldDescription> : null}
      </FieldContent>
    </Field>
  );
}

/** "abc" or "1.5.2" → false; "0", "2.5", "1e3" → true. */
export function isValidNumber(raw: string): boolean {
  const value = Number(raw);
  return raw.trim() !== "" && Number.isFinite(value);
}

/** Parse a field the shop expects as a plain decimal number. Errors are human-readable. */
export function parseInputNumber(raw: string): { value: number } | { error: string } {
  const value = Number(raw);
  if (raw.trim() === "") return { error: "Enter a value." };
  if (!Number.isFinite(value)) return { error: "Enter a valid number (e.g. 12.5)." };
  return { value };
}

/** A number that must also be ≥ 0 (quantities, stock, prices). */
export function parseOptionalNumber(raw: string): { value: number | null } | { error: string } {
  if (raw.trim() === "") return { value: null };
  const parsed = parseInputNumber(raw);
  if ("error" in parsed) return parsed;
  if (parsed.value < 0) return { error: "Cannot be negative." };
  return { value: parsed.value };
}

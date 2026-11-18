/** Validate the structural types the form's initial values actually describe.
 * Null and empty arrays cannot describe their optional values or item schema;
 * callers still perform their normal domain validation before saving. */
function matchesShape(value: unknown, initial: unknown): boolean {
  if (initial == null) return true;
  if (Array.isArray(initial)) {
    return Array.isArray(value) && (initial.length === 0 ||
      value.every((item) => initial.some((example) => matchesShape(item, example))));
  }
  if (typeof initial === "object") {
    return value !== null && typeof value === "object" && !Array.isArray(value) &&
      Object.entries(initial).every(([key, example]) => example === undefined ||
        (Object.hasOwn(value, key) && matchesShape((value as Record<string, unknown>)[key], example)));
  }
  return typeof value === typeof initial && (typeof value !== "number" || Number.isFinite(value));
}

export function restoreEntryDraft<T>(raw: string | null, initial: T, onDamage?: () => void): T | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object" && matchesShape(parsed, initial)) return parsed as T;
  } catch { /* Malformed JSON is treated like an incompatible draft. */ }
  onDamage?.();
  return null;
}

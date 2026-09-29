/**
 * Calendar dates — a day on a bill, with no time and no timezone.
 *
 * Kept apart from lib/format's instant formatters on purpose. A purchase bill's
 * date is not a moment: it is the day printed on the paper, and it has to read
 * back identically in the owner's screen, the accountant's CSV and the review
 * dialog that re-saves it. Two rules make that hold:
 *
 *   1. store it at UTC midnight, so `toISOString().slice(0, 10)` returns the day
 *      that was entered. Nepal is UTC+5:45, so local midnight would serialise
 *      back as the previous day and quietly shift the VAT filing period.
 *   2. read it back with the UTC getters, because formatDate() in lib/format
 *      uses the local ones and would undo rule 1.
 *
 * Real instants (a sale's createdAt, a backup's mtime) keep using the local
 * formatters — those are genuinely local and should follow the wall clock.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A `yyyy-mm-dd` string to the UTC-midnight Date to store.
 *
 * Throws rather than returning null for a value that was supplied but cannot be
 * a date, because a mistyped bill date silently dropped or shifted is worse than
 * a message: it lands in the wrong fiscal period on a tax document. An empty
 * value is not an error — the date is simply unknown.
 */
export function parseCalendarDate(value?: string | null): Date | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error(`“${trimmed}” is not a date we can record — use YYYY-MM-DD.`);
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  // Rejects days that do not exist, which Date would otherwise roll over:
  // "2026-02-31" became 2 March and "2026-04-31" became 30 April.
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw new Error(`${trimmed} is not a real calendar date.`);
  }
  return parsed;
}

/** "15 Jun 2026" — the UTC half of the contract, matching parseCalendarDate. */
export function formatCalendarDate(input: string): string {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "2026-06-15" for the CSV cell, straight off the stored value. */
export function calendarDateKey(input: string): string {
  return input.slice(0, 10);
}

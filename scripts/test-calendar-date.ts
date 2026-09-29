/**
 * Deterministic tests for the calendar-date contract and bill numbering. Run
 * with node (v23+ strips types natively):
 *
 *   node scripts/test-calendar-date.ts
 *
 * The date tests are the ones that matter: a purchase bill's date is a day on a
 * tax document, and the shop runs in Nepal (UTC+5:45), where anything stored at
 * local midnight reads back as the previous day. Run this after touching either
 * side of lib/calendar-date.ts.
 */
import assert from "node:assert/strict";
import { calendarDateKey, formatCalendarDate, parseCalendarDate } from "../lib/calendar-date.ts";
import { isBillNoCollision, padBillNo, parseBillNo, receiptLabel } from "../lib/bill-number.ts";

// 1. A bill date survives the round trip that the app actually performs:
//    store it, serialise with toISOString() (app/bills/page.tsx), then read it
//    back for the CSV and for the review dialog's date input.
for (const day of ["2026-06-15", "2026-01-01", "2026-12-31", "2024-02-29"]) {
  const stored = parseCalendarDate(day);
  assert.ok(stored, `${day} should parse`);
  const serialised = (stored as Date).toISOString();
  assert.equal(calendarDateKey(serialised), day, `CSV key for ${day}`);
  assert.equal(formatCalendarDate(serialised).endsWith(day.slice(0, 4)), true);
}

// 2. The displayed day matches the entered one, in Nepal's timezone.
assert.equal(formatCalendarDate(parseCalendarDate("2026-06-15")!.toISOString()), "15 Jun 2026");
assert.equal(formatCalendarDate(parseCalendarDate("2026-01-01")!.toISOString()), "1 Jan 2026");
assert.equal(formatCalendarDate(parseCalendarDate("2026-12-31")!.toISOString()), "31 Dec 2026");

// 3. Days that do not exist are rejected, not rolled over into a neighbouring
//    month — a silent 2026-02-31 -> 2 March filed the bill in the wrong period.
for (const bogus of ["2026-02-31", "2026-04-31", "2026-13-01", "2025-02-29"]) {
  assert.throws(() => parseCalendarDate(bogus), /not a real calendar date/, `should reject ${bogus}`);
}

// 4. Malformed input is rejected too, rather than becoming a NaN Date.
for (const bogus of ["2026-1-5", "15/06/2026", "not-a-date", "2026-06-15T00:00:00Z"]) {
  assert.throws(() => parseCalendarDate(bogus), /not a date we can record/, `should reject ${bogus}`);
}

// 5. An absent date is unknown, not an error.
assert.equal(parseCalendarDate(""), null);
assert.equal(parseCalendarDate(null), null);
assert.equal(parseCalendarDate("   "), null);
assert.equal(parseCalendarDate(undefined), null);

// 6. Bill numbers stay zero-padded and total-ordered as plain text.
assert.equal(padBillNo(1), "00001");
assert.equal(padBillNo(42), "00042");
assert.equal(padBillNo(123456), "123456");
assert.equal(parseBillNo("00042"), 42);
assert.equal(parseBillNo(null), 0);
assert.equal(parseBillNo(""), 0);
assert.equal(parseBillNo("nonsense"), 0);
assert.equal(parseBillNo("0"), 0);

// 7. Only a P2002 naming billNumber counts as a numbering collision; the same
//    error code on a barcode must not be mistaken for one.
assert.equal(isBillNoCollision({ code: "P2002", meta: { target: ["Transaction_billNumber_key"] } }), true);
assert.equal(isBillNoCollision({ code: "P2002", meta: { target: ["Product_barcode_key"] } }), false);
assert.equal(isBillNoCollision({ code: "P2025" }), false);
assert.equal(isBillNoCollision(new Error("boom")), false);
assert.equal(isBillNoCollision(null), false);

// 8. Receipts prefer the real number and fall back to the row id for rows that
//    never had one (khata payments, sales from before numbering existed).
assert.equal(receiptLabel("00007", "clxabc123"), "00007");
assert.equal(receiptLabel(null, "clxabc123"), "LXABC123");
assert.equal(receiptLabel(undefined, "clxabc123"), "LXABC123");
assert.equal(receiptLabel("", "clxabc123"), "LXABC123");

console.log("calendar-date + bill-number: all tests passed");

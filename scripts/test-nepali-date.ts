import assert from "node:assert/strict";
import {
  adToBs,
  toNepaliDigits,
  getStoreCurrentDateHeader,
  bsCalendarSpanMismatches,
  BS_PROVISIONAL_YEARS,
} from "../lib/nepali-date";

console.log("Running Bikram Sambat (BS) date engine tests...");

// Test 1: Devanagari digit conversion
assert.equal(toNepaliDigits("1234567890"), "१२३४५६७८९०");
assert.equal(toNepaliDigits(2083), "२०८३");

// Test 2: Known reference dates
// Baishakh 1, 2083 = 2026-04-14
const newYear2083 = adToBs(new Date("2026-04-14T00:00:00Z"));
assert.ok(newYear2083);
assert.equal(newYear2083.year, 2083);
assert.equal(newYear2083.month, 1);
assert.equal(newYear2083.day, 1);
assert.equal(newYear2083.monthNameNe, "बैशाख");

// October 25, 2026
const oct25 = adToBs(new Date("2026-10-25T12:00:00Z"));
assert.ok(oct25);
assert.equal(oct25.year, 2083);
assert.equal(oct25.month, 7); // Kartik
assert.equal(oct25.day, 8); // 8th Kartik
assert.equal(oct25.monthNameNe, "कात्तिक");
assert.equal(oct25.standardBs, "2083.07.08");

// Test 3: Dual header formatter
const headerNe = getStoreCurrentDateHeader("ne");
assert.ok(headerNe.combined.includes("BS"));
console.log("Current store date header:", headerNe.combined);

// Test 4: Every month table spans exactly to the next year's start.
// This is the invariant a wrong table breaks: one day short makes the year's
// last day convert to its first, one day long shifts every month after the
// surplus. BS 2081 and 2082 were both off by a day until this was checked.
const mismatches = bsCalendarSpanMismatches();
const unexpected = mismatches.filter((entry) => !BS_PROVISIONAL_YEARS.includes(entry.year));
assert.deepEqual(
  unexpected,
  [],
  `month tables must sum to the AD span they cover — off for: ${JSON.stringify(unexpected)}`,
);
const provisional = mismatches.filter((entry) => BS_PROVISIONAL_YEARS.includes(entry.year));
if (provisional.length > 0) {
  console.log(
    `  note: ${provisional.map((entry) => `BS ${entry.year} (${entry.tableDays} vs ${entry.spanDays} days)`).join(", ")} provisional — no official patro yet`,
  );
}

console.log("All Bikram Sambat date engine tests passed!");

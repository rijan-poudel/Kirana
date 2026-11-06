/**
 * Deterministic formatting tests (no Intl — output must be hydration-stable).
 * Run with node (v23+ strips types natively):  node scripts/test-format.ts
 */
import assert from "node:assert/strict";
import { saleCashAmount } from "../lib/sale-cash.ts";
import { formatNPR, formatQuantity, round2 } from "../lib/format.ts";

// Grouping and decimals.
assert.equal(formatNPR(0), "Rs. 0.00");
assert.equal(formatNPR(1234.5), "Rs. 1,234.50");
assert.equal(formatNPR(1234567.89), "Rs. 1,234,567.89");
assert.equal(formatNPR(-1234.5), "-Rs. 1,234.50");

// A hair-negative value must not print as "-Rs. 0.00".
assert.equal(formatNPR(-0.004), "Rs. 0.00");
assert.equal(formatNPR(-0.006), "-Rs. 0.01");

// Quantities show decimals only when they exist.
assert.equal(formatQuantity(1500), "1,500");
assert.equal(formatQuantity(2.5), "2.5");

// round2 keeps ledger arithmetic stable.
assert.equal(round2(99.95999999999998), 99.96);
assert.equal(round2(100 / 3), 33.33);

assert.equal(saleCashAmount({
  paidAmount: 100,
  advanceApplied: 20,
  payments: [{ method: "CASH", amount: 30 }, { method: "FONEPAY", amount: 50 }],
}), 30);
assert.equal(saleCashAmount({ paidAmount: 100, advanceApplied: 20, payments: [] }), 80);

console.log("format: all tests passed");

import { round2 } from "@/lib/format";
import { isMoneyIn, isMoneyOut, isSaleType } from "../lib/transaction-types";
import { buildReminderText, buildStatementText } from "../lib/statement.ts";
import type { CustomerOption, HistoryEntry } from "../lib/types";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (!cond) {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    console.log(`  ok   ${name}`);
  }
}
function eq(name: string, actual: unknown, expected: unknown) {
  check(name, actual === expected, `got ${String(actual)}, expected ${String(expected)}`);
}

const customer = (balance: number): CustomerOption => ({
  id: "c1",
  name: "Sita",
  phone: null,
  address: "Gaindakot",
  currentBalance: balance,
  isFavorite: false,
});

const sale = (total: number, paid: number, advance = 0): HistoryEntry => ({
  id: "s",
  type: "RETAIL",
  totalAmount: total,
  discountAmount: 0,
  discountNote: null,
  paidAmount: paid,
  advanceApplied: advance,
  paymentStatus: paid >= total ? "PAID" : "UDHARO",
  createdAt: new Date("2026-09-20T10:00:00Z").toISOString(),
  items: [],
});

const payment = (amount: number): HistoryEntry => ({ ...sale(amount, amount), id: "p", type: "PAYMENT" });
const payout = (amount: number, note: string | null = null): HistoryEntry => ({
  ...sale(amount, 0),
  id: "o",
  type: "PAYOUT",
  discountNote: note,
});

// ── type helpers ─────────────────────────────────────────────────────────
console.log("transaction-types");
eq("sale type", isSaleType("RETAIL"), true);
eq("payment is not a sale", isSaleType("PAYMENT"), false);
eq("payout is not a sale", isSaleType("PAYOUT"), false);
check("money out only for payout", !isMoneyOut("PAYMENT") && isMoneyOut("PAYOUT"));
check("money in only for payment", !isMoneyIn("PAYOUT") && isMoneyIn("PAYMENT"));

// ── reminder text must not claim a clear khata to an advance holder ──────
console.log("reminder text");
{
  const owed = buildReminderText(customer(500));
  check("due customer is asked to pay", /Rs\.?\s*500/.test(owed) && /clear it/i.test(owed), owed);

  const clear = buildReminderText(customer(0));
  check("settled customer told clear", /clear/i.test(clear), clear);

  // The bug this guards: a customer holding advance was told "your khata is clear".
  const advance = buildReminderText(customer(-500));
  check("advance holder told they hold credit, not that they're clear",
    /advance/i.test(advance) && /500/.test(advance) && !/khata is clear/i.test(advance), advance);
}

// ── statement totals ─────────────────────────────────────────────────────
console.log("statement text");
{
  // Sale 1000, paid 0, then 1200 handed over -> 200 advance.
  const text = buildStatementText(customer(-200), [sale(1000, 0), payment(1200)]);
  check("refund is never counted as billed", /Total billed: Rs\.?\s*1,?000/.test(text), text);
  check("refund-free statement says advance held", /ADVANCE WITH YOU: Rs\.?\s*200/.test(text), text);
  check("does not print a zero OUTSTANDING for an advance holder",
    !/OUTSTANDING/.test(text), text);
}

{
  // A refund must appear as its own line, not as paid-in money.
  const text = buildStatementText(customer(-50), [sale(300, 300), payout(50, "cash")]);
  check("refund line is labelled", /ADVANCE REFUNDED to customer/.test(text), text);
  check("refund total is reported", /Total refunded: Rs\.?\s*50/.test(text), text);
  // paidAmount is 0 on a payout, so "total paid" must not drift.
  // A bill paid 300 in cash IS 300 paid. The refund is money out, never
  // subtracted from (or added to) what the customer handed over.
  check("refund excluded from total paid", /Total paid: Rs\.?\s*300/.test(text), text);
}

{
  // Advance applied to a bill is cash the customer did not hand over now.
  const text = buildStatementText(customer(0), [sale(500, 500, 200)]);
  check("advance-settled bill still shows its cash", /Total billed: Rs\.?\s*500/.test(text), text);
  check("settled customer is told clear", /fully clear/i.test(text), text);
}

{
  const text = buildStatementText(customer(0), []);
  check("empty khata handled", /No transactions/i.test(text), text);
}

// ── lifetime totals (the entry list is capped at 100 rows) ───────────────
console.log("statement totals from the database");
{
  // The list shows the newest 2 of 500 bills; the totals must reflect ALL of
  // them, not the visible slice.
  const text = buildStatementText(
    customer(11500),
    [sale(1000, 200, 0), sale(1500, 1500, 0)],
    { billed: 30000, paid: 18500, refunded: 0 },
  );
  check("db totals override the truncated slice's billed", /Total billed: Rs\.?\s*30,?000/.test(text), text);
  check("db totals override the truncated slice's paid", /Total paid: Rs\.?\s*18,?500/.test(text), text);
  check("outstanding still reads the live balance", /OUTSTANDING: Rs\.?\s*11,?500/.test(text), text);
}
{
  const text = buildStatementText(customer(-100), [sale(100, 100)], { billed: 100, paid: 200, refunded: 0 });
  check("db advance totals keep the advance banner", /ADVANCE WITH YOU: Rs\.?\s*100/.test(text), text);
}
{
  const text = buildStatementText(customer(0), [sale(50, 50)], { billed: 50, paid: 50, refunded: 20 });
  check("db refunded total is reported", /Total refunded: Rs\.?\s*20/.test(text), text);
}

console.log(failures === 0 ? "\nall khata/advance tests passed" : `\n${failures} failure(s)`);
if (failures > 0) process.exit(1);

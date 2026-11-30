/**
 * Returns & Exchanges unit tests: tests stock restoration and ledger/khata adjustments
 * on returns using real server actions against a throwaway SQLite DB.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { remainingReturnPrices } from "../lib/return-pricing.ts";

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

const scratch = path.join(os.tmpdir(), `kirana-returns-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { checkout, processReturn, getRecentSalesBills, searchReturnableBills } = await import("@/actions/shop-actions");

try {
  console.log("returns — stock restoration & ledger adjustments");

  // 1. Seed product & customer
  const sugar = await prisma.product.create({
    data: {
      name: "Sugar 1kg",
      category: "Grocery",
      retailPrice: 100,
      wholesalePrice: 100,
      costPrice: 80,
      stockQuantity: 20,
      baseUnit: "kg",
    },
  });

  const ram = await prisma.customer.create({
    data: {
      name: "Ram Kumar",
      address: "Gaindakot-1",
      phone: "9845111111",
    },
  });

  // 2. Buy 5 kg of sugar
  const checkoutRes = await checkout({
    type: "RETAIL",
    customerId: ram.id,
    newCustomer: null,
    items: [{ productId: sugar.id, quantity: 5 }],
    paidAmount: 500,
  });
  check("checkout succeeds", checkoutRes.ok);

  const productAfterSale = await prisma.product.findUnique({ where: { id: sugar.id } });
  eq("stock drops from 20 to 15", productAfterSale?.stockQuantity, 15);

  // 3. Return 2 kg for cash refund
  const returnRes1 = await processReturn({
    transactionId: checkoutRes.ok ? checkoutRes.data.transactionId : null,
    customerId: null,
    items: [{ productId: sugar.id, quantity: 2, unitPrice: 100, restock: true }],
    refundMethod: "CASH",
    reason: "Damaged bag",
  });
  check("cash return succeeds", returnRes1.ok);

  if (!checkoutRes.ok) throw new Error(checkoutRes.error);
  const byPhone = await getRecentSalesBills(20, "9845111111");
  const byAmount = await getRecentSalesBills(20, "Rs. 500");
  check("bill finder matches customer phone", byPhone.ok && byPhone.data.some((bill) => bill.id === checkoutRes.data.transactionId));
  check("bill finder matches formatted amount", byAmount.ok && byAmount.data.some((bill) => bill.id === checkoutRes.data.transactionId));
  const returnable = await searchReturnableBills(checkoutRes.data.transactionId);
  eq("return picker shows only remaining stock", returnable.ok && returnable.data[0]?.items[0]?.quantity, 3);

  const productAfterReturn1 = await prisma.product.findUnique({ where: { id: sugar.id } });
  eq("stock restocked from 15 to 17", productAfterReturn1?.stockQuantity, 17);

  const returnRecord1 = await prisma.returnRecord.findUnique({
    where: { id: returnRes1.ok ? returnRes1.data.returnRecordId : "" },
    include: { items: true },
  });
  eq("return total is Rs. 200", returnRecord1?.totalRefund, 200);
  eq("return method is CASH", returnRecord1?.refundMethod, "CASH");
  eq("return has 1 item", returnRecord1?.items.length, 1);

  // 4. Return 1 kg for Khata adjustment
  await prisma.customer.update({
    where: { id: ram.id },
    data: { currentBalance: 300 },
  });

  const returnRes2 = await processReturn({
    transactionId: checkoutRes.ok ? checkoutRes.data.transactionId : null,
    customerId: ram.id,
    items: [{ productId: sugar.id, quantity: 1, unitPrice: 100, restock: true }],
    refundMethod: "KHATA",
    reason: "Wrong item",
  });
  check("khata return succeeds", returnRes2.ok);

  const productAfterReturn2 = await prisma.product.findUnique({ where: { id: sugar.id } });
  eq("stock restocked from 17 to 18", productAfterReturn2?.stockQuantity, 18);

  const ramReloaded = await prisma.customer.findUnique({ where: { id: ram.id } });
  eq("ram balance drops by Rs. 100 (from 300 to 200)", ramReloaded?.currentBalance, 200);

  const splitDiscount = { totalAmount: 1.99, discountAmount: 0.01, returns: [], items: [
    { productId: "b", quantity: 1, subtotal: 1 }, { productId: "a", quantity: 1, subtotal: 1 },
  ] };
  const split = remainingReturnPrices(splitDiscount);
  eq("first product receives its share once", split.get("a")?.paisa, 100);
  eq("second product receives the residual paisa", split.get("b")?.paisa, 99);
  splitDiscount.items.reverse();
  eq("product allocation survives a different database row order", remainingReturnPrices(splitDiscount).get("b")?.paisa, 99);

  const discounted = await checkout({
    type: "RETAIL", customerId: ram.id, newCustomer: null,
    items: [{ productId: sugar.id, quantity: 3 }], discount: { type: "flat", value: 1 },
    paidAmount: 299,
  });
  if (!discounted.ok) throw new Error(discounted.error);
  const linked = { transactionId: discounted.data.transactionId, customerId: ram.id, refundMethod: "KHATA" as const };
  const post = (rate: number) => processReturn({ ...linked, items: [{ productId: sugar.id, quantity: 1, unitPrice: rate }] });
  const inflated = await post(100);
  check("rejects a refund at the pre-discount rate even below the bill total", !inflated.ok);
  eq("rejected return leaves stock untouched", (await prisma.product.findUniqueOrThrow({ where: { id: sugar.id } })).stockQuantity, 15);
  eq("rejected return leaves khata untouched", (await prisma.customer.findUniqueOrThrow({ where: { id: ram.id } })).currentBalance, 200);
  let refunded = 0;
  for (let i = 0; i < 3; i++) {
    const lookup = await searchReturnableBills(linked.transactionId);
    if (!lookup.ok) throw new Error(lookup.error);
    const result = await post(lookup.data[0].items[0].unitPrice);
    if (!result.ok) throw new Error(result.error);
    refunded += Math.round(result.data.totalRefund * 100);
  }
  eq("three separate refunds exactly exhaust the discounted bill in paisa", refunded, 29900);
  eq("refunds leave the issued amount intact", (await prisma.transaction.findUniqueOrThrow({ where: { id: linked.transactionId } })).totalAmount, 299);

  const retryInput = { operationId: "fa".repeat(16), transactionId: checkoutRes.data.transactionId,
    customerId: ram.id, refundMethod: "KHATA" as const, items: [{ productId: sugar.id, quantity: 1, unitPrice: 100 }] };
  const wrongRate = await processReturn({ ...retryInput, items: [{ ...retryInput.items[0], unitPrice: 120 }] });
  check("failed refund rolls back its reference", !wrongRate.ok && await prisma.returnRecord.count({ where: { id: retryInput.operationId } }) === 0);
  const stockBefore = (await prisma.product.findUniqueOrThrow({ where: { id: sugar.id } })).stockQuantity;
  const balanceBefore = (await prisma.customer.findUniqueOrThrow({ where: { id: ram.id } })).currentBalance;
  const [first, simultaneous] = await Promise.all([processReturn(retryInput), processReturn(retryInput)]);
  check("concurrent requests confirm the same refund", first.ok && simultaneous.ok && first.data.returnRecordId === simultaneous.data.returnRecordId);
  const retry = await processReturn(retryInput);
  check("lost acknowledgement replays the saved result", retry.ok && retry.data.returnRecordId === retryInput.operationId && retry.data.totalRefund === 100);
  const conflict = await processReturn({ ...retryInput, refundMethod: "CASH" });
  check("changed payment method cannot reuse the reference", !conflict.ok && conflict.code === "RETURN_REFUSED");
  eq("retry posts stock once", (await prisma.product.findUniqueOrThrow({ where: { id: sugar.id } })).stockQuantity, stockBefore + 1);
  eq("retry credits khata once", (await prisma.customer.findUniqueOrThrow({ where: { id: ram.id } })).currentBalance, balanceBefore - 100);
  eq("retry writes a single return audit entry", await prisma.auditLog.count({ where: { action: "return", detail: { contains: retryInput.operationId } } }), 1);

  // Close two successive drawers after a refund against a bill issued earlier.
  const { openShift, closeShift } = await import("@/actions/shift-actions");
  const shift = await openShift({ cashierName: "Return counter", openingFloat: 250 });
  if (!shift.ok) throw new Error(shift.error);
  const cashInput = { ...retryInput, operationId: "fb".repeat(16), refundMethod: "CASH" as const };
  const cash = await processReturn(cashInput);
  if (!cash.ok) throw new Error(cash.error);
  const { readReturnRegister } = await import("@/lib/sales-register");
  const { nepalDateKey, nepalDateRange } = await import("@/lib/nepal-billing-date");
  const day = nepalDateKey(new Date());
  const report = await readReturnRegister(nepalDateRange(day, day)!);
  check("retried cash refund appears in its Nepal day register", report.rows.some(row => row.id === cashInput.operationId));
  const closing = await closeShift({ shiftId: shift.data.id, countedCash: 150 });
  eq("refund on an earlier bill reduces this drawer", closing.ok && closing.data.expectedCash, 150);
  const outside = await processReturn({ operationId: "fc".repeat(16), refundMethod: "CASH",
    items: [{ productId: sugar.id, quantity: 1, unitPrice: 25, restock: false }] });
  if (!outside.ok) throw new Error(outside.error);
  const outsideRecord = await prisma.returnRecord.findUniqueOrThrow({ where: { id: outside.data.returnRecordId } });
  check("cash paid between shifts is explicitly unassigned", outsideRecord.cashShiftRecorded && outsideRecord.cashShiftId === null);
  const next = await openShift({ cashierName: "Next cashier", openingFloat: 300 });
  if (!next.ok) throw new Error(next.error);
  const replay = await processReturn(cashInput);
  check("next shift can confirm the original refund", replay.ok);
  const ledgerOnly = await processReturn({ operationId: "fd".repeat(16), customerId: ram.id, refundMethod: "KHATA",
    items: [{ productId: sugar.id, quantity: 1, unitPrice: 20, restock: false }] });
  if (!ledgerOnly.ok) throw new Error(ledgerOnly.error);
  const secondClosing = await closeShift({ shiftId: next.data.id, countedCash: 300 });
  eq("earlier cash refund stays out of the next drawer", secondClosing.ok && secondClosing.data.expectedCash, 300);

  console.log("all returns & exchanges tests passed\n");
} finally {
  await prisma.$disconnect();
  try {
    fs.unlinkSync(scratch);
  } catch {}
}

if (failures > 0) {
  process.exit(1);
}

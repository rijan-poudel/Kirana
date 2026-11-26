import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const scratch = path.join(os.tmpdir(), `kirana-returns-void-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { checkout, editTransaction, processReturn, voidTransaction } = await import("@/actions/shop-actions");

async function run() {
  console.log("returns, voids, and split payment consistency tests");

  const testKey = `rvs-${Date.now()}`;

  // 1. Create test products
  const p1 = await prisma.product.create({
    data: {
      name: `Consistency P1 ${testKey}`,
      category: "Test",
      barcode: `CONS1-${Date.now()}`,
      baseUnit: "packet",
      retailPrice: 100,
      wholesalePrice: 100,
      costPrice: 60,
      sellAs: "BOTH",
      stockQuantity: 50,
    },
  });

  const p2 = await prisma.product.create({
    data: {
      name: `Consistency P2 ${testKey}`,
      category: "Test",
      barcode: `CONS2-${Date.now()}`,
      baseUnit: "packet",
      retailPrice: 50,
      wholesalePrice: 50,
      costPrice: 30,
      sellAs: "BOTH",
      stockQuantity: 50,
    },
  });

  const customer = await prisma.customer.create({
    data: {
      name: `Consistency Cust ${testKey}`,
      phone: "9811111111",
      address: "Gaindakot",
      currentBalance: 0,
    },
  });

  console.log("  ok   test products & customer created");

  try {
    // -------------------------------------------------------------
    // SCENARIO A: Void a bill that had a partial return (must be blocked)
    // -------------------------------------------------------------
    console.log("  -- Scenario A: void bill with partial return");
    // Checkout: 5 of P1 = Rs. 500
    const billA = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: p1.id, quantity: 5, unitPrice: 100 }],
      paidAmount: 500,
    });
    assert.equal(billA.ok, true, "checkout billA must succeed");
    if (!billA.ok) throw new Error((billA as any).error);

    // Initial stock was 50, now 45
    let p1Stock = (await prisma.product.findUniqueOrThrow({ where: { id: p1.id } })).stockQuantity;
    assert.equal(p1Stock, 45, "stock must drop to 45");

    // Partial return: return 2 of P1 (Refund Rs. 200 in CASH)
    const retA = await processReturn({
      transactionId: billA.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p1.id, quantity: 2, unitPrice: 100, restock: true }],
      refundMethod: "CASH",
      reason: "Defective pcs",
    });
    assert.equal(retA.ok, true, "partial return on billA must succeed");
    if (!retA.ok) throw new Error((retA as any).error);

    // Stock should now be 45 + 2 = 47
    p1Stock = (await prisma.product.findUniqueOrThrow({ where: { id: p1.id } })).stockQuantity;
    assert.equal(p1Stock, 47, "stock must restock to 47 after partial return");

    // Attempt to void billA: MUST BE BLOCKED to prevent double restock and ledger corruption!
    const voidBlocked = await voidTransaction(billA.data.transactionId);
    assert.equal(voidBlocked.ok, false, "voiding bill with existing return must fail");
    assert.match(
      voidBlocked.error,
      /return records against it and cannot be voided/i,
      "error message must clearly explain return record block",
    );

    // Verify stock did NOT get double restocked
    p1Stock = (await prisma.product.findUniqueOrThrow({ where: { id: p1.id } })).stockQuantity;
    assert.equal(p1Stock, 47, "stock must remain 47 after blocked void");
    console.log("  ok   Scenario A: void on bill with return safely blocked, stock intact");

    // -------------------------------------------------------------
    // SCENARIO B: Return on a bill paid with split tender
    // -------------------------------------------------------------
    console.log("  -- Scenario B: return on split tender bill");
    // Checkout: 3 of P1 (Rs. 300) + 2 of P2 (Rs. 100) = Rs. 400
    // Split Tender: Rs. 250 CASH + Rs. 150 FONEPAY
    const billB = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [
        { productId: p1.id, quantity: 3, unitPrice: 100 },
        { productId: p2.id, quantity: 2, unitPrice: 50 },
      ],
      paidAmount: 400,
      payments: [
        { method: "CASH", amount: 250 },
        { method: "FONEPAY", amount: 150, reference: "SPLIT-REF-123" },
      ],
    });
    assert.equal(billB.ok, true, "split tender checkout must succeed");
    if (!billB.ok) throw new Error((billB as any).error);

    // Return 1 of P1 (Rs. 100) with refund method "FONEPAY"
    const retB = await processReturn({
      transactionId: billB.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p1.id, quantity: 1, unitPrice: 100, restock: true }],
      refundMethod: "FONEPAY",
      reason: "Customer changed mind",
    });
    assert.equal(retB.ok, true, "return with Fonepay refund must succeed");
    assert.equal(retB.data.totalRefund, 100, "refund amount must be 100");

    // Check return record in DB
    const retBRecord = await prisma.returnRecord.findUnique({
      where: { id: retB.data.returnRecordId },
    });
    assert.equal(retBRecord?.refundMethod, "FONEPAY", "refund method in DB must be FONEPAY");
    assert.equal(retBRecord?.totalRefund, 100, "refund amount must be 100");
    console.log("  ok   Scenario B: split tender return recorded with correct refund method");

    // -------------------------------------------------------------
    // SCENARIO C: Edit a bill that has Payment rows
    // -------------------------------------------------------------
    console.log("  -- Scenario C: edit bill with Payment rows");
    // Checkout: 4 of P2 (Rs. 200). Paid: Rs. 50 Cash + Rs. 150 Udharo
    const billC = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: p2.id, quantity: 4, unitPrice: 50 }],
      paidAmount: 50,
      payments: [
        { method: "CASH", amount: 50 },
        { method: "UDHARO", amount: 150 },
      ],
    });
    assert.equal(billC.ok, true, "billC checkout must succeed");
    if (!billC.ok) throw new Error((billC as any).error);

    // Customer balance should have increased by 150 (now 150)
    let custBal = (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance;
    assert.equal(custBal, 150, "customer balance must be 150");

    // Edit billC: change from 4 of P2 (Rs. 200) to 2 of P2 (Rs. 100)
    // Cash paid was 50, new total 100, so new due is 50.
    const editC = await editTransaction({
      transactionId: billC.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p2.id, quantity: 2, unitPrice: 50 }],
      discount: null,
    });
    assert.equal(editC.ok, true, "editing billC must succeed");
    if (!editC.ok) throw new Error((editC as any).error);

    // Customer balance should adjust from 150 to 50
    custBal = (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance;
    assert.equal(custBal, 50, "customer balance after edit must be 50");

    // Check Payment rows on billC: udharo payment should be updated to 50
    const paymentsC = await prisma.payment.findMany({ where: { transactionId: billC.data.transactionId } });
    const udharoP = paymentsC.find((p) => p.method === "UDHARO");
    assert.equal(udharoP?.amount, 50, "UDHARO Payment row must be updated to 50");
    console.log("  ok   Scenario C: edit bill with Payment rows synchronized properly");

    // -------------------------------------------------------------
    // SCENARIO D: Reject invalid returns
    // -------------------------------------------------------------
    console.log("  -- Scenario D: reject invalid returns");
    // D1: Return more than sold quantity
    // billB sold 3 of P1 (1 already returned, so 2 remaining). Attempting to return 3 must fail!
    const retOver = await processReturn({
      transactionId: billB.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p1.id, quantity: 3, unitPrice: 100 }],
      refundMethod: "CASH",
    });
    assert.equal(retOver.ok, false, "returning more than remaining sold quantity must fail");
    assert.match(retOver.error, /Cannot return more than purchased/i);
    console.log("  ok   D1: return exceeding quantity rejected");

    const repeatedLines = await processReturn({
      transactionId: billB.data.transactionId,
      customerId: customer.id,
      items: [
        { productId: p1.id, quantity: 2, unitPrice: 100 },
        { productId: p1.id, quantity: 1, unitPrice: 100 },
      ],
      refundMethod: "CASH",
    });
    assert.equal(repeatedLines.ok, false, "duplicate return lines cannot exceed the remaining quantity");

    // D2: Return twice exceeding remaining quantity
    // First return 2 (which reaches the sold cap of 3)
    const retD2_1 = await processReturn({
      transactionId: billB.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p1.id, quantity: 2, unitPrice: 100 }],
      refundMethod: "CASH",
    });
    assert.equal(retD2_1.ok, true, "returning remaining 2 of 3 must succeed");

    // Second return: returning even 1 more of P1 must fail!
    const retD2_2 = await processReturn({
      transactionId: billB.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p1.id, quantity: 1, unitPrice: 100 }],
      refundMethod: "CASH",
    });
    assert.equal(retD2_2.ok, false, "returning second time exceeding sold quantity must fail");
    assert.match(retD2_2.error, /Cannot return more than purchased/i);
    console.log("  ok   D2: double return exceeding sold cap rejected");

    // D3: Return on a voided bill
    // Create a simple bill and void it
    const billToVoid = await checkout({
      type: "RETAIL",
      customerId: null,
      newCustomer: null,
      items: [{ productId: p2.id, quantity: 1, unitPrice: 50 }],
      paidAmount: 50,
    });
    assert.equal(billToVoid.ok, true);
    if (!billToVoid.ok) throw new Error((billToVoid as any).error);

    const voidRes = await voidTransaction(billToVoid.data.transactionId);
    assert.equal(voidRes.ok, true, "voiding simple bill must succeed");

    // Attempting return on voided bill must fail
    const retVoided = await processReturn({
      transactionId: billToVoid.data.transactionId,
      items: [{ productId: p2.id, quantity: 1, unitPrice: 50 }],
      refundMethod: "CASH",
    });
    assert.equal(retVoided.ok, false, "return on voided bill must be rejected");
    assert.match(retVoided.error, /was already voided|not found/i);
    console.log("  ok   D3: return on voided bill rejected");

    // -------------------------------------------------------------
    // SCENARIO E: Backwards compatibility with old bills (no Payment rows)
    // -------------------------------------------------------------
    console.log("  -- Scenario E: old bills without Payment rows");
    // Create a transaction directly without Payment rows simulating legacy data
    const oldTx = await prisma.transaction.create({
      data: {
        billNumber: `OLD-${Date.now()}`,
        type: "RETAIL",
        totalAmount: 300,
        paidAmount: 300,
        advanceApplied: 0,
        paymentStatus: "PAID",
      },
    });

    const paymentRows = await prisma.payment.findMany({ where: { transactionId: oldTx.id } });
    assert.equal(paymentRows.length, 0, "legacy bill has 0 Payment rows");

    // Verify it still voids cleanly like old data
    const voidOld = await voidTransaction(oldTx.id);
    assert.equal(voidOld.ok, true, "legacy bill without Payment rows voids cleanly");
    console.log("  ok   Scenario E: legacy bills without Payment rows fully supported");

    // -------------------------------------------------------------
    // SCENARIO F: editing a PAN bill carries its VAT breakdown along
    // -------------------------------------------------------------
    console.log("  -- Scenario F: PAN bill VAT follows an edited total");
    // 10 x Rs. 113 = Rs. 1,130 incl. 13% VAT -> taxable 1,000 + VAT 130.
    // Udharo so the edit can raise the total without a walk-in overpay rule.
    const panBill = await checkout({
      type: "RETAIL",
      customerId: customer.id,
      newCustomer: null,
      items: [{ productId: p1.id, quantity: 10, unitPrice: 113 }],
      paidAmount: 0,
      isPanBill: true,
    });
    assert.equal(panBill.ok, true, "PAN bill checkout must succeed");
    if (!panBill.ok) throw new Error((panBill as any).error);

    let panRow = await prisma.transaction.findUniqueOrThrow({ where: { id: panBill.data.transactionId } });
    assert.equal(panRow.isPanBill, true, "bill must be stored as a PAN bill");
    assert.equal(panRow.totalAmount, 1130, "PAN bill total must be 1,130");
    assert.equal(panRow.taxableAmount, 1000, "taxable amount must be 1,000 of 1,130");
    assert.equal(panRow.vatAmount, 130, "VAT must be 130 of 1,130");

    // Double the bill. The tax figures are derived from the total, so they have
    // to move with it — a printed tax invoice whose parts don't sum to its own
    // total is the bug this guards.
    const editPan = await editTransaction({
      transactionId: panBill.data.transactionId,
      customerId: customer.id,
      items: [{ productId: p1.id, quantity: 20, unitPrice: 113 }],
      discount: null,
    });
    if (!editPan.ok) throw new Error(`editing the PAN bill must succeed: ${(editPan as any).error}`);
    assert.equal(editPan.ok, true, "editing the PAN bill must succeed");

    panRow = await prisma.transaction.findUniqueOrThrow({ where: { id: panBill.data.transactionId } });
    assert.equal(panRow.totalAmount, 2260, "edited PAN bill total must be 2,260");
    assert.equal(panRow.taxableAmount, 2000, "taxable amount must be recomputed to 2,000");
    assert.equal(panRow.vatAmount, 260, "VAT must be recomputed to 260");
    assert.equal(
      Math.round(((panRow.taxableAmount ?? 0) + (panRow.vatAmount ?? 0)) * 100) / 100,
      panRow.totalAmount,
      "taxable + VAT must add back up to the edited total",
    );
    console.log("  ok   Scenario F: PAN bill VAT recomputed with the edited total");
  } finally {
    // Cleanup
    await prisma.returnItem.deleteMany({
      where: { product: { id: { in: [p1.id, p2.id] } } },
    });
    await prisma.returnRecord.deleteMany({
      where: { customerId: customer.id },
    });
    await prisma.stockMove.deleteMany({
      where: { productId: { in: [p1.id, p2.id] } },
    });
    await prisma.payment.deleteMany({
      where: { transaction: { customerId: customer.id } },
    });
    await prisma.transactionItem.deleteMany({
      where: { productId: { in: [p1.id, p2.id] } },
    });
    await prisma.transaction.deleteMany({
      where: { customerId: customer.id },
    });
    await prisma.customer.delete({ where: { id: customer.id } });
    await prisma.product.deleteMany({
      where: { id: { in: [p1.id, p2.id] } },
    });
    console.log("  ok   cleaned up test data");
  }

  console.log("all returns, voids, and split payment consistency tests passed\n");
}

try {
  await run();
} finally {
  await prisma.$disconnect();
  fs.rmSync(scratch, { force: true });
  fs.rmSync(`${scratch}-wal`, { force: true });
  fs.rmSync(`${scratch}-shm`, { force: true });
}

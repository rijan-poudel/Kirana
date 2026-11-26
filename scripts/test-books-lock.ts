import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

/**
 * The owner lock has to hold on every path that moves money or stock, and it
 * has to be the *same* lock everywhere. Both halves have been wrong before:
 *
 *  - processReturn restocked goods and cut a customer's khata balance with no
 *    PIN at all, while its sibling voidTransaction was gated;
 *  - verifyOwnerPinAction verified a PIN without counting the guess, so the
 *    5-attempt lock on the unlock form was bypassable by using the other door.
 *
 * The test harness stubs next/headers with an empty cookie jar, so every
 * browser here is locked whenever a PIN is set — which is exactly the state
 * these cases need.
 */

const scratch = path.join(os.tmpdir(), `kirana-books-lock-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { receiveStock, processReturn } = await import("@/actions/shop-actions");
const { verifyOwnerPinAction } = await import("@/actions/security-actions");
const { storePin, deletePin, pinLockRemainingMs } = await import("@/lib/pin");

const PIN = "4321";

async function run() {
  console.log("owner lock on money paths");

  const testKey = `lock-${Date.now()}`;
  const product = await prisma.product.create({
    data: {
      name: `Lock Test Item ${testKey}`,
      category: "Test",
      barcode: `LOCK-${Date.now()}`,
      baseUnit: "packet",
      retailPrice: 100,
      wholesalePrice: 100,
      costPrice: 60,
      sellAs: "BOTH",
      stockQuantity: 20,
    },
  });
  const supplier = await prisma.supplier.create({
    data: { name: `Lock Test Supplier ${testKey}`, phone: "9800000002", address: "Gaindakot", balance: 0 },
  });
  const customer = await prisma.customer.create({
    data: { name: `Lock Test Customer ${testKey}`, phone: "9800000003", address: "Gaindakot", currentBalance: 500 },
  });

  // ── No PIN configured: helpers work the counter freely ────────────────────
  const openReturn = await processReturn({
    transactionId: null,
    customerId: customer.id,
    items: [{ productId: product.id, quantity: 1, unitPrice: 100, restock: true }],
    refundMethod: "KHATA",
    reason: "No PIN set",
  });
  assert.equal(openReturn.ok, true, "a return must work while no owner PIN is configured");
  const openBalance = (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance;
  assert.equal(openBalance, 400, "khata refund must reduce the balance while the books are open");
  console.log("  ok   with no PIN set, a refund still goes through");

  await storePin(PIN);

  try {
    // ── processReturn is gated ─────────────────────────────────────────────
    const stockBefore = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity;
    const balanceBefore = (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance;

    const lockedReturn = await processReturn({
      transactionId: null,
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 5, unitPrice: 100, restock: true }],
      refundMethod: "KHATA",
      reason: "Locked attempt",
    });
    assert.equal(lockedReturn.ok, false, "a refund must be refused while the books are locked");
    assert.equal((lockedReturn as { code?: string }).code, "LOCKED", "the refusal must carry the LOCKED code so the UI prompts for a PIN");
    assert.equal(
      (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity,
      stockBefore,
      "a refused refund must not restock anything",
    );
    assert.equal(
      (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance,
      balanceBefore,
      "a refused refund must not move a customer's khata balance",
    );
    console.log("  ok   processReturn refused with LOCKED and touched nothing");

    // ── receiveStock: money gated, plain stock intake still open ───────────
    const lockedReceive = await receiveStock(
      [{ name: "Lock Test Item", productId: product.id, quantity: 2, unitName: "packet", costTotal: 200 }],
      { supplierId: supplier.id },
    );
    assert.equal(lockedReceive.ok, false, "recording a supplier payable must be refused while locked");
    assert.equal((lockedReceive as { code?: string }).code, "LOCKED", "receiveStock must report LOCKED for the PIN prompt");
    assert.equal(
      (await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance,
      0,
      "a refused purchase must not add to what the shop owes the vendor",
    );
    console.log("  ok   receiveStock with a cost refused with LOCKED, supplier untouched");

    const openReceive = await receiveStock(
      [{ name: "Lock Test Item", productId: product.id, quantity: 3, unitName: "packet", costTotal: 0 }],
      { supplierId: supplier.id },
    );
    assert.equal(openReceive.ok, true, "stock-only intake with no cost must stay open to helpers");
    assert.equal(
      (await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance,
      0,
      "a cost-free intake must not create a payable",
    );
    assert.equal(
      (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity,
      stockBefore + 3,
      "a cost-free intake must still land the stock",
    );
    console.log("  ok   cost-free stock intake still works with the books locked");

    // ── Every PIN door shares one brute-force lock ─────────────────────────
    assert.equal(await pinLockRemainingMs(), 0, "no lock should be active before any wrong guess");
    for (let attempt = 1; attempt <= 4; attempt++) {
      const wrong = await verifyOwnerPinAction("0000");
      assert.equal(wrong.ok, false, `wrong PIN ${attempt} must be refused`);
      assert.ok(
        (wrong as { error: string }).error.startsWith("Wrong PIN"),
        `wrong PIN ${attempt} should be reported as a wrong PIN, got: ${(wrong as { error: string }).error}`,
      );
    }
    assert.equal(await pinLockRemainingMs(), 0, "four wrong guesses alone must not lock the books");

    const fifth = await verifyOwnerPinAction("0000");
    assert.equal(fifth.ok, false, "the fifth wrong PIN must be refused");
    assert.ok(
      await pinLockRemainingMs() > 0,
      "wrong guesses on verifyOwnerPinAction must count toward the shared lock",
    );

    // The correct PIN is now refused too — the lock is shared with the unlock
    // form, not a separate counter that only this endpoint knows about.
    const lockedOut = await verifyOwnerPinAction(PIN);
    assert.equal(lockedOut.ok, false, "the lock must refuse even the correct PIN");
    assert.ok(
      (lockedOut as { error: string }).error.includes("Too many wrong attempts"),
      `the refusal should be the lock message, got: ${(lockedOut as { error: string }).error}`,
    );
    console.log("  ok   wrong guesses on every PIN path count toward one shared lock");
  } finally {
    await deletePin();
  }

  // ── Removing the PIN reopens the books ────────────────────────────────────
  const reopened = await processReturn({
    transactionId: null,
    customerId: customer.id,
    items: [{ productId: product.id, quantity: 1, unitPrice: 100, restock: true }],
    refundMethod: "KHATA",
    reason: "PIN removed",
  });
  assert.equal(reopened.ok, true, "removing the owner PIN must reopen the books");
  console.log("  ok   removing the PIN reopens the books");

  await prisma.stockMove.deleteMany({ where: { productId: product.id } });
  await prisma.returnItem.deleteMany({ where: { productId: product.id } });
  await prisma.returnRecord.deleteMany({ where: { customerId: customer.id } });
  await prisma.transaction.deleteMany({ where: { customerId: customer.id } });
  await prisma.customer.delete({ where: { id: customer.id } });
  await prisma.supplier.delete({ where: { id: supplier.id } });
  await prisma.product.delete({ where: { id: product.id } });
  console.log("  ok   cleaned up test data");

  console.log("all owner lock tests passed\n");
}

try {
  await run();
} finally {
  await prisma.$disconnect();
  fs.rmSync(scratch, { force: true });
  fs.rmSync(`${scratch}-wal`, { force: true });
  fs.rmSync(`${scratch}-shm`, { force: true });
}

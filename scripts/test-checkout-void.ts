/**
 * End-to-end money tests (ROADMAP #27): the checkout math and the void/edit
 * reversals, run against a throwaway SQLite database via the real server
 * actions. Catches what pure-logic tests can't — the exact rupees and stock
 * quantities the ledger actually ends up with.
 *
 * Run (as wired in `npm test`):
 *   KIRANA_TEST_STUBS=1 node --import ./scripts/register-alias.mjs scripts/test-checkout-void.ts
 *
 * KIRANA_TEST_STUBS makes `next/cache` and `next/headers` resolve to no-ops so
 * actions like voidTransaction run outside a Next request scope, and the
 * DATABASE_URL below keeps every assertion on a scratch file — never shop.db.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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

const scratch = path.join(os.tmpdir(), `kirana-money-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", { cwd: path.resolve(import.meta.dirname, ".."), stdio: "pipe", env: process.env });

const prisma = (await import("@/lib/prisma")).default;
const { checkout, createCustomer, createDeliveryLog, getCartPrices, importBulkEntries, voidTransaction, editTransaction, recordPayment, settleDelivery, recordSupplierPayment, adjustStock, countStock } = await import("@/actions/shop-actions");
const { saleCost } = await import("@/lib/sale-cost");
const { savePricingSetting } = await import("@/actions/pricing-actions");
const { openShift, closeShift } = await import("@/actions/shift-actions");
const { saveSupplierOrder, closeSupplierOrder } = await import("@/actions/supplier-order-actions");

try {
  // ── Seed: a priced product with a pack size, and a khata customer ──
  const product = await prisma.product.create({
    data: {
      name: "Test Rice",
      category: "Grain",
      retailPrice: 10,
      wholesalePrice: 10,
      costPrice: 6,
      stockQuantity: 100,
      baseUnit: "packet",
      lowStockAt: 5,
      units: { create: { name: "Dozen", factor: 12 } },
    },
  });
  const customer = await prisma.customer.create({
    data: { name: "Sita Karki", address: "Gaindakot" },
  });

  // ── 1. Plain cash sale ──
  console.log("checkout — cash sale");
  const cash = await checkout({
    type: "RETAIL",
    customerId: null,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 3 }],
    paidAmount: 30,
  });
  eq("walk-in cash sale is PAID", cash.ok && cash.data.paymentStatus, "PAID");
  eq("walk-in cash total", cash.ok && cash.data.totalAmount, 30);
  eq("shelf decremented", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, 97);

  // Per-line cost is frozen at sale time: restocking at a new cost must
  // never rewrite the profit a past bill reported.
  eq("cost frozen at sale", (await prisma.transactionItem.findFirst({ where: { productId: product.id } }))?.costAtSale, 6);

  // ── 2. Pack line billed at a round rate: the drift test ──
  console.log("checkout — pack drift");
  const pack = await checkout({
    type: "RETAIL",
    customerId: null,
    newCustomer: null,
    // The counter sends the per-base rate at full precision for a pack billed
    // at Rs. 100/dozen (100/12). The ledger must charge exactly Rs. 100 —
    // rounding first used to land 8.33 × 12 = 99.96.
    items: [{ productId: product.id, quantity: 1, unitName: "Dozen", unitPrice: 100 / 12 }],
    paidAmount: 100,
  });
  eq("a dozen at Rs. 100 charges exactly Rs. 100", pack.ok && pack.data.totalAmount, 100);
  eq("pack line drew 12 base units", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, 85);

  // A later sale after a cost change captures the NEW cost; the old line
  // keeps the old one.
  await prisma.product.update({ where: { id: product.id }, data: { costPrice: 9 } });
  await checkout({ type: "RETAIL", customerId: null, newCustomer: null, items: [{ productId: product.id, quantity: 1 }], paidAmount: 10 });
  const costs = await prisma.transactionItem.findMany({ where: { productId: product.id }, orderBy: { id: "asc" } });
  eq("old line keeps its sale-time cost", costs[0]?.costAtSale, 6);
  eq("new line captures the new cost", costs[costs.length - 1]?.costAtSale, 9);

  const sale = { type: "RETAIL" as const, customerId: null, newCustomer: null };
  const belowCost = await checkout({
    ...sale,
    items: [{ productId: product.id, quantity: 1, unitName: "Dozen", unitPrice: 100 / 12 }],
    paidAmount: 100,
  });
  check("a pack rate below the current cost is rejected", !belowCost.ok && belowCost.error.includes("below cost"));
  const discounted = await checkout({
    ...sale,
    items: [
      { productId: product.id, quantity: 1, unitPrice: 9 },
      { productId: product.id, quantity: 1, unitPrice: 20 },
    ],
    discount: { type: "flat", value: 1 },
    paidAmount: 28,
  });
  check("one profitable line cannot cover another line's discounted loss", !discounted.ok && discounted.error.includes("discount"));
  eq("rejected sales leave stock untouched", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 84);

  // ── 3. Udharo sale lands on the khata ──
  console.log("checkout — khata");
  const udharo = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 5 }],
    paidAmount: 0,
  });
  eq("zero-cash bill is UDHARO", udharo.ok && udharo.data.paymentStatus, "UDHARO");
  eq("khata charged the full bill", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 50);
  check(
    "udharo needs a customer",
    !(await checkout({ type: "RETAIL", customerId: null, newCustomer: null, items: [{ productId: product.id, quantity: 1 }], paidAmount: 0 })).ok,
  );

  // ── 4. Advance comes off before new credit ──
  await prisma.customer.update({ where: { id: customer.id }, data: { currentBalance: -30 } }); // holding Rs. 30 advance
  const withAdvance = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 5 }], // Rs. 50
    paidAmount: 0,
  });
  eq("advance applied to the bill", withAdvance.ok && withAdvance.data.advanceApplied, 30);
  eq("only the shortfall goes on khata", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 20);

  // ── 5. Overpay parks as advance on a khata customer ──
  const overpay = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 1 }],
    paidAmount: 15, // Rs. 10 bill, Rs. 5 change kept as advance
  });
  eq("overpay leaves negative balance", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 15);
  check("overpay sale still settles", overpay.ok && overpay.data.dueAmount === 0);

  // ── 6. Void reverses stock, khata and the record together ──
  console.log("void — reversal");
  const beforeVoidStock = (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity ?? 0;
  const voided = await voidTransaction((overpay as { ok: true; data: { transactionId: string } }).data.transactionId);
  eq("void succeeds", voided.ok, true);
  eq("void deletes the record", await prisma.transaction.count({ where: { id: (overpay as { ok: true; data: { transactionId: string } }).data.transactionId } }), 0);
  eq("void restocks the shelf", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, beforeVoidStock + 1);
  eq("void reverses the khata charge", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 20);
  check("void wrote an audit row", (await prisma.auditLog.findFirst({ where: { action: "void", summary: { contains: "wholesale bill" } } })) !== null);

  // ── 7. Voiding a payment puts the udharo back ──
  await recordPayment({ customerId: customer.id, amount: 20 });
  eq("payment clears the khata", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 0);
  const paymentRow = await prisma.transaction.findFirst({ where: { customerId: customer.id, type: "PAYMENT" } });
  await voidTransaction(paymentRow!.id);
  eq("voided payment restores the due", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 20);

  // ── 8. Editing a bill re-prices in place and moves stock by the delta ──
  console.log("edit — in-place correction");
  const bill = await checkout({
    type: "RETAIL",
    customerId: customer.id,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 2 }],
    paidAmount: 0,
  });
  const billId = (bill as { ok: true; data: { transactionId: string } }).data.transactionId;
  const stockBeforeEdit = (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity ?? 0;
  const belowCostEdit = await editTransaction({
    transactionId: billId,
    items: [{ productId: product.id, quantity: 2, unitPrice: 8 }],
    customerId: customer.id,
    discount: null,
  });
  check("a below-cost edit is rejected", !belowCostEdit.ok && belowCostEdit.error.includes("below cost"));
  eq("rejected edit leaves stock untouched", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeEdit);
  const edited = await editTransaction({
    transactionId: billId,
    items: [{ productId: product.id, quantity: 4, unitPrice: 10 }],
    customerId: customer.id,
    discount: null,
  });
  eq("edited bill re-prices", edited.ok && edited.data.totalAmount, 40);
  eq("edited bill draws the extra stock", (await prisma.product.findUnique({ where: { id: product.id } }))?.stockQuantity, stockBeforeEdit - 2);
  // Balance was Rs. 20 before this bill; the edited bill (Rs. 40, unpaid)
  // brings the khata to Rs. 60.
  eq("edited bill adds the new due to khata", (await prisma.customer.findUnique({ where: { id: customer.id } }))?.currentBalance, 60);
  check("edit wrote an audit row", (await prisma.auditLog.findFirst({ where: { action: "edit_bill" } })) !== null);

  console.log("delivery settlement and drawer reconciliation");
  const shift = await openShift({ cashierName: "Test cashier", openingFloat: 100 });
  if (!shift.ok) throw new Error(shift.error);
  const duplicate = await openShift({ cashierName: "Second cashier", openingFloat: 0 });
  eq("an open shift must be counted before starting another", duplicate.ok, false);

  const delivery = await prisma.deliveryLog.create({
    data: {
      driverName: "Test driver",
      destinationClient: "Test delivery customer",
      itemsSummary: "Test stock",
      totalValue: 80,
      status: "DELIVERED",
    },
  });
  eq("text-only delivery needs a recorded stock cost", (await settleDelivery(delivery.id, "", "ONLINE")).ok, false);
  eq("text-only delivery cannot settle below its declared cost", (await settleDelivery(delivery.id, "", "ONLINE", 81)).ok, false);
  eq("online delivery settles with cost covered", (await settleDelivery(delivery.id, "", "ONLINE", 70)).ok, true);
  eq("online delivery is recorded as a bank payment", await prisma.payment.count({ where: { method: "BANK", amount: 80 } }), 1);
  const deliveryBill = await prisma.transaction.findFirstOrThrow({
    where: { payments: { some: { method: "BANK", amount: 80 } } },
    include: { items: { include: { product: true } } },
  });
  eq("the declared cost is stored on the sale", deliveryBill.unitemizedCost, 70);
  eq("the sale contributes Rs. 10 of gross profit", deliveryBill.totalAmount - (saleCost(deliveryBill) ?? 0), 10);
  eq("a legacy sale without a declared cost is incomplete", saleCost({ items: [], unitemizedCost: null }), null);


  const belowCostDelivery = await prisma.deliveryLog.create({
    data: {
      driverName: "Test driver",
      destinationClient: "Test delivery customer",
      itemsSummary: "One dozen",
      totalValue: 100,
      status: "DELIVERED",
      items: { create: { productId: product.id, quantity: 12, unitName: "Dozen", unitPrice: 100, subtotal: 100 } },
    },
  });
  const settlement = await settleDelivery(belowCostDelivery.id, "", "ONLINE");
  check("itemized delivery cannot settle below cost", !settlement.ok && settlement.error.includes("below cost"));
  eq("rejected settlement leaves delivery open", (await prisma.deliveryLog.findUniqueOrThrow({ where: { id: belowCostDelivery.id } })).status, "DELIVERED");

  const supplier = await prisma.supplier.create({ data: { name: "Test supplier", balance: 50 } });
  eq("supplier cash payment succeeds", (await recordSupplierPayment({ supplierId: supplier.id, amount: 25 })).ok, true);
  const beforeReceipt = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
  const receipt = await adjustStock({ productId: product.id, mode: "PURCHASE", quantity: 2, supplierId: supplier.id, costTotal: 15, purchasePayment: "PAID" });
  eq("cash receipt adds stock", receipt.ok && receipt.data.newStock, beforeReceipt.stockQuantity + 2);
  eq("cash receipt does not increase payables", (await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance, 25);

  const staleCount = await countStock([{ productId: product.id, expected: beforeReceipt.stockQuantity, counted: 0 }]);
  eq("an older count cannot overwrite a receipt", staleCount.ok, false);
  eq("rejecting a stale count preserves stock", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, beforeReceipt.stockQuantity + 2);

  const closed = await closeShift({ shiftId: shift.data.id, countedCash: 60 });
  eq("drawer subtracts supplier cash and excludes online settlement", closed.ok && closed.data.expectedCash, 60);
  eq("a shift cannot be closed twice", (await closeShift({ shiftId: shift.data.id, countedCash: 100 })).ok, false);

  console.log("checkout recovery — one attempt, one sale");
  const retryInput = {
    attemptId: "0".repeat(32),
    type: "RETAIL" as const,
    customerId: null,
    newCustomer: null,
    items: [{ productId: product.id, quantity: 1 }],
    paidAmount: 10,
  };
  const stockBeforeRetry = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity;
  const [original, repeated] = await Promise.all([checkout(retryInput), checkout(retryInput)]);
  if (!original.ok || !repeated.ok) throw new Error("Concurrent retry did not resolve to a saved sale.");
  eq("a duplicate request returns the same bill", original.data.billNumber, repeated.data.billNumber);
  eq("a duplicate request deducts stock once", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeRetry - 1);
  eq("the same reference cannot submit altered tender", (await checkout({ ...retryInput, paidAmount: 12 })).ok, false);
  eq("the saved sale can still be voided", (await voidTransaction(original.data.transactionId)).ok, true);
  const afterVoid = await checkout(retryInput);
  eq("retry after void does not recreate the sale", !afterVoid.ok && afterVoid.code, "SALE_VOIDED");
  eq("retry after void leaves stock restored", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeRetry);

  console.log("supplier orders — partial receipt, retry, and close");
  const orderInput = {
    id: "a".repeat(32),
    supplierId: supplier.id,
    lines: [{ productId: product.id, quantity: 20 }],
  };
  const [placed, retriedOrder] = await Promise.all([saveSupplierOrder(orderInput), saveSupplierOrder(orderInput)]);
  eq("order saves", placed.ok, true);
  eq("order retry returns the same order", retriedOrder.ok && retriedOrder.data.id, orderInput.id);
  eq("changed quantities cannot overwrite a placed order", (await saveSupplierOrder({
    ...orderInput, lines: [{ productId: product.id, quantity: 40 }],
  })).ok, false);
  const line = await prisma.supplierOrderLine.findFirstOrThrow({ where: { orderId: orderInput.id } });
  const balanceBeforeOrder = (await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance;
  eq("placing the order does not add stock", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeRetry);
  const intake = {
    productId: product.id, mode: "PURCHASE" as const, unitName: "Dozen", quantity: 1, costTotal: 60,
    orderReceipt: { lineId: line.id, id: "b".repeat(32) },
  };
  eq("a dozen received adds 12 base units", (await adjustStock(intake)).ok, true);
  eq("the same delivery can be retried", (await adjustStock(intake)).ok, true);
  eq("stock is added once", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeRetry + 12);
  eq("payable is added once to the order supplier", (await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance, balanceBeforeOrder + 60);
  eq("12 of 20 are received", (await prisma.supplierOrderLine.findUniqueOrThrow({ where: { id: line.id } })).receivedQuantity, 12);
  eq("a partial delivery leaves the order open", (await prisma.supplierOrder.findUniqueOrThrow({ where: { id: orderInput.id } })).status, "OPEN");
  const lastReceipt = { ...intake, unitName: "packet", quantity: 8, costTotal: 0, orderReceipt: { lineId: line.id, id: "c".repeat(32) } };
  eq("over-receiving is rejected", (await adjustStock({ ...lastReceipt, quantity: 9 })).ok, false);
  eq("rejecting an over-receipt preserves stock", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeRetry + 12);
  eq("the last 8 units are received", (await adjustStock(lastReceipt)).ok, true);
  eq("the order is fully received", (await prisma.supplierOrder.findUniqueOrThrow({ where: { id: orderInput.id } })).status, "RECEIVED");
  eq("the last receipt can be retried after the order closes", (await adjustStock(lastReceipt)).ok, true);
  eq("20 units total landed on the shelf", (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, stockBeforeRetry + 20);

  const shortOrder = { ...orderInput, id: "d".repeat(32) };
  eq("a second order can be placed", (await saveSupplierOrder(shortOrder)).ok, true);
  const shortLine = await prisma.supplierOrderLine.findFirstOrThrow({ where: { orderId: shortOrder.id } });
  const shortReceipt = { ...lastReceipt, orderReceipt: { lineId: shortLine.id, id: "e".repeat(32) } };
  eq("the second order can receive stock", (await adjustStock(shortReceipt)).ok, true);
  eq("the second order can close short", (await closeSupplierOrder(shortOrder.id)).ok, true);
  eq("the closed order preserves quantities already received", (await prisma.supplierOrderLine.findUniqueOrThrow({ where: { id: shortLine.id } })).receivedQuantity, 8);
  eq("a closed order refuses a new receipt", (await adjustStock({ ...shortReceipt, orderReceipt: { ...shortReceipt.orderReceipt, id: "f".repeat(32) } })).ok, false);

  const vatProduct = await prisma.product.create({
    data: { name: "Small VAT sale", category: "Grains", baseUnit: "kg", stockQuantity: 1, costPrice: 4.2, retailPrice: 5, wholesalePrice: 5 },
  });
  const vatRounded = await checkout({
    ...sale, items: [{ productId: vatProduct.id, quantity: 0.01 }], isPanBill: true, paidAmount: 0.05,
  });
  check("booked VAT rounding cannot take a sale below cost", !vatRounded.ok && vatRounded.error.includes("After VAT"));

  console.log("bulk entry — required phone and shared pack stock");
  const noPhone = await createCustomer({ name: "Missing phone", phone: "", address: "" });
  check("single customer entry requires a phone", !noPhone.ok && noPhone.error.includes("phone"));
  const noCheckoutPhone = await checkout({
    ...sale, newCustomer: { name: "Missing checkout phone", phone: "", address: "" },
    items: [{ productId: vatProduct.id, quantity: 1 }], paidAmount: 5,
  });
  check("checkout customer entry requires a phone", !noCheckoutPhone.ok && noCheckoutPhone.error.includes("phone"));
  const invalidBatch = await importBulkEntries("customers", "Bulk Valid\t9800000123\nBulk Invalid\t");
  check("an invalid customer row is identified", !invalidBatch.ok && invalidBatch.error.includes("Row 2"));
  eq("an invalid batch saves no customers", await prisma.customer.count({ where: { name: "Bulk Valid" } }), 0);
  const validBatch = await importBulkEntries("customers", "Name\tPhone\tAddress\nBulk Valid\t9800000123\tMain Road\nBulk Other\t9800000456");
  eq("two customers save together", validBatch.ok && validBatch.data.count, 2);
  eq("repeating a saved customer is blocked", (await importBulkEntries("customers", "bulk valid\t9800-000123")).ok, false);

  const kitkatRow = "Bulk KitKat\tSnacks\t1000001\tpacket\t35\t50\t120\tBox\t12\t500";
  const anotherRow = "Bulk Biscuit\tSnacks\t1000002\tpacket\t20\t30\t60";
  const productBatch = await importBulkEntries("products", `${kitkatRow}\n${anotherRow}`);
  eq("two products save together", productBatch.ok && productBatch.data.count, 2);
  const kitkat = await prisma.product.findUniqueOrThrow({ where: { barcode: "1000001" } });
  eq("bulk product writes opening stock to the ledger", (await prisma.stockMove.findFirst({ where: { productId: kitkat.id, reason: "OPENING" } }))?.delta, 120);
  const duplicateProduct = await importBulkEntries("products", `Extra\tSnacks\t1000003\tpacket\t20\t30\n${kitkatRow}`);
  check("a repeated barcode identifies its row", !duplicateProduct.ok && duplicateProduct.error.includes("Row 2"));
  eq("duplicate barcode rolls back earlier new products", await prisma.product.count({ where: { barcode: "1000003" } }), 0);
  const retailPack = await checkout({ ...sale, items: [{ productId: kitkat.id, quantity: 1, unitName: "Box" }], paidAmount: 500 });
  eq("an older client can sell a box at the single shop price", retailPack.ok, true);
  if (retailPack.ok) await voidTransaction(retailPack.data.transactionId);
  const fractionalPack = await checkout({
    ...sale, type: "WHOLESALE", items: [{ productId: kitkat.id, quantity: 0.5, unitName: "Box" }], paidAmount: 250,
  });
  eq("wholesale checkout rejects a fractional box", fractionalPack.ok, false);
  const boxSale = await checkout({
    ...sale, type: "WHOLESALE", items: [{ productId: kitkat.id, quantity: 1, unitName: "Box" }], paidAmount: 500,
  });
  eq("wholesale box charges the exact configured price", boxSale.ok && boxSale.data.totalAmount, 500);
  const packetSale = await checkout({ ...sale, items: [{ productId: kitkat.id, quantity: 1 }], paidAmount: 50 });
  eq("packet charges the single shop price", packetSale.ok && packetSale.data.totalAmount, 50);
  eq("one box and one packet deduct 13 from the same stock", (await prisma.product.findUniqueOrThrow({ where: { id: kitkat.id } })).stockQuantity, 107);
  eq("packets keep the same selling price", kitkat.wholesalePrice, 50);
  const packDelivery = await createDeliveryLog({
    driverName: "Test driver", destinationClient: "Test shop", itemsSummary: "One KitKat box", totalValue: 500,
    items: [{ productId: kitkat.id, quantity: 1, unitName: "Box", unitPrice: 500 }],
  });
  eq("delivery can reserve one wholesale box", packDelivery.ok, true);
  const deliveredBox = await prisma.deliveryItem.findFirst({ where: { productId: kitkat.id } });
  eq("delivery reserves 12 packets for one box", deliveredBox?.quantity, 12);
  eq("delivery keeps the exact box price", deliveredBox?.subtotal, 500);


  const crackerRow = [
    "Potato cracker", "Snacks", "1000004", "pcs", "8", "15", "0", "", "", "", "",
    "ct|120|purchase; box|12|wholesale|132; poka|24|wholesale|264; mala|6|retail|80",
  ].join("\t");
  eq("one bulk product can define four independent pack sizes", (await importBulkEntries("products", crackerRow)).ok, true);
  const cracker = await prisma.product.findUniqueOrThrow({ where: { barcode: "1000004" } });
  const receiptInput = { productId: cracker.id, mode: "PURCHASE" as const };
  eq("one carton adds 120 pieces", (await adjustStock({ ...receiptInput, quantity: 1, unitName: "ct", costTotal: 960 })).ok, true);
  eq("two cheaper boxes can be received separately", (await adjustStock({ ...receiptInput, quantity: 2, unitName: "box", costTotal: 120 })).ok, true);
  const receivedCracker = await prisma.product.findUniqueOrThrow({ where: { id: cracker.id } });
  eq("carton and box receipts share stock", receivedCracker.stockQuantity, 144);
  eq("the actual supplier bill drives weighted cost", receivedCracker.costPrice, 7.5);
  const crackerItems = [{ productId: cracker.id, quantity: 1, unitName: "ct" }];
  const receiveOnlyQuote = await getCartPrices({ items: crackerItems, customerId: null, type: "WHOLESALE", vat: false });
  eq("receiving-only carton is unavailable at wholesale checkout", receiveOnlyQuote.ok, false);
  const retailMala = await checkout({
    ...sale, items: [{ productId: cracker.id, quantity: 1, unitName: "mala" }], paidAmount: 80,
  });
  eq("a full mala can be sold without a piece sale", retailMala.ok && retailMala.data.totalAmount, 80);
  const wholesalePoka = await checkout({
    ...sale, type: "WHOLESALE", items: [{ productId: cracker.id, quantity: 1, unitName: "poka" }], paidAmount: 264,
  });
  eq("wholesale checkout can sell a poka", wholesalePoka.ok && wholesalePoka.data.totalAmount, 264);
  eq("all pack sales draw down the same piece stock", (await prisma.product.findUniqueOrThrow({ where: { id: cracker.id } })).stockQuantity, 114);

  console.log("pricing — owner policy, quote precedence, and personalised offers");
  const rice = await prisma.product.create({
    data: {
      name: "Pricing Rice", category: "Grains", baseUnit: "kg", stockQuantity: 25,
      costPrice: 87, retailPrice: 105, wholesalePrice: 100,
      units: { create: { name: "5 kg bag", factor: 5 } },
    },
  });
  const buyer = await prisma.customer.create({ data: { name: "Pricing Test Customer", address: "" } });
  async function savePricing(values: Record<string, string>) {
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.set(key, value);
    return savePricingSetting({}, form);
  }
  eq("owner saves a minimum profit", (await savePricing({ action: "policy", minimumProfit: "5", introductoryDiscountPercent: "4" })).saved, true);
  eq("owner creates a price category", (await savePricing({ action: "category", name: "Wholesale" })).saved, true);
  const config = await prisma.appSetting.findUniqueOrThrow({ where: { key: "pricing" } });
  const categoryId = JSON.parse(config.value).categories[0].id as string;
  eq("owner assigns a category", (await savePricing({ action: "assignment", customerId: buyer.id, categoryId })).saved, true);

  const rule = { action: "rule", productId: rice.id, createdBy: "Test owner" };
  eq("owner saves a quantity tier", (await savePricing({ ...rule, kind: "quantity", price: "101", minimumQuantity: "5" })).saved, true);
  eq("owner saves a category price", (await savePricing({ ...rule, kind: "category", price: "100", categoryId })).saved, true);
  eq("owner saves a customer rule", (await savePricing({ ...rule, kind: "customer", price: "99", customerId: buyer.id, minimumQuantity: "10" })).saved, true);
  eq("owner saves a customer agreement", (await savePricing({ ...rule, kind: "agreement", price: "98", customerId: buyer.id, minimumQuantity: "5" })).saved, true);
  eq("owner saves a historical expired agreement", (await savePricing({
    ...rule, kind: "agreement", price: "97", customerId: buyer.id, minimumQuantity: "10", endsOn: "2000-01-01",
  })).saved, true);
  check("a new rule below the floor is rejected", !!(await savePricing({ ...rule, kind: "retail", price: "91" })).error);

  const riceBag = { productId: rice.id, unitName: "5 kg bag", quantity: 1 };
  const quoteInput = { items: [riceBag], customerId: buyer.id, type: "RETAIL" as const, vat: false };
  const quoted = await getCartPrices(quoteInput);
  if (!quoted.ok) throw new Error(quoted.error);
  const agreement = quoted.data[0];
  eq("agreement wins at 5 kg", agreement.normalRate, 490);
  eq("minimum rate reflects the pack size", agreement.floorRate, 460);
  eq("an agreement suppresses a first-visit suggestion", agreement.suggestedRate, null);
  const splitQuote = await getCartPrices({ ...quoteInput, items: [riceBag, { productId: rice.id, quantity: 5 }] });
  eq("mixed pack and base quantities use the combined threshold", splitQuote.ok && splitQuote.data[1].normalRate, 98);
  const walkIn = await getCartPrices({ ...quoteInput, customerId: null });
  eq("walk-in gets the quantity tier", walkIn.ok && walkIn.data[0].normalRate, 505);
  const firstVisit = await getCartPrices({ ...quoteInput, items: [{ productId: rice.id, quantity: 2 }] });
  eq("category price wins below the agreement threshold", firstVisit.ok && firstVisit.data[0].normalRate, 100);
  eq("first visit can receive an optional suggestion", firstVisit.ok && firstVisit.data[0].suggestedRate, 96);

  const offerInput = {
    ...sale,
    customerId: buyer.id,
    items: [{ productId: rice.id, quantity: 2 }],
    paidAmount: 192,
  };
  if (!firstVisit.ok) throw new Error(firstVisit.error);
  const suggestion = await checkout({
    ...offerInput,
    items: [{ ...offerInput.items[0], pricing: { choice: "suggested", token: firstVisit.data[0].token } }],
  });
  eq("cashier can explicitly apply a suggestion", suggestion.ok && suggestion.data.totalAmount, 192);
  const repeat = await checkout({ ...offerInput, items: [{ ...offerInput.items[0], unitPrice: 96 }] });
  eq("cashier can enter a valid manual price", repeat.ok && repeat.data.totalAmount, 192);
  const historyQuote = await getCartPrices({ ...quoteInput, items: offerInput.items });
  eq("a repeat customer gets a suggestion from comparable purchases", historyQuote.ok && historyQuote.data[0].suggestionBasis, "Recent purchases");
  const saleEvents = await prisma.auditLog.findMany({ where: { action: "pricing_sale" } });
  check("the sale records the chosen suggestion and final price", saleEvents.some((event) => {
    const detail = JSON.parse(event.detail ?? "{}");
    return detail.customerId === buyer.id && detail.lines?.[0].choice === "suggested" && detail.lines[0].finalUnitPrice === 96;
  }));

  eq("a new lot with landed costs is received", (await adjustStock({
    productId: rice.id, mode: "PURCHASE", quantity: 21, supplierId: supplier.id, costTotal: 2_100, landedCost: 210,
  })).ok, true);
  const landedStock = await prisma.product.findUniqueOrThrow({ where: { id: rice.id } });
  eq("weighted stock cost includes landed costs", landedStock.costPrice, 98.5);
  const stale = await checkout({
    ...sale, customerId: buyer.id, paidAmount: 490,
    items: [{ ...riceBag, pricing: { choice: "standard", token: agreement.token } }],
  });
  eq("a cost change invalidates the cashier's quote", !stale.ok && stale.code, "PRICING_CHANGED");
  const refreshed = await getCartPrices(quoteInput);
  check("an agreement below the current floor is flagged", refreshed.ok && !!refreshed.data[0].issue && refreshed.data[0].suggestedRate === null);
  eq("stock with missing purchase cost can still be received", (await adjustStock({ productId: rice.id, mode: "PURCHASE", quantity: 1 })).ok, true);
  eq("an uncosted lot makes the combined stock cost unknown", (await prisma.product.findUniqueOrThrow({ where: { id: rice.id } })).costPrice, 0);
  const uncosted = await checkout({ ...sale, items: [{ productId: rice.id, quantity: 1 }], paidAmount: 105 });
  check("checkout requires a known cost", !uncosted.ok && uncosted.error.includes("Record a cost"));

  if (failures > 0) {
    console.log(`checkout/void tests: ${failures} FAILURES`);
    process.exitCode = 1;
  } else {
    console.log("all checkout/void money tests passed");
  }
} finally {
  await prisma.$disconnect();
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(scratch + suffix, { force: true });
  }
}

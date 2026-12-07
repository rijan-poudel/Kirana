import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "kirana-physical-"));
process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;
execFileSync(process.execPath, ["scripts/db-push.mjs", "--skip-generate"], { env: process.env, stdio: "pipe" });
const { default: prisma, prismaReady } = await import("@/lib/prisma");
await prismaReady;
const { postStockMovement } = await import("@/lib/stock-movement");
const { postStockDelta } = await import("@/lib/stock-balance");
const { createProduct, countStock, setProductArchived, checkout, getCartPrices, deleteProduct, voidTransaction, processReturn } = await import("@/actions/shop-actions");
try {
  const product = await prisma.product.create({ data: { name: "Noodles", category: "Food", baseUnit: "packet", stockQuantity: 0, retailPrice: 20, wholesalePrice: 20, costPrice: 10, units: { create: { name: "carton", factor: 24 } } } });
  const input = { operationId: "a".repeat(32), kind: "STOCK_IN" as const, note: "", lines: [{ productId: product.id, unitName: "carton", factor: 24, quantity: 2 }, { productId: product.id, unitName: "packet", factor: 1, quantity: 5 }] };
  const post = (value: typeof input | (Omit<typeof input, "kind"> & { kind: "STOCK_OUT" })) => prisma.$transaction(tx => postStockMovement(tx, value));
  assert.equal((await post(input)).duplicate, false);
  assert.equal((await post(input)).duplicate, true);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 53);
  assert.equal(await prisma.stockMove.count(), 2);
  assert.equal(await prisma.purchaseBill.count(), 0);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).costPrice, 10);
  assert.equal(await prisma.transaction.count(), 0);
  await assert.rejects(post({ ...input, lines: [input.lines[0]] }), /belongs to another/);
  await assert.rejects(post({ ...input, operationId: "b".repeat(32), kind: "STOCK_OUT", note: "Test", lines: [{ ...input.lines[1], quantity: 10 }, { ...input.lines[1], quantity: 100 }] }), /insufficient/);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 53);
  assert.equal(await prisma.stockMove.count(), 2);
  await assert.rejects(post({ ...input, operationId: "c".repeat(32), lines: [{ ...input.lines[0], factor: 25 }] }), /changed/);
  await assert.rejects(post({ ...input, operationId: "d".repeat(32), lines: [{ ...input.lines[1], quantity: 0.5 }] }), /valid quantity/);
  await post({ ...input, operationId: "e".repeat(32), kind: "STOCK_OUT", note: "Used in shop", lines: [{ ...input.lines[1], quantity: 3 }] });
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 50);
  assert.equal((await prisma.stockMove.aggregate({ _sum: { delta: true } }))._sum.delta, 50);
  assert.equal(await prisma.auditLog.count(), 2);
  // Shared balance writer must reject stale snapshots and roll back when
  // ledger insertion fails, including the legacy billing callers.
  await assert.rejects(prisma.$transaction(tx => postStockDelta(tx, {
    productId: product.id, delta: -1, reason: "SALE",
  }, { expected: 53 })), /Stock changed/);
  await assert.rejects(prisma.$transaction(tx => postStockDelta(tx, {
    id: input.operationId, productId: product.id, delta: 1, reason: "RETURN",
  })));
  await assert.rejects(prisma.$transaction(tx => postStockDelta(tx, {
    productId: product.id, delta: -51, reason: "SALE",
  })), /Not enough stock/);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 50);
  assert.equal((await prisma.stockMove.aggregate({ _sum: { delta: true } }))._sum.delta, 50);
  const countLines = [{ productId: product.id, counted: 48, expected: 50 }];
  const countId = "f".repeat(32);
  const firstCount = await countStock(countLines, "Shelf", countId);
  assert.deepEqual(firstCount, { ok: true, data: { applied: 1, unchanged: 0 } });
  // An intervening movement must not be overwritten by a lost-response retry.
  await prisma.$transaction(tx => postStockDelta(tx, { productId: product.id, delta: -1, reason: "SALE" }));
  assert.deepEqual(await countStock(countLines, "Shelf", countId), firstCount);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 47);
  assert.equal(await prisma.stockMove.count({ where: { refId: "count-" + countId } }), 1);
  assert.equal(await prisma.auditLog.count({ where: { id: "count-" + countId } }), 1);
  assert.equal((await countStock(countLines, "Different note", countId)).ok, false);
  assert.equal((await countStock([{ productId: product.id, counted: 47, expected: 50 }], "Stale", "1".repeat(32))).ok, false);
  const matchingLines = [{ productId: product.id, counted: 47, expected: 47 }];
  const matchingId = "2".repeat(32);
  const matchingCount = await countStock(matchingLines, "Matched shelf", matchingId);
  assert.deepEqual(matchingCount, { ok: true, data: { applied: 0, unchanged: 1 } });
  await prisma.$transaction(tx => postStockDelta(tx, { productId: product.id, delta: -1, reason: "SALE" }));
  assert.deepEqual(await countStock(matchingLines, "Matched shelf", matchingId), matchingCount);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 46);
  const stalePackCount = await countStock([{ productId: product.id, counted: 45, expected: 46, pack: { name: "carton", factor: 25 } }], "Changed pack", "3".repeat(32));
  assert.equal(stalePackCount.ok, false);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 46);
  const stockOnly = await createProduct({ inventoryOnly: true, name: "Unpriced piece", category: "General", barcode: "", baseUnit: "pcs", openingStock: 4, wholesalePrice: 0, retailPrice: 0, costPrice: 0, lowStockAt: 1, sellAs: "WHOLESALE", units: [] });
  assert.equal(stockOnly.ok, true);
  if (stockOnly.ok) {
    const item = await prisma.product.findUniqueOrThrow({ where: { id: stockOnly.data.id } });
    assert.equal(item.stockQuantity, 4);
    assert.equal(item.wholesalePrice, 0);
    assert.equal(await prisma.stockMove.count({ where: { productId: item.id, reason: "OPENING" } }), 1);
  }
  const { loadReorderDemand } = await import("@/lib/reorder-demand");
  const sale = await prisma.transaction.create({ data: { type: "RETAIL", totalAmount: 200, paidAmount: 200, paymentStatus: "PAID", items: { create: { productId: product.id, quantity: 10, unitPrice: 20, subtotal: 200 } } } });
  await prisma.returnRecord.create({ data: { transactionId: sale.id, totalRefund: 60, refundMethod: "CASH", items: { create: [
    { productId: product.id, quantity: 2, unitPrice: 20, subtotal: 40, restock: true },
    { productId: product.id, quantity: 1, unitPrice: 20, subtotal: 20, restock: false },
  ] } } });
  await prisma.transaction.create({ data: { type: "RETAIL", totalAmount: 100, paidAmount: 100, paymentStatus: "PAID", cancelledAt: new Date(), items: { create: { productId: product.id, quantity: 5, unitPrice: 20, subtotal: 100 } } } });
  const demand = await loadReorderDemand(prisma, new Date(Date.now() - 30 * 86400000));
  assert.equal(demand.get(product.id), 11, "10 sales minus 2 restocked returns plus 3 standalone issues");
  const { GET } = await import("../app/api/export/route.ts");
  const { nepalDateKey } = await import("@/lib/nepal-billing-date");
  const day = nepalDateKey(new Date());
  const exportHistory = (query: string) => GET({ nextUrl: new URL("http://localhost/api/export?kind=stock-history&" + query) } as Parameters<typeof GET>[0]);
  await prisma.$transaction(tx => postStockDelta(tx, { productId: product.id, delta: -1, reason: "DAMAGE", note: " =1+1" }));
  const exportResult = await exportHistory(new URLSearchParams({ product: product.id, from: day, to: day, reason: "DAMAGE" }).toString());
  assert.equal(exportResult.status, 200);
  const csv = await exportResult.text();
  assert.match(csv, /Movement ID,Date/);
  assert.match(csv, /Noodles/);
  assert.match(csv, /' =1\+1/);
  assert.doesNotMatch(csv, /STOCK_IN|STOCK_OUT/);
  assert.equal((await exportHistory("from=2026-02-30&to=2026-03-01")).status, 400);
  assert.equal((await exportHistory("reason=invalid")).status, 400);
  await prisma.stockMove.create({ data: { productId: product.id, delta: 1, reason: "STOCK_IN", note: "Before Nepal midnight", createdAt: new Date("2026-12-06T18:14:59Z") } });
  await prisma.stockMove.create({ data: { productId: product.id, delta: 1, reason: "STOCK_IN", note: "At Nepal midnight", createdAt: new Date("2026-12-06T18:15:00Z") } });
  const midnightCsv = await (await exportHistory("from=2026-12-07&to=2026-12-07")).text();
  assert.match(midnightCsv, /At Nepal midnight/);
  assert.doesNotMatch(midnightCsv, /Before Nepal midnight/);
  // Product lifecycle preserves every transaction/movement and fails closed
  // for stale drafts or direct action calls.
  const archived = await prisma.product.create({ data: { name: "Discontinued packet", barcode: "ARCHIVE-TEST", category: "Food", baseUnit: "packet", stockQuantity: 0, retailPrice: 20, wholesalePrice: 20 } });
  await prisma.$transaction(tx => postStockDelta(tx, { productId: archived.id, delta: 2, reason: "STOCK_IN" }));
  assert.equal((await setProductArchived(archived.id, true)).ok, false);
  await prisma.$transaction(tx => postStockDelta(tx, { productId: archived.id, delta: -2, reason: "SALE" }));
  const supplier = await prisma.supplier.create({ data: { name: "Archive test supplier" } });
  const { saveSupplierOrder } = await import("@/actions/supplier-order-actions");
  const orderInput = { id: "4".repeat(32), supplierId: supplier.id, lines: [{ productId: archived.id, quantity: 2 }] };
  assert.equal((await saveSupplierOrder(orderInput)).ok, true);
  assert.equal((await setProductArchived(archived.id, true)).ok, false);
  await prisma.supplierOrder.update({ where: { id: orderInput.id }, data: { status: "CLOSED" } });
  const delivery = await prisma.deliveryLog.create({ data: { destinationClient: "Archive test client", driverName: "Driver", itemsSummary: "Test", status: "PENDING", totalValue: 20, items: { create: { productId: archived.id, quantity: 1, unitName: "packet", unitPrice: 20, subtotal: 20 } } } });
  assert.equal((await setProductArchived(archived.id, true)).ok, false);
  await prisma.deliveryLog.update({ where: { id: delivery.id }, data: { status: "CANCELLED" } });
  assert.equal((await setProductArchived(archived.id, true)).ok, true);
  assert.equal((await setProductArchived(archived.id, true)).ok, true);
  assert.equal(await prisma.auditLog.count({ where: { action: "product_archive" } }), 1);
  assert.equal(await prisma.stockMove.count({ where: { productId: archived.id } }), 2);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: archived.id } })).barcode, "ARCHIVE-TEST");
  assert.equal((await deleteProduct(archived.id)).ok, false);
  assert.equal((await countStock([{ productId: archived.id, counted: 0, expected: 0 }], "Archived", "5".repeat(32))).ok, false);
  assert.equal((await saveSupplierOrder({ ...orderInput, id: "6".repeat(32) })).ok, false);
  assert.equal((await saveSupplierOrder(orderInput)).ok, true, "existing order retry still resolves after archive");
  assert.equal((await getCartPrices({ items: [{ productId: archived.id, quantity: 1 }], customerId: null, type: "RETAIL", vat: false })).ok, false);
  assert.equal((await checkout({ type: "RETAIL", customerId: null, newCustomer: null, items: [{ productId: archived.id, quantity: 1 }], paidAmount: 20 })).ok, false);
  await assert.rejects(prisma.$transaction(tx => postStockDelta(tx, { productId: archived.id, delta: 1, reason: "PURCHASE" })), /archived/);
  assert.equal((await setProductArchived(archived.id, false)).ok, true);
  assert.equal((await setProductArchived(archived.id, true)).ok, true);
  const archivedSale = await prisma.transaction.create({ data: { type: "RETAIL", totalAmount: 20, paidAmount: 20, paymentStatus: "PAID", items: { create: { productId: archived.id, quantity: 1, unitPrice: 20, subtotal: 20 } } } });
  assert.equal((await voidTransaction(archivedSale.id, "Archive reversal test")).ok, true);
  const reversed = await prisma.product.findUniqueOrThrow({ where: { id: archived.id } });
  assert.equal(reversed.archivedAt, null);
  assert.equal(reversed.stockQuantity, 1);
  await prisma.$transaction(tx => postStockDelta(tx, { productId: archived.id, delta: -1, reason: "STOCK_OUT" }));
  assert.equal((await setProductArchived(archived.id, true)).ok, true);
  const returnSale = await prisma.transaction.create({ data: { type: "RETAIL", totalAmount: 20, paidAmount: 20, paymentStatus: "PAID", items: { create: { productId: archived.id, quantity: 1, unitPrice: 20, subtotal: 20 } } } });
  assert.equal((await processReturn({ transactionId: returnSale.id, refundMethod: "CASH", items: [{ productId: archived.id, quantity: 1, unitPrice: 20 }] })).ok, true);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: archived.id } })).archivedAt, null);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: archived.id } })).stockQuantity, 1);
  const { setOwnerPin, lockOwnerPin } = await import("@/actions/security-actions");
  assert.equal((await setOwnerPin("123456", "123456")).ok, true);
  await lockOwnerPin();
  assert.equal((await exportHistory("")).status, 403);
  assert.equal((await setProductArchived(archived.id, true)).ok, false);
  console.log("Physical stock movement: conversion, replay, atomic rollback, stale units, quantities and financial isolation passed.");
} finally {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}

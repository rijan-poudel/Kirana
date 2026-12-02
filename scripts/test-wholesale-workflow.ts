/** Wholesale purchase → stock → sale → reversal, using a disposable database. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-wholesale-"));
process.env.DATABASE_URL = `file:${path.join(directory, "shop.db")}`;
process.env.KIRANA_DATA_DIR = directory;
execFileSync(process.execPath, ["scripts/db-push.mjs", "--skip-generate"], { env: process.env, stdio: "pipe" });
const { default: prisma, prismaReady } = await import("@/lib/prisma");
await prismaReady;
const { previewSalesBillNumber, createProduct, receiveStock, checkout, getCartPrices, voidTransaction, createDeliveryLog, cancelDelivery, updateProduct, countStock, searchReturnableBills, processReturn, adjustStock } = await import("@/actions/shop-actions");
const { saveSupplierOrder } = await import("@/actions/supplier-order-actions");
const { sellingUnits, catalogSellingRate, sellingPrice, sellingPricePerStockUnit } = await import("@/lib/selling-units");
const { bulkProduct, parseBulkRows } = await import("@/lib/bulk-entry");
function ok<T>(result: import("@/lib/types").ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
try {
  const legacyDb = new DatabaseSync(path.join(directory, "legacy.db"));
  try {
    legacyDb.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE Supplier (id TEXT PRIMARY KEY);
      CREATE TABLE Product (id TEXT PRIMARY KEY, stockQuantity REAL);
      CREATE TABLE StockMove (id TEXT PRIMARY KEY, productId TEXT, supplierId TEXT, reason TEXT, createdAt TEXT);
      INSERT INTO Supplier VALUES ('old'), ('latest');
      INSERT INTO Product VALUES ('tracked', 100), ('unlinked', 20);
      INSERT INTO StockMove VALUES
        ('1', 'tracked', 'old', 'PURCHASE', '2026-01-01'),
        ('2', 'tracked', 'latest', 'PURCHASE', '2026-02-01'),
        ('3', 'tracked', 'old', 'SALE', '2026-03-01');
    `);
    legacyDb.exec(fs.readFileSync("prisma/migrations/20261117000000_wholesale_supplier/migration.sql", "utf8"));
    assert.equal(legacyDb.prepare("SELECT supplierId FROM Product WHERE id = 'tracked'").get()?.supplierId, "latest");
    assert.equal(legacyDb.prepare("SELECT stockQuantity FROM Product WHERE id = 'tracked'").get()?.stockQuantity, 100);
    assert.equal(legacyDb.prepare("SELECT supplierId FROM Product WHERE id = 'unlinked'").get()?.supplierId, null);
    legacyDb.exec("DELETE FROM Supplier WHERE id = 'latest'");
    assert.equal(legacyDb.prepare("SELECT supplierId FROM Product WHERE id = 'tracked'").get()?.supplierId, null);
    legacyDb.exec("CREATE TABLE SupplierOrderLine (id TEXT PRIMARY KEY, quantity REAL, receivedQuantity REAL); INSERT INTO SupplierOrderLine VALUES ('old-order', 24, 12);");
    legacyDb.exec(fs.readFileSync("prisma/migrations/20261118000000_supplier_order_packs/migration.sql", "utf8"));
    const oldOrder = legacyDb.prepare("SELECT * FROM SupplierOrderLine").get();
    assert.equal(oldOrder?.quantity, 24);
    assert.equal(oldOrder?.receivedQuantity, 12);
    assert.equal(oldOrder?.unitName, "");
    assert.equal(oldOrder?.unitFactor, 1);
  } finally { legacyDb.close(); }
  // Existing installations may have already voided their highest receipt.
  await prisma.auditLog.create({ data: { action: "void", summary: "Legacy receipt", detail: JSON.stringify({ billNumber: "99999" }) } });
  assert.match(ok(await previewSalesBillNumber()), /^\d{4}\/\d{2}-00001$/);
  const { issueNumber, previewNumber } = await import("@/lib/bill-sequence");
  assert.equal(await previewNumber(prisma, "sale", new Date("2026-07-16T18:14:59Z")), "2082/83-00001");
  assert.equal(await previewNumber(prisma, "sale", new Date("2026-07-16T18:15:00Z")), "2083/84-00001");
  assert.equal(await previewNumber(prisma, "purchase"), "00001");
  await assert.rejects(prisma.$transaction(async tx => {
    assert.equal(await issueNumber(tx, "purchase"), "00001");
    throw new Error("Rollback test");
  }), /Rollback test/);
  assert.equal(await previewNumber(prisma, "purchase"), "00001");
  const supplier = await prisma.supplier.create({ data: { name: "KitKat distributor" } });
  const input = {
    name: "KitKat 12-piece packet", category: "Chocolate", barcode: "", baseUnit: "packet",
    retailPrice: 99, wholesalePrice: 40, costPrice: 0, sellAs: "BOTH" as const,
    openingStock: 0, lowStockAt: 5, supplierId: supplier.id,
    units: [{ name: "Box", factor: 6, usage: "WHOLESALE", wholesalePrice: 220 }, { name: "Carton", factor: 12, usage: "WHOLESALE", wholesalePrice: 440 }],
  };
  const { id } = ok(await createProduct(input));
  let product = await prisma.product.findUniqueOrThrow({ where: { id }, include: { units: true } });
  assert.equal(product.supplierId, supplier.id);
  assert.equal(product.retailPrice, 40, "one price, even through an older client");
  assert.equal(product.sellAs, "WHOLESALE");
  const lines = [{ name: input.name, productId: id, quantity: 2, unitName: "Carton", costTotal: 600 }];
  const batch = { supplierId: supplier.id, supplierBillNo: "INV-001", paidAmount: 200, bill: { operationId: "a".repeat(32), total: 600, date: "2026-11-17" } };
  ok(await receiveStock(lines, batch));
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 24);
  assert.equal((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance, 400);
  assert.equal(await prisma.supplierPayment.count(), 1);
  const bill = await prisma.purchaseBill.findFirstOrThrow();
  assert.equal(bill.totalAmount, 600);
  assert.equal(bill.billDateAd?.toISOString().slice(0, 10), "2026-11-17");
  assert.equal(await prisma.stockMove.count({ where: { purchaseBillId: bill.id } }), 1);
  ok(await receiveStock(lines, batch));
  assert.equal(await prisma.supplierPayment.count(), 1, "retry cannot pay twice");
  const duplicate = await receiveStock(lines, { ...batch, bill: { ...batch.bill, operationId: "b".repeat(32) } });
  assert.equal(duplicate.ok, false, "the same invoice cannot receive stock twice");
  const mismatch = await receiveStock(lines, { ...batch, supplierBillNo: "INV-BAD", bill: { operationId: "c".repeat(32), total: 650 } });
  assert.equal(mismatch.ok, false);
  assert.equal(await prisma.purchaseBill.count(), 1, "mismatch rolls back invoice, stock and payments");
  assert.equal(await prisma.supplierPayment.count(), 1);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 24);
  const baseSale = { type: "RETAIL" as const, customerId: null, newCustomer: null };
  const sale = ok(await checkout({ ...baseSale, attemptId: "d".repeat(32), items: [{ productId: id, quantity: 2, unitName: "Box" }], paidAmount: 440 }));
  const { prepareReceiptPrint } = await import("@/actions/receipt-actions");
  const firstPrint = ok(await prepareReceiptPrint(sale.transactionId));
  assert.equal(firstPrint.label, "Original · सक्कल");
  assert.equal(firstPrint.receipt.items[0].quantity, 2);
  assert.equal(firstPrint.receipt.items[0].unitName, "Box");
  const { GET } = await import("../app/api/export/route.ts");
  const { nepalDateKey } = await import("@/lib/nepal-billing-date");
  const saleDate = nepalDateKey(new Date(firstPrint.receipt.createdAt));
  const exportSales = async () => {
    const nextUrl = new URL(`http://localhost/api/export?kind=transactions&from=${saleDate}&to=${saleDate}`);
    const response = await GET({ nextUrl } as Parameters<typeof GET>[0]);
    assert.equal(response.status, 200);
    return response.text();
  };
  await prisma.product.update({ where: { id }, data: { name: "Renamed packet" } });
  assert.ok((await exportSales()).includes("2 KitKat 12-piece packet (Box)"));
  await prisma.product.update({ where: { id }, data: { name: input.name } });
  await prisma.appSetting.upsert({ where: { key: "shopName" }, update: { value: "Changed shop" }, create: { key: "shopName", value: "Changed shop" } });
  const copies = await Promise.all([prepareReceiptPrint(sale.transactionId), prepareReceiptPrint(sale.transactionId)]);
  assert.deepEqual(copies.map(copy => ok(copy).label).sort(), ["Copy of Original · प्रतिलिपि 1", "Copy of Original · प्रतिलिपि 2"]);
  assert.deepEqual(ok(copies[0]).receipt, firstPrint.receipt);
  assert.equal(sale.type, "WHOLESALE", "every new sale uses the single shop flow");
  assert.equal(sale.totalAmount, 440);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 12);
  const fractional = await checkout({ ...baseSale, items: [{ productId: id, quantity: 0.5, unitName: "packet" }], paidAmount: 20 });
  assert.equal(fractional.ok, false, "packets cannot be split into individual pieces");
  const customer = await prisma.customer.create({ data: { name: "Buyer shop", address: "Gaindakot", pan: "123456789" } });
  const credit = ok(await checkout({ ...baseSale, customerId: customer.id, items: [{ productId: id, quantity: 3 }], paidAmount: 20 }));
  await prisma.customer.update({ where: { id: customer.id }, data: { name: "Updated buyer", pan: "987654321" } });
  const originalBuyer = ok(await prepareReceiptPrint(credit.transactionId)).receipt;
  assert.ok((await exportSales()).includes("Buyer shop,3 KitKat 12-piece packet (packet)"));
  assert.equal(originalBuyer.customerLabel, "Buyer shop");
  assert.equal(originalBuyer.buyerPan, "123456789");
  assert.equal(credit.totalAmount, 120);
  assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance, 100);
  const afterCredit = ok(await previewSalesBillNumber());
  ok(await voidTransaction(credit.transactionId, "Incorrect entry"));
  assert.match(ok(await prepareReceiptPrint(credit.transactionId)).label, /CANCELLED.*Incorrect entry/);
  assert.equal((await voidTransaction(credit.transactionId, "second cancellation")).ok, false);
  const day = nepalDateKey(new Date(credit.createdAt!));
  const request = { nextUrl: new URL(`http://localhost/api/export?kind=pan-register&from=${day}&to=${day}`) };
  const response = await GET(request as import("next/server").NextRequest);
  assert.equal(response.status, 200);
  const register = await response.text();
  const cancelledRow = register.split("\r\n").find(row => row.includes(credit.transactionId));
  assert.ok(cancelledRow);
  assert.ok(cancelledRow.includes("Buyer shop,123456789,120,0,0,0,120,Not submitted,Yes,No"));
  assert.ok(cancelledRow.endsWith("Incorrect entry"));
  for (const [format, mime] of [["xml", "application/xml"], ["print", "text/html"]]) {
    request.nextUrl.searchParams.set("format", format);
    const alternate = await GET(request as import("next/server").NextRequest);
    assert.ok(alternate.headers.get("content-type")?.startsWith(mime));
    assert.ok((await alternate.text()).includes("Incorrect entry"));
  }
  assert.equal(ok(await previewSalesBillNumber()), afterCredit, "voiding the latest sale must not recycle its number");
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 12);
  assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).currentBalance, 0);
  const dispatch = ok(await createDeliveryLog({ driverName: "Driver", destinationClient: "Buyer shop", itemsSummary: "One box", totalValue: 220, items: [{ productId: id, quantity: 1, unitName: "Box", unitPrice: 220 }] }));
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 6);
  ok(await cancelDelivery(dispatch.id));
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 12);
  const legacy = await prisma.product.create({ data: { name: "Old piece stock", category: "Old", baseUnit: "pcs", retailPrice: 10, wholesalePrice: 8, costPrice: 5, stockQuantity: 100, units: { create: { name: "Box", factor: 10, wholesalePrice: 80 } } }, include: { units: true } });
  assert.deepEqual(sellingUnits(legacy, "retail").map((unit) => unit.name), ["Box"]);
  assert.equal((await getCartPrices({ items: [{ productId: legacy.id, quantity: 1 }], customerId: null, type: "RETAIL", vat: false })).ok, false);
  assert.equal(catalogSellingRate(legacy, "Box", "retail"), 80);
  const legacyBoxSale = ok(await checkout({ ...baseSale, items: [{ productId: legacy.id, quantity: 1, unitName: "Box" }], paidAmount: 80 }));
  await prisma.transaction.update({ where: { id: legacyBoxSale.transactionId }, data: { receiptSnapshot: null } });
  assert.ok((await exportSales()).includes("10 Old piece stock (pcs)"));
  const returnable = ok(await searchReturnableBills(legacyBoxSale.transactionId))[0].items[0];
  assert.equal(returnable.returnUnitFactor, 10);
  assert.equal(returnable.returnUnitName, "Box");
  assert.equal(returnable.quantity / returnable.returnUnitFactor, 1);
  const returnedBox = ok(await processReturn({
    transactionId: legacyBoxSale.transactionId, refundMethod: "CASH",
    items: [{ productId: legacy.id, quantity: returnable.returnUnitFactor, unitPrice: returnable.unitPrice }],
  }));
  assert.equal(returnedBox.totalRefund, 80);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: legacy.id } })).stockQuantity, 100);
  await prisma.product.update({ where: { id }, data: { retailPrice: 99 } });
  ok(await updateProduct(id, { ...input, category: "Chocolate bars" }));
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).retailPrice, 99);
  const changedUnit = await updateProduct(id, { ...input, baseUnit: "carton" });
  assert.equal(changedUnit.ok, false, "existing stock cannot be silently re-denominated");
  const imported = bulkProduct(["Imported", "Chocolate", "", "packet", "20", "30", "10", "Carton", "12", "350"]);
  assert.equal(imported.wholesalePrice, 30);
  assert.equal(imported.sellAs, "WHOLESALE");
  const oldTemplate = "Product\tCategory\tBarcode\tBase unit\tCost / unit\tRetail / unit\tOpening units\tPack name\tUnits / pack\tWholesale / pack\tWholesale / unit\tExtra packs\tStock counted in\nImported\tChocolate\t\tpacket\t20\t30\t10";
  assert.equal(parseBulkRows("products", oldTemplate).length, 1, "previous product templates remain importable");
  const oldPack = bulkProduct(["Old pack", "Chocolate", "", "packet", "20", "30", "10", "", "", "", "", "Box|12|BOTH|360|330"]);
  assert.equal(oldPack.units[0].retailPrice, null, "a legacy extra pack has a single preview price");
  assert.equal(oldPack.units[0].wholesalePrice, 330);
  const packOnly = { baseUnit: "packet", retailPrice: 0, wholesalePrice: 0,
    units: [{ name: "Carton", factor: 12, usage: "WHOLESALE", wholesalePrice: 1200 }] };
  assert.deepEqual(sellingPrice(packOnly), { unit: "Carton", factor: 12, price: 1200 });
  assert.equal(sellingPricePerStockUnit(packOnly) * 24, 2400, "two cartons remain fully valued when there is no packet price");
  assert.equal(sellingPrice({ ...packOnly, units: [] }), null, "an unpriced product cannot print a zero-price label");
  assert.equal(sellingPrice({ ...packOnly, baseUnit: "pcs", units: [] }), null, "piece-only products cannot print a piece price label");
  const fractionalOpening = await createProduct({ ...input, name: "Split packet", openingStock: 0.5 });
  assert.equal(fractionalOpening.ok, false);
  const fractionalCount = await countStock([{ productId: id, counted: 2.5 }]);
  assert.equal(fractionalCount.ok, false);
  assert.equal((await countStock([{ productId: id, counted: 2.001 }])).ok, false, "count validation happens before rounding");
  const fractionalReceipt = await receiveStock([{ name: input.name, productId: id, quantity: 0.5, costTotal: 25 }], {
    supplierId: supplier.id, supplierBillNo: "SPLIT-PACKET", bill: { operationId: "e".repeat(32), total: 25 },
  });
  assert.equal(fractionalReceipt.ok, false);
  const filed = await prisma.purchaseBill.create({ data: {
    vendorName: supplier.name, vendorBillNo: "FILED-001", billNumber: "FILED-001", totalAmount: 100, source: "MANUAL",
  } });
  const filedMismatch = await receiveStock([{ name: input.name, productId: id, quantity: 1, costTotal: 25 }], {
    supplierId: supplier.id, supplierBillNo: "FILED-001", bill: { operationId: "f".repeat(32) },
  });
  assert.equal(filedMismatch.ok, false, "a pre-filed bill also requires matching line costs");
  assert.equal(await prisma.stockMove.count({ where: { purchaseBillId: filed.id } }), 0);
  const ordered = ok(await createProduct({ ...input, name: "Order snapshot product" }));
  const orderInput = { id: "1".repeat(32), supplierId: supplier.id,
    lines: [{ productId: ordered.id, quantity: 2, unitName: "Carton", unitFactor: 12 }] };
  ok(await saveSupplierOrder(orderInput));
  const orderLine = await prisma.supplierOrderLine.findFirstOrThrow({ where: { orderId: orderInput.id } });
  assert.equal(orderLine.quantity, 24);
  assert.equal(orderLine.unitName, "Carton");
  assert.equal(orderLine.unitFactor, 12);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: ordered.id } })).stockQuantity, 0, "placing an order never receives stock");
  await prisma.productUnit.updateMany({ where: { productId: ordered.id, name: "Carton" }, data: { factor: 24 } });
  ok(await saveSupplierOrder(orderInput));
  assert.equal((await saveSupplierOrder({ ...orderInput, lines: [{ ...orderInput.lines[0], quantity: 3 }] })).ok, false);
  assert.equal((await saveSupplierOrder({ ...orderInput, id: "2".repeat(32) })).ok, false, "a stale pack-size review cannot place a new order");
  const intake = { productId: ordered.id, mode: "PURCHASE" as const, quantity: 1, unitName: "Carton", costTotal: 240,
    orderReceipt: { lineId: orderLine.id, id: "3".repeat(32) } };
  ok(await adjustStock(intake));
  ok(await adjustStock(intake));
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: ordered.id } })).stockQuantity, 12, "a receipt uses the original pack size and cannot add stock twice");
  await prisma.productUnit.deleteMany({ where: { productId: ordered.id, name: "Carton" } });
  ok(await adjustStock({ ...intake, orderReceipt: { lineId: orderLine.id, id: "4".repeat(32) } }));
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: ordered.id } })).stockQuantity, 24, "the saved pack remains receivable after a catalog edit");
  assert.equal((await prisma.supplierOrder.findUniqueOrThrow({ where: { id: orderInput.id } })).status, "RECEIVED");
  assert.equal((await saveSupplierOrder({ ...orderInput, id: "5".repeat(32), lines: [{ productId: ordered.id, quantity: 0.5, unitName: "Box", unitFactor: 6 }] })).ok, false);
  product = await prisma.product.findUniqueOrThrow({ where: { id }, include: { units: true } });
  assert.equal(product.stockQuantity, 12);
  assert.equal(product.supplierId, supplier.id);
  const second = ok(await createProduct({ ...input, name: "Second invoice product" }));
  const invoiceOrder = { id: "6".repeat(32), supplierId: supplier.id, lines: [
    { productId: ordered.id, quantity: 2, unitName: "Box", unitFactor: 6 },
    { productId: second.id, quantity: 1, unitName: "Carton", unitFactor: 12 },
  ] };
  ok(await saveSupplierOrder(invoiceOrder));
  const invoiceLines = [
    { name: "Order snapshot product", productId: ordered.id, quantity: 1, unitName: "Box", costTotal: 120 },
    { name: "Second invoice product", productId: second.id, quantity: 1, unitName: "Carton", costTotal: 240 },
  ];
  const invoiceBatch = { supplierId: supplier.id, supplierOrderId: invoiceOrder.id,
    supplierBillNo: "MULTI-ORDER-1", paidAmount: 100, bill: { operationId: "7".repeat(32), total: 360 } };
  const beforeBalance = (await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance;
  assert.equal((await receiveStock([invoiceLines[0], { ...invoiceLines[1], quantity: 2 }], invoiceBatch)).ok, false);
  const orderState = () => prisma.supplierOrder.findUniqueOrThrow({ where: { id: invoiceOrder.id }, include: { lines: true } });
  assert.ok((await orderState()).lines.every((line) => line.receivedQuantity === 0), "failure rolls back prior lines");
  ok(await receiveStock(invoiceLines, invoiceBatch));
  ok(await receiveStock(invoiceLines, invoiceBatch));
  const partial = await orderState();
  assert.equal(partial.status, "OPEN");
  assert.equal(partial.lines.find((line) => line.productId === ordered.id)?.receivedQuantity, 6);
  assert.equal(partial.lines.find((line) => line.productId === second.id)?.receivedQuantity, 12);
  assert.equal((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).balance - beforeBalance, 260);
  const invoice = await prisma.purchaseBill.findFirstOrThrow({ where: { vendorBillNo: "MULTI-ORDER-1" }, include: { stockMoves: true } });
  assert.equal(invoice.stockMoves.length, 2);
  const finalBatch = { ...invoiceBatch, paidAmount: 0, supplierBillNo: "MULTI-ORDER-2", bill: { operationId: "8".repeat(32), total: 120 } };
  ok(await receiveStock(invoiceLines.slice(0, 1), finalBatch));
  ok(await receiveStock(invoiceLines.slice(0, 1), finalBatch));
  assert.equal((await orderState()).status, "RECEIVED");
  const cartons = [{ name: "Cartons of packets", baseUnit: "packet", unitName: "carton",
    quantity: 2, buyingPackSize: 12, costTotal: 1200, sellingPrice: 75 }];
  const cartonBill = { supplierId: supplier.id, supplierBillNo: "CARTON-TO-PACKET",
    bill: { operationId: "9".repeat(32), total: 1200 } };
  ok(await receiveStock(cartons, cartonBill));
  ok(await receiveStock(cartons, cartonBill));
  const unpacked = await prisma.product.findFirstOrThrow({
    where: { name: "Cartons of packets" }, include: { units: true, stockMoves: true },
  });
  assert.equal(unpacked.stockQuantity, 24);
  assert.equal(unpacked.costPrice, 50);
  assert.equal(unpacked.wholesalePrice, 75);
  assert.equal(unpacked.units[0].factor, 12);
  assert.equal(unpacked.stockMoves[0].quantity, 2);
  assert.equal(unpacked.stockMoves[0].unitName, "carton");
  console.log("Wholesale workflow passed: purchase, payment, retries, duplicates, rollback, packs, cash, credit, void, delivery, legacy stock and import.");
} finally {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true, force: true });
}

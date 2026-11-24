import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-e2e-"));
const env = { ...process.env, DATABASE_URL: `file:${path.join(directory, "shop.db")}`, KIRANA_DATA_DIR: directory };
function prepare(script, args = []) {
  const result = spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, env, stdio: "inherit" });
  if (result.status !== 0) {
    fs.rmSync(directory, { recursive: true, force: true });
    process.exit(result.status ?? 1);
  }
}
prepare("scripts/db-push.mjs", ["--skip-generate"]);
if (process.env.KIRANA_E2E_SETUP !== "1") prepare("prisma/seed.js");
if (process.env.KIRANA_E2E_SETUP !== "1") {
  // Several browser suites sell the same seeded staples repeatedly while
  // sharing one disposable database. Keep those fixtures stocked without
  // changing the catalogue a real shop starts with.
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await prisma.product.updateMany({
      where: { name: { in: ["Salt (1kg Packet)", "Eggs"] } },
      data: { stockQuantity: 6000 },
    });
  } finally { await prisma.$disconnect(); }
}
if (process.env.KIRANA_E2E_LARGE_CATALOG === "1") {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await prisma.product.createMany({ data: Array.from({ length: 100 }, (_, index) => ({
      name: `Fixture product ${String(index).padStart(3, "0")}`,
      category: "Test catalog", retailPrice: 50, wholesalePrice: 40,
      costPrice: 30, stockQuantity: 20, lowStockAt: 25, baseUnit: "box",
    })) });
  } finally { await prisma.$disconnect(); }
}

if (process.env.KIRANA_E2E_CUSTOMERS === "1") {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await prisma.customer.createMany({ data: [
      { name: "Ram", address: "Ward 1", phone: "9800000001", currentBalance: 0, isFavorite: false },
      { name: "Ramesh", address: "Ward 2", phone: "9800000002", currentBalance: 0, isFavorite: true },
      ...Array.from({ length: 100 }, (_, index) => ({
        name: `Fixture customer ${String(index).padStart(3, "0")}`,
        address: "Test area", phone: `980001${String(index).padStart(4, "0")}`,
        currentBalance: index % 3 === 0 ? 100 : index % 3 === 1 ? -50 : 0,
        isFavorite: false,
      })),
    ] });
  } finally { await prisma.$disconnect(); }
}

if (process.env.KIRANA_E2E_WHATSAPP === "1") {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await prisma.customer.createMany({ data: [
      { name: "WhatsApp recipient fixture", address: "", phone: "+९७7 98००००००4२", currentBalance: 175 },
      { name: "WhatsApp incomplete fixture", address: "", phone: "+९७7 98००००००4", currentBalance: 175 },
    ] });
  } finally { await prisma.$disconnect(); }
}

if (process.env.KIRANA_E2E_OPERATIONS === "1") {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await prisma.purchaseBill.createMany({ data: Array.from({ length: 120 }, (_, index) => ({
      vendorName: `Fixture vendor ${String(index).padStart(3, "0")}`,
      billNumber: `PB-TEST-${index}`, vendorBillNo: `V-${index}`, fiscalYear: "2082/83",
      taxableAmount: 100, vatAmount: 13, totalAmount: 113, isVatBill: true,
      source: "MANUAL", createdAt: new Date(Date.UTC(2026, 0, 1) + index * 60000),
    })) });
    const now = Date.now();
    await prisma.deliveryLog.createMany({ data: Array.from({ length: 80 }, (_, index) => ({
      destinationClient: `${index < 70 ? "Active" : "Historic"} delivery ${String(index).padStart(3, "0")}`,
      driverName: "Fixture driver", itemsSummary: "Test goods", totalValue: 100,
      status: index < 70 ? "PENDING" : "CANCELLED",
      scheduledAt: new Date(now + 2 * 86400000), createdAt: new Date(now - index * 60000),
    })) });
    const delivery = await prisma.deliveryLog.findFirstOrThrow({ where: { destinationClient: "Active delivery 000" } });
    const items = await prisma.product.findMany({ take: 3, orderBy: { name: "asc" } });
    await prisma.deliveryItem.createMany({ data: items.map((product) => ({
      deliveryLogId: delivery.id, productId: product.id, quantity: 1,
      unitName: product.baseUnit, unitPrice: product.wholesalePrice, subtotal: product.wholesalePrice,
    })) });
  } finally { await prisma.$disconnect(); }
}

if (process.env.KIRANA_E2E_BROAD === "1") {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await prisma.supplier.createMany({ data: Array.from({ length: 100 }, (_, index) => ({
      id: `broad-supplier-${index}`, name: `Review supplier ${String(index).padStart(3, "0")}`,
      phone: `980002${String(index).padStart(4, "0")}`, address: `Depot area ${String(index).padStart(3, "0")}`,
      balance: index === 0 ? 200 : index % 2 === 0 ? 10 : 0,
    })) });
    await prisma.supplierPayment.create({ data: { supplierId: "broad-supplier-0", amount: 50, note: "Opening payment" } });
    const product = await prisma.product.findFirstOrThrow();
    await prisma.stockMove.create({ data: { productId: product.id, delta: 1, reason: "PURCHASE", supplierId: "broad-supplier-0", costTotal: 250 } });
    await prisma.transaction.createMany({ data: Array.from({ length: 89 }, (_, index) => ({
      type: "RETAIL", totalAmount: 40, paidAmount: 40, paymentStatus: "PAID",
      billNumber: `RPT-${String(index).padStart(3, "0")}`, unitemizedCost: 20,
      createdAt: new Date(Date.UTC(2026, 9, 15, 12, index)),
    })) });
    await prisma.transaction.create({ data: {
      type: "RETAIL", billNumber: "RPT-VAT-001", totalAmount: 113, paidAmount: 113,
      paymentStatus: "PAID", advanceApplied: 30, isPanBill: true, taxableAmount: 100.01,
      vatAmount: 12.99, operatorName: "Fixture cashier", unitemizedCost: 50,
      createdAt: new Date("2026-10-15T18:00:00Z"),
      payments: { create: [{ method: "CASH", amount: 50 }, { method: "FONEPAY", amount: 33 }] },
    } });
    // Keep the rolling seven-day chart populated independently of the dated report fixtures.
    await prisma.transaction.create({ data: {
      type: "RETAIL", billNumber: "RPT-RECENT-MOTION", totalAmount: 65, paidAmount: 65,
      paymentStatus: "PAID", unitemizedCost: 30,
    } });
    await prisma.cashierShift.create({ data: {
      cashierName: "Fixture closing", openingFloat: 100, expectedCash: 200, countedCash: 175,
      variance: -25, status: "CLOSED", openedAt: new Date("2026-10-14T05:00:00Z"), closedAt: new Date("2026-10-14T14:00:00Z"),
    } });
    await prisma.supplierOrder.create({ data: {
      id: "broad-closed-order", supplierId: "broad-supplier-99", status: "CLOSED", closedAt: new Date(),
      lines: { create: { productId: product.id, quantity: 10, receivedQuantity: 5 } },
    } });
    for (let index = 0; index < 25; index += 1) {
      await prisma.supplierOrder.create({ data: {
        id: `broad-archive-${String(index).padStart(3, "0")}`,
        supplierId: "broad-supplier-98", status: "RECEIVED",
        closedAt: new Date(Date.UTC(2026, 0, 1) + index * 60000),
        lines: { create: { productId: product.id, quantity: 10, receivedQuantity: 10 } },
      } });
    }
  } finally { await prisma.$disconnect(); }
}

const mode = process.env.KIRANA_E2E_PRODUCTION === "1" ? "start" : "dev";
const port = process.env.KIRANA_E2E_PORT ?? "3317";
const child = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), mode, "-p", port, "-H", "127.0.0.1"], { cwd: root, env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", (error) => { console.error(error); process.exitCode = 1; });
child.on("close", (code) => {
  fs.rmSync(directory, { recursive: true, force: true });
  process.exit(code ?? 0);
});

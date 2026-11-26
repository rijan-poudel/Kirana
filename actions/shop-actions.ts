"use server";

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { createBackupFile } from "@/lib/backup";
import { errorMessage } from "@/lib/utils";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { asciiPhoneDigits } from "@/lib/phone-digits";
import { isBillNoCollision, padBillNo, receiptLabel, withUniqueBillNo } from "@/lib/bill-number";
import { MONEY_IN_TYPE, MONEY_OUT_TYPE, SALE_TYPES, isMoneyMovement, isMoneyOut } from "@/lib/transaction-types";
import { assertBooksUnlocked, assertBooksUnlockedWith, pinLockMessageFrom, registerPinFailure } from "@/lib/pin";
import { pinMatches } from "@/lib/pin-crypto";
import { describeItems, writeAudit, writeAuditTx } from "@/lib/audit";
import { sellingUnits, requiresWholeQuantity, isPieceUnit, catalogSellingRate, PACK_USES } from "@/lib/selling-units";
import { parseBillInput } from "@/lib/purchase-bill-input";
import { parseVatQr } from "@/lib/vat-qr";
import { bulkCustomer, bulkProduct, parseBulkRows, type BulkEntryKind } from "@/lib/bulk-entry";
import { assertSaleMeetsCostFloor } from "@/lib/pricing-policy";
import { priceLine, quotePrices, readPricingSettings, PREDICTOR_VERSION, PricingChangedError } from "@/lib/pricing";
import type { PricingQuote, QuoteLineInput } from "@/lib/pricing-types";
import type {
  ActionResult,
  CheckoutInput,
  CheckoutLineResult,
  CheckoutResult,
  CustomerHistoryData,
  CustomerInput,
  DeliveryInput,
  EditTransactionInput,
  HistoryEntry,
  ProcessReturnInput,
  ProductInput,
  ReceiptData,
  ReceiveStockLineInput,
  StockAdjustInput,
  SplitPaymentMethod,
  StockMoveData,
  SupplierData,
  SupplierDetailData,
  SupplierInput,
  SupplierOption,
  SupplierPaymentData,
  SupplierPurchaseData,
} from "@/lib/types";

/** Friendly messages for the Prisma error codes the shop will actually hit. */
function toActionError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      // A bill-number collision means two saves raced for one number — saving
      // again takes the next one. A barcode collision is a real duplicate.
      if (isBillNoCollision(error)) {
        return "Two bills reached for the same number at the same instant — save again and it will take the next one.";
      }
      return "That barcode is already used by another product.";
    }
    if (error.code === "P2003") return "This record is linked to sales history and cannot be deleted.";
    if (error.code === "P2025") return "Record not found — it may have already been deleted on another screen.";
  }
  return errorMessage(error);
}

function refreshShopPaths(paths: string[]) {
  for (const p of paths) revalidatePath(p);
}

/** Raised when the owner lock refuses a money write that happens inside a
 *  $transaction. The guard cannot simply return a LOCKED result from in there,
 *  so it throws this and the action's catch turns it back into one — the UI
 *  sees the same PIN prompt it gets from every other gated action. */
class LockedError extends Error {}

/** Wrong owner PIN on an inline override. Carries whether the guess should count
 *  toward the brute-force lock: it is counted by the catcher, after the
 *  transaction that rejected the guess has rolled back, because a counter
 *  written inside that transaction would be rolled back with it. */
class PinRejectedError extends Error {
  // Written out rather than as a constructor parameter property: the test
  // harness runs these files through Node's strip-only TypeScript support,
  // which does not implement that syntax.
  readonly countFailure: boolean;

  constructor(message: string, countFailure: boolean) {
    super(message);
    this.countFailure = countFailure;
  }
}

/** The VAT breakdown stored on a PAN bill. Checkout and bill editing both call
 *  this: the printed tax invoice has to add up, so a corrected bill must not
 *  keep the previous total's tax figures. */
function panVatSplit(total: number): { taxableAmount: number; vatAmount: number } {
  const taxableAmount = round2(total / 1.13);
  return { taxableAmount, vatAmount: round2(total - taxableAmount) };
}

/** The product shape the unit/stock helpers work with. */
type UnitSource = { name: string; baseUnit: string; units: { name: string; factor: number }[] };

/**
 * Resolve a requested unit name against a product's configured units.
 * Empty or base-unit requests resolve to the base unit (factor 1); anything
 * else must match a configured ProductUnit (case-insensitive).
 */
function resolveUnit(product: UnitSource, requested?: string | null): { unitName: string; factor: number } {
  const wanted = (requested ?? "").trim();
  if (!wanted || wanted.toLowerCase() === product.baseUnit.toLowerCase()) {
    return { unitName: product.baseUnit, factor: 1 };
  }
  const unit = product.units.find((u) => u.name.toLowerCase() === wanted.toLowerCase());
  if (!unit) {
    const available = [product.baseUnit, ...product.units.map((u) => u.name)].join(", ");
    throw new Error(`${product.name} is not sold in "${wanted}". Available units: ${available}.`);
  }
  return { unitName: unit.name, factor: unit.factor };
}

/* ------------------------------------------------------------------ */
/* Products (Stock / Inventory)                                        */
/* ------------------------------------------------------------------ */

/** Resolve optional batch dates: empty string → null, else parse the YYYY-MM-DD input. */
function parseBatchDate(value?: string | null): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(`${trimmed}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

/**
 * A purchase line's total cost is only worth keeping on the ledger row when it
 * is attributed to a vendor — that is the only figure that feeds a payable.
 * Costs on unattributed purchases still drive the product's weighted-average
 * cost price, they just don't claim a place in anybody's ledger.
 */
function costTotalFor(supplierId: string | null, costTotal: unknown): number | null {
  if (!supplierId) return null;
  const amount = Number(costTotal ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return round2(amount);
}

function landedCostFor(value: unknown) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Additional landed costs must be zero or more.");
  return round2(amount);
}

function stockCostNote(note: string | null, landedCost: number) {
  return landedCost > 0
    ? [note, `Additional landed costs: ${formatNPR(landedCost)}`].filter(Boolean).join(" · ")
    : note;
}

function weightedStockCost(stock: number, cost: number, quantity: number, lotCost: number) {
  const existing = Math.max(stock, 0);
  return new Prisma.Decimal(existing).times(cost).plus(lotCost).div(new Prisma.Decimal(existing).plus(quantity))
    .toDecimalPlaces(6, Prisma.Decimal.ROUND_UP).toNumber();
}

function parseProductInput(input: ProductInput) {
  const name = (input.name ?? "").trim();
  if (!name) throw new Error("Product name is required.");

  const category = (input.category ?? "").trim() || "General";
  const baseUnit = (input.baseUnit ?? "").trim().toLowerCase();
  if (!baseUnit) throw new Error("Choose the stock pack (packet, box, carton or bag).");

  const barcode = (input.barcode ?? "").trim() || null;
  const wholesalePrice = round2(Number(input.wholesalePrice));
  const retailPrice = wholesalePrice;
  const costPrice = Number(input.costPrice ?? 0);
  const lowStockAt = Number(input.lowStockAt) || 0;
  const openingStock = Number(input.openingStock) || 0;
  const manufacturingDate = parseBatchDate(input.manufacturingDate);
  const expiryDate = parseBatchDate(input.expiryDate);

  const sellAs = "WHOLESALE" as const;

  if (expiryDate && manufacturingDate && expiryDate < manufacturingDate) {
    throw new Error("Expiry date cannot be before the manufacturing date.");
  }

  if (!Number.isFinite(wholesalePrice) || wholesalePrice < 0) throw new Error("Selling price must be zero or more.");
  if (!Number.isFinite(costPrice) || costPrice < 0) throw new Error("Cost price must be zero or more.");
  if (!Number.isFinite(openingStock) || openingStock < 0) throw new Error("Opening stock must be zero or more.");
  if (requiresWholeQuantity(baseUnit) && !Number.isSafeInteger(openingStock)) throw new Error(`Enter a whole number of ${baseUnit} for opening stock.`);
  if (!Number.isFinite(lowStockAt) || lowStockAt < 0) throw new Error("Low-stock alert must be zero or more.");

  const rawUnits = Array.isArray(input.units) ? input.units : [];
  const units: ProductInput["units"] = [];
  for (const u of rawUnits) {
    const unitName = (u?.name ?? "").trim();
    const factor = Number(u?.factor);
    if (!unitName) continue;
    if (unitName.toLowerCase() === baseUnit) {
      throw new Error(`"${unitName}" is the base unit — no need to define it again.`);
    }
    if (units.some((x) => x.name.toLowerCase() === unitName.toLowerCase())) {
      throw new Error(`Unit "${unitName}" is listed twice.`);
    }
    if (!Number.isFinite(factor) || factor <= 0) {
      throw new Error(`Enter how many ${baseUnit} are in one "${unitName}". The amount must be greater than zero.`);
    }
    const usage = PACK_USES.find((value) => value === u.usage) ?? null;
    if (u.usage != null && !usage) throw new Error(`Choose how "${unitName}" is used.`);
    const effectiveUse = usage === "PURCHASE" ? "PURCHASE" : "WHOLESALE";
    const retailPackPrice = u.retailPrice == null ? null : round2(Number(u.retailPrice));
    const wholesalePackPrice = u.wholesalePrice == null ? (u.retailPrice == null ? null : round2(Number(u.retailPrice))) : round2(Number(u.wholesalePrice));
    if ([retailPackPrice, wholesalePackPrice].some((price) => price !== null && (!Number.isFinite(price) || price <= 0))) {
      throw new Error(`Enter a valid price for "${unitName}".`);
    }
    if (factor === 1 && effectiveUse !== "PURCHASE") {
      throw new Error(`"${unitName}" contains one ${baseUnit}. Use the stock unit directly, or keep this pack for buying only.`);
    }
    if (effectiveUse && effectiveUse !== "PURCHASE" && (!Number.isSafeInteger(factor) || factor < 2)) {
      throw new Error(`Pack "${unitName}" needs a whole pack size of at least 2.`);
    }
    const allowsWholesale = effectiveUse === "WHOLESALE";
    if (allowsWholesale && wholesalePackPrice === null && wholesalePrice <= 0) {
      throw new Error(`Enter a selling price for "${unitName}".`);
    }
    units.push({
      name: unitName, factor, usage: effectiveUse, wholesaleOnly: effectiveUse === "WHOLESALE",
      retailPrice: null,
      wholesalePrice: effectiveUse === "PURCHASE" ? null : wholesalePackPrice,
    });
  }

  const imageUrl = typeof input.imageUrl === "string" ? input.imageUrl.trim() || null : null;

  return {
    name,
    category,
    barcode,
    baseUnit,
    retailPrice,
    wholesalePrice,
    costPrice,
    sellAs,
    lowStockAt,
    openingStock,
    manufacturingDate,
    expiryDate,
    units,
    imageUrl,
    supplierId: input.supplierId?.trim() || null,
  };
}

function writeProduct(tx: Prisma.TransactionClient, data: ReturnType<typeof parseProductInput>) {
  if (isPieceUnit(data.baseUnit) && !data.units.some((unit) => unit.usage !== "PURCHASE" && unit.factor > 1)) {
    throw new Error("Choose a packet, box or carton as the stock unit, or define a full selling pack. Individual pieces are not recorded.");
  }
  return tx.product.create({
    data: {
      supplierId: data.supplierId,
      name: data.name,
      category: data.category,
      barcode: data.barcode,
      baseUnit: data.baseUnit,
      retailPrice: data.retailPrice,
      wholesalePrice: data.wholesalePrice,
      costPrice: data.costPrice,
      sellAs: data.sellAs,
      lowStockAt: data.lowStockAt,
      manufacturingDate: data.manufacturingDate,
      expiryDate: data.expiryDate,
      imageUrl: data.imageUrl,
      stockQuantity: data.openingStock,
      units: { create: data.units },
      stockMoves:
        data.openingStock > 0
          ? {
              create: {
                delta: data.openingStock,
                reason: "OPENING",
                quantity: data.openingStock,
                unitName: data.baseUnit,
                note: "Opening stock",
              },
            }
          : undefined,
    },
  });
}

export async function createProduct(input: ProductInput): Promise<ActionResult<{ id: string }>> {
  try {
    const data = parseProductInput(input);
    const product = await writeProduct(prisma, data);
    refreshShopPaths(["/", "/inventory", "/reports", "/reorder"]);
    return { ok: true, data: { id: product.id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function updateProduct(id: string, input: ProductInput): Promise<ActionResult<{ id: string }>> {
  try {
    const data = parseProductInput(input);
    await prisma.$transaction(async (tx) => {
      // Changing the base unit re-denominates the whole shelf: 100 recorded
      // pieces silently become 100 kg, every pack factor is rebuilt against
      // the new base, and the ledger keeps quoting the old meaning. Once a
      // product has history, that has to be a deliberate zero-and-recreate —
      // not a side effect of an edit.
      const existing = await tx.product.findUnique({
        where: { id },
        select: { baseUnit: true, stockQuantity: true, _count: { select: { stockMoves: true, supplierOrderLines: true } } },
      });
      if (!existing) throw new Error("Product not found — it may have been removed.");
      if (data.baseUnit.toLowerCase() !== existing.baseUnit.toLowerCase() && existing._count.supplierOrderLines > 0) {
        throw new Error("This product’s base unit is used in supplier order history. Create a product for the new unit.");
      }
      if (
        data.baseUnit.toLowerCase() !== existing.baseUnit.toLowerCase() &&
        (existing.stockQuantity !== 0 || existing._count.stockMoves > 0)
      ) {
        throw new Error(
          `The base unit can't change from ${existing.baseUnit} to ${data.baseUnit} while the product has stock or ledger history — the whole shelf would silently re-denominate. Sell or count the stock down first, or create a new product.`,
        );
      }
      await tx.product.update({
        where: { id },
        data: {
          supplierId: input.supplierId === undefined ? undefined : data.supplierId,
          name: data.name,
          category: data.category,
          barcode: data.barcode,
          baseUnit: data.baseUnit,
          retailPrice: data.retailPrice,
          wholesalePrice: data.wholesalePrice,
          costPrice: data.costPrice,
          sellAs: data.sellAs,
          lowStockAt: data.lowStockAt,
          manufacturingDate: data.manufacturingDate,
          expiryDate: data.expiryDate,
          imageUrl: data.imageUrl,
          units: { deleteMany: {}, create: data.units },
        },
      });
    });
    refreshShopPaths(["/", "/inventory", "/reports", "/reorder"]);
    return { ok: true, data: { id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/**
 * Fast price update from the counter — retail + wholesale in one tap so daily
 * vegetable / grain prices can follow the market without opening the stock screen.
 */
export async function updateProductPrices(
  id: string,
  prices: { retailPrice?: number; wholesalePrice?: number },
): Promise<ActionResult<{ id: string }>> {
  try {
    const product = await prisma.product.findUnique({ where: { id } });
    if (!product) throw new Error("Product not found — it may have been removed.");

    const data: { retailPrice?: number; wholesalePrice?: number; sellAs?: string } = {};
    const wholesalePrice = round2(Number(prices.wholesalePrice ?? prices.retailPrice ?? product.wholesalePrice));
    const retailPrice = wholesalePrice;
    if (!Number.isFinite(wholesalePrice) || wholesalePrice < 0) throw new Error("Enter a valid selling price.");
    data.retailPrice = wholesalePrice;
    data.wholesalePrice = wholesalePrice;
    data.sellAs = "WHOLESALE";

    await prisma.product.update({ where: { id }, data });
    await writeAudit(
      "price_change",
      `${product.name}: selling price ${formatNPR(product.wholesalePrice)} → ${formatNPR(wholesalePrice)}`,
      {
        product: product.name,
        oldRetail: product.retailPrice,
        newRetail: retailPrice,
        oldWholesale: product.wholesalePrice,
        newWholesale: wholesalePrice,
      },
    );
    refreshShopPaths(["/", "/inventory", "/reports", "/reorder"]);
    return { ok: true, data: { id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function deleteProduct(id: string): Promise<ActionResult<null>> {
  try {
    const product = await prisma.product.findUnique({
      where: { id },
      select: {
        name: true,
        stockQuantity: true,
        _count: { select: { stockMoves: true, transactionItems: true, deliveryItems: true, supplierOrderLines: true } },
      },
    });
    if (!product) throw new Error("Product not found — it may already have been removed.");
    if (product._count.supplierOrderLines > 0) throw new Error("This product is part of supplier order history.");

    // Deleting a product cascades to its stock moves, and those rows are the
    // only record of what was bought, from whom and at what cost — which is
    // what the profit report and the supplier ledger are built from. An off-by-a
    // few on the shelf is far cheaper to live with than losing that, so only a
    // product that has never been stocked, sold or delivered can be removed.
    const { stockMoves, transactionItems, deliveryItems } = product._count;
    if (product.stockQuantity !== 0 || stockMoves > 0 || transactionItems > 0 || deliveryItems > 0) {
      throw new Error(
        `${product.name} already has stock or sales history, so removing it would erase the purchase record. ` +
          `Adjust its stock to zero instead, and just stop selling it.`,
      );
    }

    const deleted = await prisma.product.deleteMany({ where: {
      id, stockQuantity: 0, stockMoves: { none: {} }, transactionItems: { none: {} },
      deliveryItems: { none: {} }, supplierOrderLines: { none: {} },
    } });
    if (!deleted.count) throw new Error("This product changed. Refresh Stock before trying again.");
    await writeAudit("delete_product", `Removed ${product.name} from the catalog (no stock or sales history)`);
    refreshShopPaths(["/", "/inventory", "/reports", "/reorder"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Stock ledger (purchases, damage, counts)                            */
/* ------------------------------------------------------------------ */

export type CountLine = { productId: string; counted: number; expected?: number };

/**
 * Apply a whole shop walk in one go: the shopkeeper walks the shelves typing
 * what is physically there, then saves the sheet once.
 *
 * Each line becomes the same COUNT move adjustStock would have written, so the
 * ledger reads identically whether a count was done product-by-product or in one
 * pass — and a sheet with fifty lines either lands whole or not at all, instead
 * of leaving the stock half-updated when the connection drops mid-save.
 *
 * Lines that match what the system already believes are skipped rather than
 * written as zero-delta moves, so a re-count of a correct shelf does not fill
 * the ledger with noise.
 */
export async function countStock(
  lines: CountLine[],
  note?: string | null,
): Promise<ActionResult<{ applied: number; unchanged: number }>> {
  try {
    if (!Array.isArray(lines) || lines.length === 0) throw new Error("Enter at least one counted quantity.");
    if (lines.length > 500) throw new Error("Count up to 500 products at a time.");

    const seen = new Set<string>();
    const cleaned = lines.map((line, index) => {
      const productId = (line?.productId ?? "").trim();
      if (!productId) throw new Error(`Line ${index + 1} is missing a product.`);
      if (seen.has(productId)) throw new Error("The same product was listed twice.");
      seen.add(productId);
      const counted = Number(line.counted);
      if (!Number.isFinite(counted) || counted < 0) {
        throw new Error("A counted quantity must be zero or more.");
      }
      if (line.expected !== undefined && !Number.isFinite(line.expected)) {
        throw new Error("Reload the count sheet before saving.");
      }
      return { productId, counted: round2(counted), enteredCount: counted, expected: line.expected };
    });

    const sharedNote = (note ?? "").trim() || null;
    const result = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: cleaned.map((l) => l.productId) } },
        select: { id: true, name: true, baseUnit: true, stockQuantity: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const missing = cleaned.find((l) => !byId.has(l.productId));
      if (missing) throw new Error("One of the products no longer exists — reload the sheet.");
      const splitPack = cleaned.find((line) => requiresWholeQuantity(byId.get(line.productId)!.baseUnit) && !Number.isSafeInteger(line.enteredCount));
      if (splitPack) throw new Error(`Enter a whole number of ${byId.get(splitPack.productId)!.baseUnit} for ${byId.get(splitPack.productId)!.name}.`);


      const stale = cleaned.find((line) => {
        const current = round2(byId.get(line.productId)!.stockQuantity);
        return line.expected !== undefined && current !== round2(line.expected) && current !== line.counted;
      });
      if (stale) {
        throw new Error(`Stock changed for ${byId.get(stale.productId)!.name} while you were counting. Check that item again before saving.`);
      }

      let applied = 0;
      let unchanged = 0;
      for (const line of cleaned) {
        const product = byId.get(line.productId)!;
        const delta = round2(line.counted - product.stockQuantity);
        if (delta === 0) {
          unchanged += 1;
          continue;
        }
        await tx.product.update({
          where: { id: product.id },
          data: { stockQuantity: line.counted },
        });
        await tx.stockMove.create({
          data: {
            productId: product.id,
            delta,
            reason: "COUNT",
            note: sharedNote ?? `Counted ${formatQuantity(line.counted)} ${product.baseUnit} on shelf`,
            unitName: product.baseUnit,
            quantity: line.counted,
          },
        });
        applied += 1;
      }
      return { applied, unchanged };
    });

    await writeAudit(
      "stock_count",
      `Stock count sheet saved — ${result.applied} product${result.applied === 1 ? "" : "s"} corrected${sharedNote ? ` — ${sharedNote}` : ""}`,
      { applied: result.applied, unchanged: result.unchanged, note: sharedNote },
    );
    refreshShopPaths(["/", "/count", "/inventory", "/inventory/history", "/reports", "/reorder"]);
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

async function findStockPurchaseBill(tx: Prisma.TransactionClient, payload: ReturnType<typeof parseBillInput>, supplierId: string) {
  if (!payload.vendorBillNo) return null;
  const matches = await tx.purchaseBill.findMany({
    where: {
      vendorBillNo: payload.vendorBillNo,
      OR: [
        ...(payload.vendorPan ? [{ vendorPan: payload.vendorPan }] : []),
        { vendorName: payload.vendorName, ...(payload.vendorPan ? { vendorPan: null } : {}) },
        { stockMoves: { some: { supplierId } }, ...(payload.vendorPan ? { vendorPan: null } : {}) },
      ],
    },
    take: 2,
  });
  if (matches.length > 1) throw new Error("More than one bill matches this supplier and bill number.");
  return matches[0] ?? null;
}

export async function adjustStock(input: StockAdjustInput): Promise<ActionResult<{ newStock: number }>> {
  try {
    const productId = input.productId;
    const mode = input.mode;
    if (!["PURCHASE", "DAMAGE", "RETURN", "ADJUST", "COUNT"].includes(mode)) {
      throw new Error("Unknown stock adjustment type.");
    }
    const receipt = input.orderReceipt;
    const operationId = input.operationId;
    if (operationId && (receipt || !/^[a-f0-9]{32}$/.test(operationId))) throw new Error("Invalid stock change reference.");
    const fingerprint = operationId ? createHash("sha256").update(JSON.stringify(input)).digest("hex") : null;
    if (receipt && (mode !== "PURCHASE" || !/^[a-f0-9]{32}$/.test(receipt.id))) {
      throw new Error("Invalid supplier order receipt.");
    }

    if (input.purchasePayment != null && !["CREDIT", "PAID"].includes(input.purchasePayment)) {
      throw new Error("Choose whether the purchase was paid or left on credit.");
    }

    if (mode === "PURCHASE" && input.purchasePayment === "PAID") {
      const guard = await assertBooksUnlocked();
      if (!guard.ok) return guard;
    }

    const purchaseCost = mode === "PURCHASE" ? Number(input.costTotal ?? 0) : 0;
    const costTotal = round2(purchaseCost);
    const landedCost = mode === "PURCHASE" ? landedCostFor(input.landedCost) : 0;
    if (landedCost > 0 && costTotal <= 0) throw new Error("Enter the purchase price alongside additional landed costs.");
    if (!Number.isFinite(costTotal) || purchaseCost < 0) throw new Error("Purchase cost must be zero or more.");

    let adjustedProductName = "";
    let alreadyReceived = false;
    const newStock = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId }, include: { units: true } });
      if (!product) throw new Error("Product not found — it may have already been deleted.");
      adjustedProductName = product.name;
      if (operationId) {
        const existing = await tx.stockMove.findUnique({ where: { id: operationId } });
        if (existing) {
          if (existing.refType !== "STOCK_ADJUST" || existing.refId !== fingerprint) {
            throw new Error("This stock change reference was already used. Check Stock history.");
          }
          alreadyReceived = true;
          return product.stockQuantity;
        }
      }

      const orderedLine = receipt ? await tx.supplierOrderLine.findUnique({ where: { id: receipt.lineId }, include: { order: true } }) : null;
      if (receipt && (!orderedLine || orderedLine.productId !== product.id)) throw new Error("This supplier order line is unavailable.");
      const { unitName, factor } = orderedLine?.unitName && input.unitName?.trim().toLowerCase() === orderedLine.unitName.toLowerCase()
        ? { unitName: orderedLine.unitName, factor: orderedLine.unitFactor } : resolveUnit(product, input.unitName);
      const quantity = Number(input.quantity);
      if (!Number.isFinite(quantity)) throw new Error("Enter a valid quantity.");
      if (requiresWholeQuantity(unitName) && !Number.isSafeInteger(quantity)) {
        throw new Error(`Enter a whole number of ${unitName} packs for ${product.name}.`);
      }

      let delta: number;
      let moveQuantity: number;
      let moveUnit: string;

      if (mode === "COUNT") {
        const counted = round2(quantity);
        if (counted < 0) throw new Error("Counted stock cannot be negative.");
        delta = round2(counted - product.stockQuantity);
        moveQuantity = counted;
        moveUnit = product.baseUnit;
      } else {
        if (quantity === 0) throw new Error("Quantity cannot be zero.");
        if (mode === "PURCHASE" && quantity < 0) {
          throw new Error("Purchased quantity must be greater than zero.");
        }
        if (mode === "DAMAGE" && quantity < 0) {
          throw new Error("Damaged quantity must be greater than zero.");
        }
        if (mode === "RETURN" && quantity < 0) {
          throw new Error("Returned quantity must be greater than zero.");
        }
        const magnitude = Math.abs(quantity);
        const signedBase = quantity * factor; // ADJUST keeps its sign; the rest are forced below
        if (mode === "PURCHASE") delta = round2(magnitude * factor);
        else if (mode === "DAMAGE" || mode === "RETURN") delta = round2(-magnitude * factor);
        else delta = round2(signedBase);
        moveQuantity = quantity;
        moveUnit = unitName;
      }

      // A tiny amount in a small unit (1 gram of a product counted in kg) rounds
      // to zero base units. The purchase-cost maths below divides by that delta,
      // so letting it through wrote NaN into costPrice and poisoned every profit
      // figure the product appears in.
      if (!Number.isFinite(delta)) throw new Error("Enter a smaller quantity.");
      if (delta === 0) {
        throw new Error(
          `That comes to zero ${product.baseUnit}. Use a larger amount, or a bigger unit than “${moveUnit}”.`,
        );
      }

      let orderSupplierId: string | null = null;
      if (receipt) {
        const line = orderedLine;
        if (!line || line.productId !== product.id) throw new Error("This supplier order line is unavailable.");
        const existingMove = await tx.stockMove.findUnique({ where: { id: receipt.id } });
        if (existingMove) {
          if (existingMove.refType !== "SUPPLIER_ORDER_LINE" || existingMove.refId !== line.id || existingMove.delta !== delta) {
            throw new Error("This receipt was already saved. Check the order before receiving more stock.");
          }
          alreadyReceived = true;
          return product.stockQuantity;
        }
        if (line.order.status !== "OPEN") throw new Error("This supplier order is already closed.");
        const remaining = round2(line.quantity - line.receivedQuantity);
        if (delta > remaining) {
          throw new Error(`Only ${formatQuantity(remaining)} ${product.baseUnit} remain on this order.`);
        }
        const changed = await tx.supplierOrderLine.updateMany({
          where: { id: line.id, receivedQuantity: line.receivedQuantity, order: { status: "OPEN" } },
          data: { receivedQuantity: round2(line.receivedQuantity + delta) },
        });
        if (!changed.count) throw new Error("This order changed. Refresh it before receiving stock.");
        const pending = await tx.supplierOrderLine.count({
          where: { orderId: line.orderId, receivedQuantity: { lt: tx.supplierOrderLine.fields.quantity } },
        });
        if (!pending) {
          await tx.supplierOrder.update({
            where: { id: line.orderId },
            data: { status: "RECEIVED", closedAt: new Date() },
          });
        }
        orderSupplierId = line.order.supplierId;
      }

      const updated = await tx.product.update({
        where: { id: product.id },
        data: { stockQuantity: { increment: delta } },
      });
      // Damage/return/adjust never drive the shelf negative — a negative stock
      // poisons every average-cost and profit figure downstream.
      if (mode !== "PURCHASE" && updated.stockQuantity < 0) {
        throw new Error(
          `${product.name} would go to ${updated.stockQuantity} ${product.baseUnit} — stock can't go below zero.`,
        );
      }

      // PURCHASE moves can be attributed to a vendor, so the shop's payable to
      // that supplier grows by what the lot cost. Resolved before the ledger row
      // so a deleted supplier fails the whole adjustment instead of orphaning it.
      let supplierId: string | null = null;
      let supplierBillNo: string | null = null;
      let purchaseBillId: string | null = null;
      if (mode === "PURCHASE") {
        supplierId = orderSupplierId ?? ((input.supplierId ?? "").trim() || null);
        supplierBillNo = (input.supplierBillNo ?? "").trim() || null;
        if (supplierId) {
          const supplier = await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true, name: true } });
          if (!supplier) throw new Error("That supplier no longer exists.");
          await tx.product.update({ where: { id: product.id }, data: { supplierId } });
          if (supplierBillNo) {
            const payload = parseBillInput({
              vendorName: supplier.name, vendorBillNo: supplierBillNo, totalAmount: costTotal,
              taxableAmount: 0, vatAmount: 0, isVatBill: false,
            });
            const existing = await findStockPurchaseBill(tx, payload, supplier.id);
            if (existing) {
              purchaseBillId = existing.id;
              if (existing.source === "STOCK" && costTotal > 0) await tx.purchaseBill.update({
                where: { id: existing.id }, data: { totalAmount: { increment: costTotal } },
              });
            } else {
              const highest = await highestPurchaseBillNo(tx);
              const created = await tx.purchaseBill.create({
                data: { ...payload, source: "STOCK", billNumber: padBillNo(highest + 1) },
              });
              purchaseBillId = created.id;
            }
          }
        } else {
          supplierBillNo = null; // a bill number with no vendor is meaningless
        }
      }

      await tx.stockMove.create({
        data: {
          ...(receipt ? { id: receipt.id, refType: "SUPPLIER_ORDER_LINE", refId: receipt.lineId } :
            operationId ? { id: operationId, refType: "STOCK_ADJUST", refId: fingerprint } : {}),
          productId: product.id,
          delta,
          reason: mode,
          note: stockCostNote((input.note ?? "").trim() || null, landedCost),
          unitName: moveUnit,
          quantity: moveQuantity,
          supplierId,
          supplierBillNo,
          purchaseBillId,
          costTotal: costTotal > 0 ? costTotal : null,
        },
      });

      if (mode === "PURCHASE") {
        if (input.purchasePayment === "PAID" && (!supplierId || costTotal <= 0)) {
          throw new Error("Choose a supplier and enter a cost to record a cash payment.");
        }
        if (costTotal > 0) {
          const newCost = product.stockQuantity > 0 && product.costPrice <= 0
            ? 0
            : weightedStockCost(product.stockQuantity, product.costPrice, delta, round2(costTotal + landedCost));
          await tx.product.update({
            where: { id: product.id },
            data: { costPrice: newCost },
          });

          // Only a recorded cost tells us what we owe — an uncosted purchase
          // changes stock but leaves the payable untouched.
          if (supplierId && input.purchasePayment === "PAID") {
            await tx.supplierPayment.create({
              data: {
                supplierId,
                amount: costTotal,
                note: supplierBillNo ? `Paid on receipt · ${supplierBillNo}` : `Paid on receipt · ${product.name}`,
              },
            });
          } else if (supplierId) {
            await tx.supplier.update({
              where: { id: supplierId },
              data: { balance: { increment: costTotal } },
            });
          }
        } else if (product.costPrice > 0) {
          // A lot with unknown cost makes the combined stock cost unknown.
          await tx.product.update({ where: { id: product.id }, data: { costPrice: 0 } });
        }

        // New batch in → refresh the manufacturing / expiry dates for the product.
        const manufacturingDate = parseBatchDate(input.manufacturingDate);
        const expiryDate = parseBatchDate(input.expiryDate);
        if (manufacturingDate || expiryDate) {
          const data: { manufacturingDate?: Date; expiryDate?: Date } = {};
          if (manufacturingDate) data.manufacturingDate = manufacturingDate;
          if (expiryDate) data.expiryDate = expiryDate;
          await tx.product.update({ where: { id: product.id }, data });
        }
      }

      return updated.stockQuantity;
    });

    if (!alreadyReceived) await writeAudit(
      "stock_adjust",
      `${mode === "COUNT" ? "Counted" : mode === "PURCHASE" ? "Received" : mode === "DAMAGE" ? "Wrote off" : mode === "RETURN" ? "Returned" : "Adjusted"} ${adjustedProductName}: ${mode === "COUNT" ? "shelf set to" : "delta"} ${formatQuantity(input.quantity)}${(input.note ?? "").trim() ? ` — ${(input.note ?? "").trim()}` : ""}`,
      { mode, productId, quantity: input.quantity, purchaseCost: costTotal, landedCost, note: input.note ?? null },
    );
    refreshShopPaths(["/", "/inventory", "/inventory/history", "/bills", "/reports", "/reorder", "/reorder/orders", "/suppliers", "/closing"]);
    return { ok: true, data: { newStock: round2(newStock) } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/**
 * Batch stock intake — one round trip for a whole delivery. Each line either
 * tops up an existing product (with cost-price averaging, like a single
 * PURCHASE) or instantly creates a new product from just a typed name and
 * retail price. A shared manufacturing/expiry date (one supplier lot) is
 * applied to every line. All inside a single atomic transaction.
 *
 * The whole delivery is attributed to one supplier on one bill number, so the
 * payable to that vendor grows by the total cost recorded on the lines that
 * had one.
 */
export async function receiveStock(
  lines: ReceiveStockLineInput[],
  batch?: {
    manufacturingDate?: string | null;
    expiryDate?: string | null;
    note?: string | null;
    supplierId?: string | null;
    supplierBillNo?: string | null;
    operationId?: string;
    useCurrentCost?: boolean;
    bill?: { operationId: string; raw?: string; total?: number; date?: string };
    paidAmount?: number;
    supplierOrderId?: string;

  },
): Promise<ActionResult<{ received: number; newProducts: number }>> {
  try {
    const items = Array.isArray(lines) ? lines : [];
    if (items.length === 0) throw new Error("Add at least one item to receive.");
    if (items.length > 50) throw new Error("Receive up to 50 lines at a time.");

    const sharedMfg = parseBatchDate(batch?.manufacturingDate);
    const sharedExp = parseBatchDate(batch?.expiryDate);
    const note = (batch?.note ?? "").trim() || null;
    const supplierId = (batch?.supplierId ?? "").trim() || null;
    const supplierBillNo = (batch?.supplierBillNo ?? "").trim() || null;

    if (!supplierId) throw new Error("Choose the supplier for this purchase bill.");
    const bill = batch?.bill;
    const operationId = bill?.operationId ?? batch?.operationId;
    if (bill && (!supplierId || !/^[a-f0-9]{32}$/.test(bill.operationId))) {
      throw new Error("Choose a supplier before saving a purchase bill.");
    }
    if (operationId !== undefined && !/^[a-f0-9]{32}$/.test(operationId)) {
      throw new Error("Invalid delivery receipt ID.");
    }
    if (bill?.raw && bill.raw.length > 16_000) throw new Error("That QR is too long.");
    const qr = bill?.raw ? parseVatQr(bill.raw) : null;
    if (qr?.kind === "payment") throw new Error("Scan the invoice QR printed on the bill.");
    const fields = qr?.fields;
    if (bill?.total !== undefined && (!Number.isFinite(bill.total) || bill.total < 0)) {
      throw new Error("Enter a valid bill total.");
    }
    const fingerprint = operationId ? createHash("sha256").update(JSON.stringify([items, batch])).digest("hex") : null;
    const receive = (billNumber?: string) => prisma.$transaction(async (tx) => {
      let received = 0;
      let newProducts = 0;
      let payableAdded = 0;

      const supplier = supplierId
        ? await tx.supplier.findUnique({ where: { id: supplierId }, select: { id: true, name: true } })
        : null;
      if (supplierId && !supplier) throw new Error("That supplier no longer exists.");
      const previous = operationId ? await tx.stockMove.findUnique({
        where: { id: operationId }, select: { refType: true, refId: true },
      }) : null;
      if (previous) {
        if (previous.refType !== "DELIVERY_RECEIPT" || previous.refId !== fingerprint) {
          throw new Error("This delivery was already saved. Check Stock history before receiving it again.");
        }
        return { received: 0, newProducts: 0 };
      }
      const order = batch?.supplierOrderId ? await tx.supplierOrder.findUnique({
        where: { id: batch.supplierOrderId }, include: { lines: true },
      }) : null;
      if (batch?.supplierOrderId && (!bill || !order || order.status !== "OPEN" || order.supplierId !== supplierId)) {
        throw new Error("This order is no longer open for receiving from this supplier.");
      }
      const orderedLines = new Map(order?.lines.map((line) => [line.productId, line]));
      let orderReceipts = 0;
      const moveSupplierId = supplierId;
      const moveBillNo = supplierId ? supplierBillNo : null;
      let purchaseBillId: string | null = null;
      let accumulateBillTotal = false;
      let declaredTotal = bill?.total ?? fields?.totalAmount;
      if (bill && supplier && billNumber) {
        const totalAmount = bill.total ?? fields?.totalAmount ?? 0;
        const payload = parseBillInput({
          vendorName: fields?.vendorName || supplier.name,
          vendorPan: fields?.vendorPan,
          vendorBillNo: moveBillNo,
          billDateBs: fields?.billDateBs,
          billDateAd: bill.date || fields?.billDateAd,
          taxableAmount: fields?.taxableAmount ?? 0,
          vatAmount: fields?.vatAmount ?? 0,
          totalAmount,
          isVatBill: fields?.taxableAmount !== undefined && fields.vatAmount !== undefined,
        });
        const existing = await findStockPurchaseBill(tx, payload, supplier.id);
        if (existing && declaredTotal === undefined && existing.totalAmount > 0) declaredTotal = existing.totalAmount;

        if (existing && await tx.stockMove.count({ where: { purchaseBillId: existing.id } }) > 0) {
          throw new Error("Stock for this supplier bill is already recorded. Check Purchase bills before receiving it again.");
        }

        const useLineCosts = bill.total === undefined && fields?.totalAmount === undefined && !payload.isVatBill;
        const purchaseBill = existing
          ? existing.source === "STOCK" && !useLineCosts
            ? await tx.purchaseBill.update({ where: { id: existing.id }, data: {
                ...payload, source: bill.raw ? "QR" : "MANUAL", rawPayload: bill.raw || null,
              } })
            : existing
          : await tx.purchaseBill.create({ data: {
              ...payload, billNumber, source: bill.raw ? "QR" : useLineCosts ? "STOCK" : "MANUAL",
              rawPayload: bill.raw || null,
            } });
        purchaseBillId = purchaseBill.id;
        accumulateBillTotal = purchaseBill.source === "STOCK" || (!existing && useLineCosts);
      }

      for (const [index, raw] of items.entries()) {
        const receiptRef = index === 0 && operationId ? {
          id: operationId, refType: "DELIVERY_RECEIPT", refId: fingerprint,
        } : {};
        const displayName = (raw.name ?? "").trim() || "Unknown product";
        const quantity = Number(raw.quantity);
        const landedCost = landedCostFor(raw.landedCost);
        if (bill && (!Number.isFinite(Number(raw.costTotal)) || Number(raw.costTotal) <= 0)) {
          throw new Error(`Enter the total purchase cost for ${displayName}.`);
        }
        if (!Number.isFinite(quantity) || quantity <= 0) {
          throw new Error(`Quantity for “${displayName}” must be greater than zero.`);
        }

        if (landedCost > 0 && !(Number(raw.costTotal) > 0)) throw new Error("Enter the purchase price alongside additional landed costs.");

        const sellingPrice = raw.sellingPrice === undefined ? undefined : round2(raw.sellingPrice);
        if (sellingPrice !== undefined && (!Number.isFinite(sellingPrice) || sellingPrice <= 0)) {
          throw new Error(`Enter a positive selling price for ${displayName}.`);
        }

        if (raw.productId) {
          const product = await tx.product.findUnique({ where: { id: raw.productId }, include: { units: true } });
          if (!product) throw new Error(`“${displayName}” is no longer in the catalog.`);

          const ordered = orderedLines.get(product.id);
          const { unitName, factor } = ordered?.unitName && ordered.unitName === raw.unitName
            ? { unitName: ordered.unitName, factor: ordered.unitFactor }
            : resolveUnit(product, raw.unitName);
          if (requiresWholeQuantity(unitName) && !Number.isSafeInteger(quantity)) {
            throw new Error(`Enter a whole number of ${unitName} packs for ${product.name}.`);
          }
          const delta = round2(quantity * factor);
          if (delta <= 0) throw new Error(`Quantity for “${displayName}” must be greater than zero.`);

          if (ordered) {
            const remaining = round2(ordered.quantity - ordered.receivedQuantity);
            if (delta > remaining) throw new Error(`Only ${formatQuantity(remaining)} ${product.baseUnit} remain on the order for ${product.name}.`);
            const updated = await tx.supplierOrderLine.updateMany({
              where: { id: ordered.id, receivedQuantity: ordered.receivedQuantity, order: { status: "OPEN" } },
              data: { receivedQuantity: round2(ordered.receivedQuantity + delta) },
            });
            if (!updated.count) throw new Error("The order changed. Reopen it before receiving stock.");
            ordered.receivedQuantity = round2(ordered.receivedQuantity + delta);
            orderReceipts += 1;
          }

          const costTotal = Number(raw.costTotal ?? 0);
          if (!Number.isFinite(costTotal) || costTotal < 0) {
            throw new Error(`Cost for “${displayName}” must be zero or more.`);
          }
          const costEstimate = batch?.useCurrentCost === true && raw.costTotal === undefined && product.costPrice > 0;
          const movementNote = costEstimate
            ? [note, `Stock cost estimated at ${formatNPR(product.costPrice)} per ${product.baseUnit}. Purchase cost not entered.`].filter(Boolean).join(" · ")
            : stockCostNote(note, landedCost);

          if (sellingPrice !== undefined) {
            const sellingUnit = sellingUnits(product).find((unit) => unit.name === raw.sellingUnitName);
            if (!sellingUnit || sellingUnit.factor !== raw.sellingUnitFactor) {
              throw new Error(`The selling pack for ${product.name} changed. Reopen the purchase form and check its price.`);
            }
            const oldPrice = catalogSellingRate(product, sellingUnit.name);
            if (oldPrice !== sellingPrice) {
              const priceData = { wholesalePrice: sellingPrice, retailPrice: sellingPrice };
              if (sellingUnit.name === product.baseUnit) {
                await tx.product.update({ where: { id: product.id }, data: priceData });
              } else {
                await tx.productUnit.update({
                  where: { productId_name: { productId: product.id, name: sellingUnit.name } }, data: priceData,
                });
              }
              await tx.auditLog.create({ data: {
                action: "price_change",
                summary: `${product.name} · ${sellingUnit.name}: ${formatNPR(oldPrice)} → ${formatNPR(sellingPrice)} on purchase ${supplierBillNo ?? billNumber ?? ""}`,
              } });
            }
          }

          await tx.product.update({
            where: { id: product.id },
            data: { stockQuantity: { increment: delta }, ...(supplierId ? { supplierId } : {}) },
          });
          await tx.stockMove.create({
            data: {
              productId: product.id,
              delta,
              reason: "PURCHASE",
              note: movementNote,
              unitName,
              quantity,
              supplierId: moveSupplierId,
              supplierBillNo: moveBillNo,
              purchaseBillId,
              ...receiptRef,
              costTotal: round2(costTotal) || null,
            },
          });

          if (round2(costTotal) > 0) {
            const newCost = product.stockQuantity > 0 && product.costPrice <= 0
              ? 0
              : weightedStockCost(product.stockQuantity, product.costPrice, delta, round2(round2(costTotal) + landedCost));
            await tx.product.update({ where: { id: product.id }, data: { costPrice: newCost } });
            payableAdded += costTotalFor(moveSupplierId, costTotal) ?? 0;
          } else if (product.costPrice > 0 && !costEstimate) {
            await tx.product.update({ where: { id: product.id }, data: { costPrice: 0 } });
          }

          // A new lot came in — refresh the dates (only if this batch has them).
          if (sharedMfg || sharedExp) {
            const dateData: { manufacturingDate?: Date; expiryDate?: Date } = {};
            if (sharedMfg) dateData.manufacturingDate = sharedMfg;
            if (sharedExp) dateData.expiryDate = sharedExp;
            await tx.product.update({ where: { id: product.id }, data: dateData });
          }

          received += delta;
        } else {
          const name = (raw.name ?? "").trim();
          if (!name) throw new Error("Every received item needs a name.");
          const retailPrice = sellingPrice ?? round2(Number(raw.retailPrice ?? 0));
          if (!Number.isFinite(retailPrice) || retailPrice < 0) {
            throw new Error(`Enter a selling price for “${name}”.`);
          }
          if (sharedExp && sharedMfg && sharedExp < sharedMfg) {
            throw new Error(`Expiry cannot be before the manufacturing date for “${name}”.`);
          }

          const rawNewCost = Number(raw.costTotal ?? 0);
          if (!Number.isFinite(rawNewCost) || rawNewCost < 0) {
            throw new Error(`Cost for “${name}” must be zero or more.`);
          }
          // A brand-new product starts with zero stock, so its weighted average is
          // just what this lot cost per base unit. Without this it kept the
          // schema default of 0 and every sale of it reported pure profit.
          const newCost = round2(rawNewCost);
          const baseUnit = (raw.baseUnit || "packet").trim().toLowerCase() || "packet";
          const buyingPackSize = raw.buyingPackSize ?? 1;
          const buyingUnit = buyingPackSize === 1 ? baseUnit : (raw.unitName ?? "").trim();
          if (isPieceUnit(baseUnit)) throw new Error("Choose a packet, box or carton as the stock unit. Individual pieces are not recorded.");
          if (!Number.isSafeInteger(buyingPackSize) || buyingPackSize < 1 ||
              !buyingUnit || (buyingPackSize > 1 && (isPieceUnit(buyingUnit) || buyingUnit.toLowerCase() === baseUnit))) {
            throw new Error(`Check the buying pack and the number of ${baseUnit} in it for ${name}.`);
          }
          if (requiresWholeQuantity(buyingUnit) && !Number.isSafeInteger(quantity)) {
            throw new Error(`Enter a whole number of ${buyingUnit} packs for ${name}.`);
          }
          const stockReceived = round2(quantity * buyingPackSize);
          if (!Number.isFinite(stockReceived) || stockReceived <= 0 ||
              (requiresWholeQuantity(baseUnit) && !Number.isSafeInteger(stockReceived))) {
            throw new Error(`Enter a valid stock quantity for ${name}.`);
          }
          const unitCost = newCost > 0 ? weightedStockCost(0, 0, stockReceived, round2(newCost + landedCost)) : 0;
          await tx.product.create({
            data: {
              name,
              supplierId,
              sellAs: "WHOLESALE",
              category: (raw.category ?? "").trim() || "General",
              barcode: null,
              baseUnit,
              retailPrice,
              wholesalePrice: retailPrice,
              costPrice: unitCost,
              lowStockAt: 10,
              stockQuantity: stockReceived,
              units: buyingPackSize > 1 ? { create: { name: buyingUnit, factor: buyingPackSize } } : undefined,
              manufacturingDate: sharedMfg,
              expiryDate: sharedExp,
              stockMoves: {
                create: {
                  delta: stockReceived,
                  reason: "PURCHASE",
                  note: stockCostNote(note, landedCost),
                  unitName: buyingUnit,
                  quantity,
                  supplierId: moveSupplierId,
                  supplierBillNo: moveBillNo,
                  purchaseBillId,
                  ...receiptRef,
                  costTotal: newCost || null,
                },
              },
            },
          });
          received += stockReceived;
          newProducts += 1;
          payableAdded += costTotalFor(moveSupplierId, raw.costTotal) ?? 0;
        }
      }

      if (order) {
        if (!orderReceipts) throw new Error("Enter a quantity for at least one product on this order.");
        if (order.lines.every((line) => line.receivedQuantity >= line.quantity)) {
          await tx.supplierOrder.update({
            where: { id: order.id }, data: { status: "RECEIVED", closedAt: new Date() },
          });
        }
      }

      const paidAmount = round2(Number(batch?.paidAmount ?? 0));
      if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > round2(payableAdded)) {
        throw new Error("Amount paid must be between zero and the purchase total.");
      }
      if (bill && declaredTotal !== undefined && Math.abs(round2(declaredTotal) - round2(payableAdded)) > 0.01) {
        throw new Error("The item costs must add up to the bill total. Include VAT and other bill charges in the item costs.");
      }

      // Taking stock in stays open to helpers, but the moment a cost is recorded
      // this stops being a stock count and becomes money: the shop now owes the
      // vendor, or cash left the drawer. Those lines need the owner's lock, the
      // same as recordSupplierPayment. A paid amount can never exceed the
      // payable, so the payable being non-zero covers both writes below.
      if (payableAdded > 0) {
        const guard = await assertBooksUnlockedWith(tx);
        if (!guard.ok) throw new LockedError(guard.error);
      }

      if (paidAmount > 0 && supplierId) {
        await tx.supplierPayment.create({ data: { supplierId, amount: paidAmount, note: `Paid on purchase bill ${supplierBillNo ?? billNumber ?? ""}` } });
        await tx.supplier.update({ where: { id: supplierId }, data: { balance: { decrement: paidAmount } } });
      }

      // One increment for the whole delivery keeps the payable and the ledger
      // in step even if a line's cost was entered without a supplier lot date.
      if (supplierId && payableAdded > 0) {
        await tx.supplier.update({
          where: { id: supplierId },
          data: { balance: { increment: round2(payableAdded) } },
        });
      }

      if (purchaseBillId && accumulateBillTotal && payableAdded > 0) {
        await tx.purchaseBill.update({
          where: { id: purchaseBillId },
          data: { totalAmount: { increment: round2(payableAdded) } },
        });
      }

      return { received: round2(received), newProducts };
    });

    const result = bill
      ? await withUniqueBillNo(() => highestPurchaseBillNo(), receive)
      : await receive();
    refreshShopPaths(["/", "/inventory", "/inventory/history", "/bills", "/reports", "/suppliers", "/reorder", "/reorder/orders"]);
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof LockedError) return { ok: false, error: error.message, code: "LOCKED" };
    return { ok: false, error: toActionError(error) };
  }
}

export async function listStockMoves(options?: {
  productId?: string;
  take?: number;
}): Promise<ActionResult<StockMoveData[]>> {
  try {
    const moves = await prisma.stockMove.findMany({
      where: options?.productId ? { productId: options.productId } : undefined,
      orderBy: { createdAt: "desc" },
      take: Math.min(options?.take ?? 50, 200),
      include: {
        product: { select: { name: true, baseUnit: true } },
        supplier: { select: { name: true } },
      },
    });
    return {
      ok: true,
      data: moves.map((m) => ({
        id: m.id,
        productName: m.product.name,
        baseUnit: m.product.baseUnit,
        delta: m.delta,
        reason: m.reason,
        note: m.note,
        unitName: m.unitName,
        quantity: m.quantity,
        supplierName: m.supplier?.name ?? null,
        supplierBillNo: m.supplierBillNo,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Suppliers (what the shop owes its vendors)                           */
/* ------------------------------------------------------------------ */

function parseSupplierInput(input: SupplierInput) {
  const name = (input.name ?? "").trim();
  if (!name) throw new Error("Supplier name is required.");
  const phone = (input.phone ?? "").trim() || null;
  const address = (input.address ?? "").trim() || null;
  return { name, phone, address };
}

/** Suppliers with what the shop still owes each, highest balance first. */
export async function getSuppliers(): Promise<ActionResult<SupplierData[]>> {
  try {
    const [suppliers, purchases] = await prisma.$transaction([
      prisma.supplier.findMany({ orderBy: [{ balance: "desc" }, { name: "asc" }] }),
      prisma.stockMove.groupBy({
        by: ["supplierId"],
        orderBy: { supplierId: "asc" },
        where: { reason: "PURCHASE", supplierId: { not: null } },
        _sum: { costTotal: true },
        _max: { createdAt: true },
      }),
    ]);
    const purchasesBySupplier = new Map(purchases.map((row) => [row.supplierId, row]));

    return {
      ok: true,
      data: suppliers.map((s) => {
        const history = purchasesBySupplier.get(s.id);
        return {
          id: s.id,
          name: s.name,
          phone: s.phone,
          address: s.address,
          balance: round2(s.balance),
          totalBought: round2(history?._sum?.costTotal ?? 0),
          lastPurchaseAt: history?._max?.createdAt?.toISOString() ?? null,
          createdAt: s.createdAt.toISOString(),
        };
      }),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/** Lightweight list for the supplier picker inside "Receive stock". */
export async function getSupplierOptions(): Promise<ActionResult<SupplierOption[]>> {
  try {
    const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
    return {
      ok: true,
      data: suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        phone: s.phone,
        balance: round2(s.balance),
      })),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function createSupplier(input: SupplierInput): Promise<ActionResult<{ id: string }>> {
  try {
    const data = parseSupplierInput(input);
    const created = await prisma.supplier.create({ data });
    refreshShopPaths(["/suppliers"]);
    return { ok: true, data: { id: created.id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function updateSupplier(id: string, input: SupplierInput): Promise<ActionResult<{ id: string }>> {
  try {
    const data = parseSupplierInput(input);
    await prisma.supplier.update({ where: { id }, data });
    refreshShopPaths(["/suppliers"]);
    return { ok: true, data: { id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/**
 * Removes a supplier. Their purchase history is preserved — the StockMove rows
 * keep the bill number and cost, they just lose the name — so the ledger of
 * what came in when is never silently rewritten.
 */
export async function deleteSupplier(id: string): Promise<ActionResult<{ id: string }>> {
  // Supplier payables are the shop's real money — the lock covers them exactly
  // like a customer's khata.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    // Re-read, check and delete inside one transaction: a PURCHASE landing
    // between the balance check and the delete used to be able to remove a
    // vendor that owed money, silently dropping the payable (the ledger rows
    // only keep their cost note).
    await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({
        where: { id },
        include: { _count: { select: { stockMoves: true, payments: true, orders: true } } },
      });
      if (!supplier) throw new Error("Supplier not found — they may have already been removed.");
      if (supplier._count.orders > 0) throw new Error("This supplier is part of purchase order history.");
      if (Math.abs(supplier.balance) > 0.01) {
        throw new Error(
          `${supplier.name}'s balance is ${round2(supplier.balance).toFixed(2)} — settle or adjust it before removing them.`,
        );
      }
      // Removing the contact detaches the payments (and the stock ledger already
      // does the same) rather than deleting them — a record of cash handed over
      // has to outlive the vendor's entry in the list.
      await tx.supplier.delete({ where: { id } });
    });
    refreshShopPaths(["/suppliers", "/inventory"]);
    return { ok: true, data: { id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/**
 * Records cash handed to a supplier: shrinks what the shop owes them and writes
 * a SupplierPayment row so the payable has a paper trail. Overpaying is allowed
 * and drives the balance negative — that reads as an advance the vendor holds,
 * mirroring how a customer's khata behaves.
 */
export async function recordSupplierPayment(input: {
  supplierId: string;
  amount: number;
  operationId?: string;
  note?: string | null;
}): Promise<ActionResult<{ newBalance: number }>> {
  // Paying a vendor shrinks real money the shop owes — owner PIN, like the
  // customer khata's Record Payment.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    if (input.operationId && !/^[a-f0-9]{32}$/.test(input.operationId)) throw new Error("Invalid payment reference.");
    let alreadySaved = false;
    const amount = round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment amount must be greater than zero.");
    let supplierNameForPayment = "";

    const newBalance = await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
      if (!supplier) throw new Error("Supplier not found — they may have already been removed.");
      supplierNameForPayment = supplier.name;
      if (input.operationId) {
        const entry = await tx.supplierPayment.findUnique({ where: { id: input.operationId } });
        if (entry) {
          if (entry.supplierId !== supplier.id || entry.amount !== amount || entry.note !== ((input.note ?? "").trim() || null)) {
            throw new Error("This payment reference was already used. Check the payment history.");
          }
          alreadySaved = true;
          return supplier.balance;
        }
      }


      const updated = await tx.supplier.update({
        where: { id: supplier.id },
        data: { balance: { decrement: amount } },
      });
      await tx.supplierPayment.create({
        data: {
          id: input.operationId,
          supplierId: supplier.id,
          amount,
          note: (input.note ?? "").trim() || null,
        },
      });
      return updated.balance;
    });

    if (!alreadySaved) await writeAudit(
      "supplier_payment",
      `Paid ${formatNPR(amount)} to ${supplierNameForPayment}${input.note?.trim() ? ` — ${input.note.trim()}` : ""}`,
      { supplierId: input.supplierId, amount, note: input.note ?? null },
    );
    refreshShopPaths(["/suppliers", "/reports", "/closing"]);
    return { ok: true, data: { newBalance: round2(newBalance) } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/** Purchase + payment timeline for one supplier's detail dialog. */
export async function getSupplierDetail(supplierId: string): Promise<ActionResult<SupplierDetailData>> {
  try {
    const supplier = await prisma.supplier.findUnique({
      where: { id: supplierId },
      include: {
        stockMoves: {
          where: { reason: "PURCHASE" },
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { product: { select: { name: true, baseUnit: true } } },
        },
        payments: { orderBy: { createdAt: "desc" }, take: 100 },
      },
    });
    if (!supplier) throw new Error("Supplier not found — they may have already been removed.");

    const purchases: SupplierPurchaseData[] = supplier.stockMoves.map((m) => ({
      id: m.id,
      productName: m.product.name,
      baseUnit: m.product.baseUnit,
      quantity: m.quantity,
      unitName: m.unitName,
      delta: round2(m.delta),
      costTotal: m.costTotal,
      supplierBillNo: m.supplierBillNo,
      note: m.note,
      createdAt: m.createdAt.toISOString(),
    }));
    const payments: SupplierPaymentData[] = supplier.payments.map((p) => ({
      id: p.id,
      amount: round2(p.amount),
      note: p.note,
      createdAt: p.createdAt.toISOString(),
    }));

    // Both lists above are capped at 100 rows for display, so the lifetime
    // figures have to come from the database — totalling the truncated lists
    // under-reported what the shop owes any supplier it buys from often.
    const [boughtAgg, paidAgg] = await Promise.all([
      prisma.stockMove.aggregate({
        where: { supplierId, reason: "PURCHASE" },
        _sum: { costTotal: true },
      }),
      prisma.supplierPayment.aggregate({
        where: { supplierId },
        _sum: { amount: true },
      }),
    ]);
    const lifetimeBought = round2(boughtAgg._sum.costTotal ?? 0);
    const lifetimePaid = round2(paidAgg._sum.amount ?? 0);

    return {
      ok: true,
      data: {
        supplier: {
          id: supplier.id,
          name: supplier.name,
          phone: supplier.phone,
          address: supplier.address,
          balance: round2(supplier.balance),
          totalBought: lifetimeBought,
          lastPurchaseAt: supplier.stockMoves[0]?.createdAt.toISOString() ?? null,
          createdAt: supplier.createdAt.toISOString(),
        },
        purchases,
        payments,
        lifetimeBought,
        lifetimePaid,
      },
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Voiding a transaction (fixing mistakes)                             */
/* ------------------------------------------------------------------ */

/**
 * Removes a wrongly-entered transaction and undoes everything it did:
 * items go back on the shelf (with a VOID ledger row), any udharo due is
 * taken off the customer's khata, and a PAYMENT is charged back to the khata.
 * All inside one atomic transaction.
 */
export async function voidTransaction(transactionId: string): Promise<ActionResult<null>> {
  // A void unwinds stock and khata — the most destructive thing in the app.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    await prisma.$transaction(async (tx) => {
      const transaction = await tx.transaction.findUnique({
        where: { id: transactionId },
        include: {
          items: { include: { product: { select: { name: true } } } },
          customer: { select: { name: true } },
        },
      });
      if (!transaction) throw new Error("This transaction was already removed.");

      const existingReturns = await tx.returnRecord.count({ where: { transactionId } });
      if (existingReturns > 0) {
        throw new Error(
          "This bill has return records against it and cannot be voided directly. Manage returns through the ledger."
        );
      }

      if (isMoneyMovement(transaction.type)) {
        // Reverse a settlement or a refund: the money goes back onto their
        // khata. A refund was money out, so reversing it puts the advance
        // back — decrement for a payout, increment for a payment received.
        if (transaction.customerId) {
          await tx.customer.update({
            where: { id: transaction.customerId },
            data: {
              currentBalance: isMoneyOut(transaction.type)
                ? { decrement: transaction.totalAmount }
                : { increment: transaction.totalAmount },
            },
          });
        }
      } else {
        // A sale: restock every line and reverse any credit given.
        for (const item of transaction.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          });
          await tx.stockMove.create({
            data: {
              productId: item.productId,
              delta: item.quantity,
              reason: "VOID",
              note: `Voided sale #${receiptLabel(transaction.billNumber, transaction.id)}`,
              refType: "TRANSACTION",
              refId: transaction.id,
            },
          });
        }
        // Checkout charged the khata with `total - cash` — advance spent + due
        // left, negative when cash came in over the total (an overpayment that
        // parked as advance). The void takes back exactly that charge:
        // reversing only the due used to confiscate the advance the bill spent,
        // and the advance portion of a voided sale vanished from the khata.
        const cashReceived = round2(transaction.paidAmount - transaction.advanceApplied);
        const khataCharge = round2(transaction.totalAmount - cashReceived);
        if (khataCharge !== 0 && transaction.customerId) {
          await tx.customer.update({
            where: { id: transaction.customerId },
            data: { currentBalance: { decrement: khataCharge } },
          });
        }
      }

      // The trail rides the same transaction as the destruction — a void that
      // commits without its audit row is a hole in the books.
      const who = transaction.customer?.name ? ` for ${transaction.customer.name}` : "";
      await writeAuditTx(
        tx,
        "void",
        isMoneyMovement(transaction.type)
          ? `Voided a khata ${isMoneyOut(transaction.type) ? "refund" : "payment"} of ${formatNPR(transaction.totalAmount)}${who}`
          : `Voided ${transaction.type.toLowerCase()} bill ${receiptLabel(transaction.billNumber, transaction.id)}${who} — ${formatNPR(transaction.totalAmount)}; ${describeItems(transaction.items.map((i) => ({ quantity: i.quantity, unitName: i.unitName, productName: i.product.name })))} back on the shelf`,
        {
          transactionId: transaction.id,
          type: transaction.type,
          billNumber: transaction.billNumber,
          totalAmount: transaction.totalAmount,
          paidAmount: transaction.paidAmount,
          advanceApplied: transaction.advanceApplied,
          customer: transaction.customer?.name ?? null,
          items: transaction.items.map((i) => ({ name: i.product.name, quantity: i.quantity, unitName: i.unitName })),
        },
      );

      await tx.transaction.delete({ where: { id: transaction.id } });
    });

    refreshShopPaths(["/", "/inventory", "/khata", "/reports", "/delivery", "/reorder"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Editing a saved bill (fixing a mistake in place)                    */
/* ------------------------------------------------------------------ */

/**
 * Corrects a wrongly-entered bill IN PLACE — same receipt number, so the
 * paper trail never contradicts itself. Reverses the original line-by-line
 * (items back to the shelf with a VOID ledger row, khata due taken back),
 * then re-prices the edited lines at today's prices (same math as checkout),
 * rewrites the transaction's items/totals, applies the new stock decrement
 * and adjusts each affected customer's khata balance by exactly the delta.
 * All inside one atomic transaction.
 */
export async function editTransaction(
  input: EditTransactionInput,
): Promise<ActionResult<{ transactionId: string; totalAmount: number; paidAmount: number; dueAmount: number }>> {
  // Re-pricing a bill rewrites its totals and the khata behind it.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const original = await tx.transaction.findUnique({
        where: { id: input.transactionId },
        include: {
          items: { include: { product: { select: { name: true } } } },
          customer: { select: { name: true } },
        },
      });
      if (!original) throw new Error("This bill was already removed.");

      const existingReturns = await tx.returnRecord.count({ where: { transactionId: input.transactionId } });
      if (existingReturns > 0) {
        throw new Error(
          "This bill has return records against it and cannot be edited in place. Manage returns through the ledger."
        );
      }
      if (isMoneyMovement(original.type)) {
        throw new Error(
          isMoneyOut(original.type)
            ? "Refunds can't be edited — void it and record a new refund instead."
            : "Khata payments can't be edited — void it and re-record it instead.",
        );
      }

      const cartItems = Array.isArray(input.items) ? input.items : [];
      if (cartItems.length === 0) throw new Error("A bill needs at least one line.");

      const type = original.type === "WHOLESALE" ? "WHOLESALE" : "RETAIL";
      const oldTotal = original.totalAmount;
      const oldPaid = original.paidAmount;
      const oldDue = round2(oldTotal - oldPaid);
      const oldCustomerId: string | null = original.customerId;

      // 1. Reverse the original bill: restock every line, log a VOID row.
      for (const item of original.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { increment: item.quantity } },
        });
        await tx.stockMove.create({
          data: {
            productId: item.productId,
            delta: item.quantity,
            reason: "VOID",
            note: `Edited bill #${receiptLabel(original.billNumber, original.id)}`,
            refType: "TRANSACTION",
            refId: original.id,
          },
        });
      }

      // 2. Re-price the corrected lines — trust the database, never the browser.
      const products = await tx.product.findMany({
        where: { id: { in: cartItems.map((i) => i.productId) } },
        include: { units: true },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      let grossTotal = 0;
      const lines: CheckoutLineResult[] = [];
      for (const item of cartItems) {
        const quantity = Number(item.quantity);
        if (!Number.isFinite(quantity) || quantity <= 0) {
          throw new Error("Every line needs a quantity greater than zero.");
        }
        const product = productMap.get(item.productId);
        if (!product) throw new Error("A product on this bill is no longer in the catalog.");
        const { unitName, factor } = resolveUnit(product, item.unitName);
        const baseQuantity = round2(quantity * factor);
        if (baseQuantity <= 0) throw new Error(`Quantity for ${product.name} must be greater than zero.`);
        const defaultUnitPrice = catalogSellingRate(product, unitName, type === "WHOLESALE" ? "wholesale" : "retail") / factor;
        let unitPrice = defaultUnitPrice;
        if (item.unitPrice != null && Number.isFinite(Number(item.unitPrice))) {
          // Full precision, exactly like checkout — a pack billed at Rs.
          // 100/dozen must land as Rs. 100 here too, not 8.33 × 12.
          const override = Number(item.unitPrice);
          if (override < 0) throw new Error(`Rate for ${product.name} cannot be negative.`);
          unitPrice = override;
        }
        const subtotal = round2(unitPrice * baseQuantity);
        grossTotal += subtotal;
        lines.push({
          productId: product.id,
          name: product.name,
          quantity,
          unitName,
          baseQuantity,
          baseUnit: product.baseUnit,
          unitPrice,
          subtotal,
        });
      }
      grossTotal = round2(grossTotal);

      let discountAmount = 0;
      let discountNote: string | null = null;
      if (input.discount) {
        const raw = Number(input.discount.value);
        if (input.discount.type === "percent") {
          if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
            throw new Error("Enter a discount between 0 and 100%.");
          }
          discountAmount = round2((grossTotal * raw) / 100);
        } else {
          if (!Number.isFinite(raw) || raw < 0) throw new Error("Discount amount must be zero or more.");
          discountAmount = Math.min(round2(raw), grossTotal);
        }
        if (discountAmount > 0) discountNote = (input.discount.note ?? "").trim() || null;
      }
      const newTotal = round2(grossTotal - discountAmount);
      assertSaleMeetsCostFloor(lines, productMap, grossTotal, newTotal, await readPricingSettings(tx), original.isPanBill);

      // The cash already collected stays with the bill — a correction never
      // claws back cash the customer genuinely handed over. paidAmount mixes
      // that cash with any advance the bill spent, so unpack it first:
      // advance is given back before cash is touched, and a bill that moves to
      // a different customer drops the advance entirely — that credit belongs
      // to the old customer's khata, and the new one never handed it over.
      const oldCash = round2(oldPaid - original.advanceApplied);
      const customerChanged = input.customerId !== oldCustomerId;
      const newCash = customerChanged ? Math.min(oldCash, newTotal) : oldCash;
      const newAdvanceApplied = customerChanged
        ? 0
        : round2(Math.min(original.advanceApplied, Math.max(newTotal - newCash, 0)));
      const newPaid = round2(newCash + newAdvanceApplied);
      const newDue = round2(Math.max(newTotal - newPaid, 0));
      const paymentStatus = newDue <= 0 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UDHARO";
      if (newDue > 0 && !input.customerId) {
        throw new Error("A bill with an outstanding amount needs a khata customer.");
      }

      // Same-product lines in different units share one shelf — aggregate.
      const stockNeeded = new Map<string, number>();
      for (const line of lines) {
        stockNeeded.set(line.productId, round2((stockNeeded.get(line.productId) ?? 0) + line.baseQuantity));
      }
      for (const [productId, needed] of stockNeeded) {
        const product = productMap.get(productId)!;
        if (product.stockQuantity < needed) {
          throw new Error(
            `Not enough stock for ${product.name}. Available: ${product.stockQuantity} ${product.baseUnit}.`,
          );
        }
      }

      // 3. Rewrite the bill in place — same receipt number.
      // A PAN bill's tax breakdown is derived from its total, so a corrected
      // total has to carry it along: the printed tax invoice and the
      // accountant's CSV both read these straight off the row, and leaving the
      // old figures behind made the parts stop adding up to the whole.
      const editedVat = original.isPanBill ? panVatSplit(newTotal) : { taxableAmount: 0, vatAmount: 0 };
      await tx.transaction.update({
        where: { id: original.id },
        data: {
          customerId: input.customerId,
          totalAmount: newTotal,
          unitemizedCost: null,
          discountAmount,
          discountNote,
          paidAmount: newPaid,
          advanceApplied: newAdvanceApplied,
          paymentStatus,
          taxableAmount: editedVat.taxableAmount,
          vatAmount: editedVat.vatAmount,
          items: {
            deleteMany: {},
            create: lines.map((line) => ({
              productId: line.productId,
              quantity: line.baseQuantity,
              unitName: line.unitName === line.baseUnit ? "" : line.unitName,
              unitPrice: line.unitPrice,
              subtotal: line.subtotal,
              // Freeze this lot's cost onto the line: restocking at a new cost
              // must never rewrite the profit the shop made today.
              costAtSale: productMap.get(line.productId)?.costPrice ?? null,
            })),
          },
        },
      });

      // Synchronize Payment rows if they exist for this bill
      const existingPayments = await tx.payment.findMany({ where: { transactionId: original.id } });
      if (existingPayments.length > 0) {
        if (paymentStatus === "UDHARO") {
          await tx.payment.deleteMany({ where: { transactionId: original.id } });
          await tx.payment.create({
            data: { transactionId: original.id, method: "UDHARO", amount: newTotal },
          });
        } else if (newPaid > 0) {
          if (newDue > 0) {
            const udharoRow = existingPayments.find((p) => p.method === "UDHARO");
            if (udharoRow) {
              await tx.payment.update({ where: { id: udharoRow.id }, data: { amount: newDue } });
            } else {
              await tx.payment.create({ data: { transactionId: original.id, method: "UDHARO", amount: newDue } });
            }
          } else {
            await tx.payment.deleteMany({ where: { transactionId: original.id, method: "UDHARO" } });
          }
        }
      }

      for (const line of lines) {
        await tx.product.update({
          where: { id: line.productId },
          data: { stockQuantity: { decrement: line.baseQuantity } },
        });
        await tx.stockMove.create({
          data: {
            productId: line.productId,
            delta: -line.baseQuantity,
            reason: "SALE",
            unitName: line.unitName,
            quantity: line.quantity,
            refType: "TRANSACTION",
            refId: original.id,
          },
        });
      }

      // 4. Khata: a sale contributes exactly `total - cash` to a balance
      // (advance spent + due left), so the correction re-homes that charge.
      if (input.customerId === oldCustomerId && input.customerId) {
        // Same customer, cash untouched: the whole correction lands as the
        // change in the charge. A shrunk bill returns the due AND any advance
        // it spent, and cash over the corrected total parks itself as advance
        // on the khata — the drawer and the books stay in agreement.
        const delta = round2(newTotal - newCash - original.advanceApplied - oldDue);
        if (delta !== 0) {
          await tx.customer.update({
            where: { id: input.customerId },
            data: { currentBalance: { increment: delta } },
          });
        }
      } else {
        // The old bill's whole contribution comes off the old customer, plus
        // any cash the moved bill doesn't take — together `oldTotal - newCash`
        // — and that excess stays with them as advance. The new customer
        // carries only the moved bill's own charge (`total - cash`).
        if (oldCustomerId) {
          const remove = round2(oldTotal - newCash);
          if (remove !== 0) {
            await tx.customer.update({
              where: { id: oldCustomerId },
              data: { currentBalance: { decrement: remove } },
            });
          }
        }
        if (input.customerId) {
          const add = round2(newTotal - newCash);
          if (add !== 0) {
            await tx.customer.update({
              where: { id: input.customerId },
              data: { currentBalance: { increment: add } },
            });
          }
        }
      }

      await writeAuditTx(tx, "edit_bill", `Corrected bill ${receiptLabel(original.billNumber, original.id)}${original.customer?.name ? ` for ${original.customer.name}` : ""} — ${formatNPR(oldTotal)} → ${formatNPR(newTotal)}`, {
        billNumber: original.billNumber,
        oldTotal,
        newTotal,
        oldPaid,
        newPaid,
        newDue,
        oldItems: original.items.map((i) => ({ name: i.product.name, quantity: i.quantity, unitName: i.unitName })),
        newItems: lines.map((l) => ({ name: l.name, quantity: l.quantity, unitName: l.unitName })),
      });

      return {
        transactionId: original.id,
        totalAmount: newTotal,
        paidAmount: newPaid,
        dueAmount: newDue,
      };
    });

    refreshShopPaths(["/", "/inventory", "/khata", "/reports", "/delivery", "/reorder"]);
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Customers (Khata)                                                   */
/* ------------------------------------------------------------------ */

function parseCustomerInput(input: CustomerInput) {
  const name = (input.name ?? "").trim();
  if (!name) throw new Error("Customer name is required.");
  const phone = (input.phone ?? "").trim();
  if (!phone) throw new Error("Customer phone number is required.");
  const digits = asciiPhoneDigits(phone);
  if (!/^\+?[0-9 ()-]+$/.test(digits) || !/^\d{7,15}$/.test(digits.replace(/\D/g, ""))) {
    throw new Error("Enter a valid customer phone number with 7 to 15 digits.");
  }
  const creditLimit =
    input.creditLimit != null && Number.isFinite(Number(input.creditLimit)) && Number(input.creditLimit) > 0
      ? round2(Number(input.creditLimit))
      : null;
  return {
    name,
    phone,
    address: (input.address ?? "").trim(),
    creditLimit,
  };
}

export async function createCustomer(input: CustomerInput): Promise<ActionResult<{ id: string }>> {
  try {
    const data = parseCustomerInput(input);
    const customer = await prisma.customer.create({ data });
    refreshShopPaths(["/", "/khata"]);
    return { ok: true, data: { id: customer.id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function importBulkEntries(kind: BulkEntryKind, input: string): Promise<ActionResult<{ count: number }>> {
  try {
    if (kind !== "customers" && kind !== "products") throw new Error("Choose customers or products.");
    const rows = parseBulkRows(kind, input);
    const checkRow = <T,>(row: (typeof rows)[number], parse: (cells: string[]) => T) => {
      try {
        return { ...row, data: parse(row.cells) };
      } catch (error) {
        throw new Error(`Row ${row.number}: ${toActionError(error)}`);
      }
    };
    const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
    const digits = (value: string) => asciiPhoneDigits(value).replace(/\D/g, "");
    await prisma.$transaction(async (tx) => {
      if (kind === "customers") {
        const customers = rows.map((row) => checkRow(row, (cells) => parseCustomerInput(bulkCustomer(cells))));
        const existing = await tx.customer.findMany({ where: { phone: { not: null } }, select: { name: true, phone: true } });
        const key = (name: string, phone: string) => JSON.stringify([normalize(name), digits(phone)]);
        const seen = new Set(existing.map((customer) => key(customer.name, customer.phone ?? "")));
        for (const { number, data } of customers) {
          const identity = key(data.name, data.phone);
          if (seen.has(identity)) throw new Error(`Row ${number}: a customer already has this name and phone.`);
          seen.add(identity);
        }
        await tx.customer.createMany({ data: customers.map((row) => row.data) });
      } else {
        const products = rows.map((row) => checkRow(row, (cells) => parseProductInput(bulkProduct(cells))));
        const existing = await tx.product.findMany({ select: { name: true, category: true, baseUnit: true, barcode: true } });
        const key = (product: (typeof existing)[number]) => product.barcode
          ? JSON.stringify(["barcode", product.barcode])
          : JSON.stringify(["product", normalize(product.name), normalize(product.category), normalize(product.baseUnit)]);
        const seen = new Set(existing.map(key));
        for (const { number, data } of products) {
          const identity = key(data);
          if (seen.has(identity)) throw new Error(`Row ${number}: a matching product already exists.`);
          seen.add(identity);
          await writeProduct(tx, data);
        }
      }
    }, { timeout: 20_000 });
    refreshShopPaths(["/", "/khata", "/inventory", "/reports", "/reorder"]);
    return { ok: true, data: { count: rows.length } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function updateCustomer(id: string, input: CustomerInput): Promise<ActionResult<{ id: string }>> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const data = parseCustomerInput(input);
    const customer = await prisma.customer.update({ where: { id }, data });
    refreshShopPaths(["/", "/khata"]);
    return { ok: true, data: { id: customer.id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/** Marks a customer as a regular (or un-marks them) so they surface first everywhere. */
export async function setCustomerFavorite(id: string, favorite: boolean): Promise<ActionResult<null>> {
  try {
    await prisma.customer.update({ where: { id }, data: { isFavorite: favorite } });
    refreshShopPaths(["/", "/khata"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function deleteCustomer(id: string): Promise<ActionResult<null>> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new Error("Customer not found — they may already have been removed.");
    // A negative balance is an advance the customer left with the shop. Deleting
    // them there would silently write that money off, so both directions block.
    if (Math.abs(customer.currentBalance) > 0.01) {
      const owed = customer.currentBalance > 0;
      throw new Error(
        owed
          ? `${customer.name} still owes Rs. ${customer.currentBalance.toFixed(2)}. Record their payment before deleting them.`
          : `${customer.name} has an advance of Rs. ${Math.abs(customer.currentBalance).toFixed(2)} with the shop. Refund it or keep them on the list.`,
      );
    }
    // Their history is part of the shop's permanent record — a settled regular
    // with years of bills keeps their khata line (mirrors deleteProduct).
    const [billCount, deliveryCount] = await Promise.all([
      prisma.transaction.count({ where: { customerId: id } }),
      prisma.deliveryLog.count({ where: { customerId: id } }),
    ]);
    if (billCount > 0 || deliveryCount > 0) {
      throw new Error(
        `${customer.name} has sales or deliveries on file — their history stays in the books, so the khata line stays too.`,
      );
    }
    await prisma.customer.delete({ where: { id } });
    refreshShopPaths(["/", "/khata"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Billing (Counter)                                                   */
/* ------------------------------------------------------------------ */

/**
 * The highest sales-bill number issued so far.
 *
 * Compared numerically, not as text: zero-padded numbers only sort correctly
 * while they stay within BILL_NO_WIDTH digits, and the day the shop crosses
 * bill 99999 a lexicographic "highest" keeps returning 99999 — proposing the
 * same colliding number on every checkout, forever.
 */
async function highestSalesBillNo(client: Prisma.TransactionClient | typeof prisma = prisma): Promise<number> {
  const rows = await client.$queryRaw<{ max_no: number | null }[]>`
    SELECT MAX(CAST("billNumber" AS INTEGER)) AS max_no FROM "Transaction" WHERE "billNumber" IS NOT NULL`;
  // SQLite INTEGER arrives as a BigInt through $queryRaw — a bare `+ 1` on it
  // throws "Cannot mix BigInt and other types", which made the SECOND sale of
  // the shop's life fail at the till (the first saw MAX = NULL → 0).
  return Number(rows[0]?.max_no ?? 0);
}

/** The vendor-bill twin of highestSalesBillNo. The padded bill numbers sort
 *  correctly as text only while they stay five digits: the sixth digit makes
 *  "100000" sort below "99999", so a text `orderBy` would hand back 99999 for
 *  ever and every later insert would collide. Comparing as integers instead
 *  keeps the numbering alive past that width. */
async function highestPurchaseBillNo(client: Prisma.TransactionClient | typeof prisma = prisma): Promise<number> {
  const rows = await client.$queryRaw<{ max_no: number | null }[]>`
    SELECT MAX(CAST("billNumber" AS INTEGER)) AS max_no FROM "PurchaseBill" WHERE "billNumber" IS NOT NULL`;
  return Number(rows[0]?.max_no ?? 0);
}

/**
 * The number the next sale will be issued under. Read inside the sale's own
 * transaction: SQLite serialises writers, so a second till finishing a sale
 * cannot slip a row in between the read and the write, and the unique index
 * behind `billNumber` is the backstop if it ever does.
 */
async function nextSalesBillNo(tx: Prisma.TransactionClient): Promise<string> {
  return padBillNo((await highestSalesBillNo(tx)) + 1);
}

/** Shown on the counter as "the number this bill will get" — never typed. */
export async function previewSalesBillNumber(): Promise<ActionResult<string>> {
  try {
    return { ok: true, data: await nextSalesBillNo(prisma as unknown as Prisma.TransactionClient) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function getCartPrices(input: {
  items: QuoteLineInput[];
  customerId: string | null;
  type: "RETAIL" | "WHOLESALE";
  vat: boolean;
}): Promise<ActionResult<PricingQuote[]>> {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: input.items.map((item) => item.productId) } },
        include: { units: true },
      });
      const productMap = new Map(products.map((product) => [product.id, product]));
      const lines = input.items.map((item) => {
        const product = productMap.get(item.productId);
        if (!product) throw new Error("A product was removed from the catalog.");
        return priceLine(product, item, "WHOLESALE");
      });
      return quotePrices(tx, await readPricingSettings(tx), lines, input.customerId, "WHOLESALE", input.vat);
    });
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function recordDiscardedPricing(input: Parameters<typeof getCartPrices>[0] & {
  tokens: string[];
}): Promise<void> {
  // A cleared register is an observation, not evidence of a customer
  // rejecting a price. The cashier can also restore it using Undo.
  const result = await getCartPrices(input);
  if (!result.ok || result.data.length === 0 || !result.data.every((quote, index) => quote.token === input.tokens[index])) return;
  await writeAudit("pricing_discarded", "Cleared a quoted register", {
    customerId: input.customerId,
    type: input.type,
    predictorVersion: PREDICTOR_VERSION,
    completed: false,
    lines: input.items.map((item, index) => ({ ...item, quote: result.data[index] })),
  });
}

/**
 * Atomically: creates the Transaction + TransactionItems, decrements stock
 * (with a StockMove ledger entry per line), and (for udharo/partial) adds the
 * outstanding due to the customer's khata balance. All inside one Prisma
 * interactive transaction so a power cut mid-sale can never leave the books
 * half-written.
 */
export async function checkout(input: CheckoutInput): Promise<ActionResult<CheckoutResult>> {
  try {
    const cartItems = Array.isArray(input.items) ? input.items : [];
    if (cartItems.length === 0) throw new Error("The cart is empty — add products before checkout.");

    const type = "WHOLESALE" as const;

    const { attemptId, creditOverridePin: _pin, ...sale } = input;
    if (attemptId !== undefined && !/^[a-f0-9]{32}$/.test(attemptId)) {
      throw new Error("Invalid checkout attempt. Reopen payment and try again.");
    }
    const fingerprint = attemptId
      ? createHash("sha256").update(JSON.stringify(sale, (_key, value: unknown) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) return value;
          return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
        })).digest("hex")
      : null;

    const result = await prisma.$transaction(async (tx): Promise<ActionResult<CheckoutResult>> => {
      if (attemptId && fingerprint) {
        // Claim the request before any reads or ledger writes. The claim and
        // receipt commit together, and another request with this ID waits.
        const claimed = await tx.$executeRaw`
          INSERT INTO "CheckoutAttempt" ("id", "fingerprint")
          VALUES (${attemptId}, ${fingerprint})
          ON CONFLICT("id") DO NOTHING
        `;
        if (claimed === 0) {
          const previous = await tx.checkoutAttempt.findUniqueOrThrow({ where: { id: attemptId } });
          if (previous.fingerprint !== fingerprint || !previous.result) {
            throw new Error("This checkout reference belongs to a different sale.");
          }
          const receipt = JSON.parse(previous.result) as CheckoutResult;
          const bill = await tx.transaction.findUnique({ where: { id: receipt.transactionId }, select: { id: true } });
          return bill
            ? { ok: true, data: receipt }
            : { ok: false, error: "This sale was already saved and later voided.", code: "SALE_VOIDED" };
        }
      }

      // Resolve the customer: pick an existing one or create on the spot.
      let customerId: string | null = input.customerId || null;
      if (!customerId && input.newCustomer) {
        const created = await tx.customer.create({ data: parseCustomerInput(input.newCustomer) });
        customerId = created.id;
      }

      const products = await tx.product.findMany({
        where: { id: { in: cartItems.map((item) => item.productId) } },
        include: { units: true },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      const settings = await readPricingSettings(tx);
      const pricedLines = cartItems.map((item) => {
        const product = productMap.get(item.productId);
        if (!product) throw new Error("A product in the cart was removed from stock. Please start a new bill.");
        return priceLine(product, item, type);
      });
      const quotes = await quotePrices(tx, settings, pricedLines, customerId, type, input.isPanBill === true);
      let grossTotal = 0;
      const lines: CheckoutLineResult[] = [];
      const decisions = [];
      for (const [index, item] of cartItems.entries()) {
        const { product, quantity, unitName, factor, baseQuantity } = pricedLines[index];
        const quote = quotes[index];
        const choice = item.pricing?.choice ?? (item.unitPrice === undefined ? "standard" : "manual");
        if (item.pricing && item.pricing.token !== quote.token) {
          throw new PricingChangedError(`Pricing changed for ${product.name}. Review the refreshed bill before paying.`);
        }
        let unitPrice: number;
        if (choice === "manual") {
          unitPrice = Number(item.unitPrice);
          if (!Number.isFinite(unitPrice) || unitPrice < 0) {
            throw new Error(`Enter a valid rate for ${product.name}.`);
          }
        } else if (choice === "standard" || choice === "suggested") {
          const rate = choice === "standard" ? quote.normalRate : quote.suggestedRate;
          if (quote.issue || rate === null) throw new Error(quote.issue ?? `The suggested price for ${product.name} is no longer available.`);
          unitPrice = rate / factor;
        } else {
          throw new Error("Choose a valid price for this item.");
        }
        decisions.push({
          productId: product.id, quantity: baseQuantity, costPrice: product.costPrice,
          baseUnit: product.baseUnit, soldUnit: unitName, soldQuantity: quantity,
          stockAtSale: product.stockQuantity, saleCostPerBaseUnit: settings.saleCosts[product.id] ?? 0,
          quote, choice, reason: choice === "manual" ? item.pricing?.reason?.trim().slice(0, 200) || null : null,
          selectedUnitPrice: unitPrice,
        });
        const subtotal = round2(unitPrice * baseQuantity);
        grossTotal += subtotal;
        lines.push({
          productId: product.id,
          name: product.name,
          quantity,
          unitName,
          baseQuantity,
          baseUnit: product.baseUnit,
          unitPrice,
          subtotal,
        });
      }
      grossTotal = round2(grossTotal);

      // Bhaansi: a flat rupee amount or a percent of the gross, folded into the
      // bill before payment so the counter total always matches the drawer.
      let discountAmount = 0;
      let discountNote: string | null = null;
      if (input.discount) {
        const raw = Number(input.discount.value);
        if (input.discount.type === "percent") {
          if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
            throw new Error("Enter a discount between 0 and 100%.");
          }
          discountAmount = round2((grossTotal * raw) / 100);
        } else {
          if (!Number.isFinite(raw) || raw < 0) throw new Error("Discount amount must be zero or more.");
          discountAmount = Math.min(round2(raw), grossTotal);
        }
        if (discountAmount > 0) discountNote = (input.discount.note ?? "").trim() || null;
      }
      const totalAmount = round2(grossTotal - discountAmount);
      assertSaleMeetsCostFloor(lines, productMap, grossTotal, totalAmount, settings, input.isPanBill === true);

      // Amount actually collected, including cash and digital payments.
      // An advance or new udharo is accounted for separately below.
      const cash = round2(Number(input.paidAmount));
      if (!Number.isFinite(cash) || Number(input.paidAmount) < 0) throw new Error("Enter a valid paid amount.");
      const paymentMethods = ["CASH", "FONEPAY", "ESEWA", "KHALTI", "CARD", "BANK", "UDHARO"];
      const enteredPayments = Array.isArray(input.payments) ? input.payments.map((payment) => {
        if (!paymentMethods.includes(payment.method) || !Number.isFinite(payment.amount) || payment.amount < 0) {
          throw new Error("Choose a valid payment method and enter an amount of zero or more.");
        }
        return { method: payment.method, amount: round2(payment.amount), reference: payment.reference?.trim() || null };
      }) : [];
      const collectedPayments = enteredPayments.filter((payment) => payment.method !== "UDHARO" && payment.amount > 0);
      const enteredCredit = round2(enteredPayments.reduce((total, payment) => payment.method === "UDHARO" ? total + payment.amount : total, 0));
      if (enteredPayments.length > 0) {
        const collected = round2(collectedPayments.reduce((total, payment) => total + payment.amount, 0));
        if (collected !== cash || (enteredCredit > 0 && round2(collected + enteredCredit) !== totalAmount)) {
          throw new Error("The payment amounts no longer match this bill. Review the amounts and try again.");
        }
      }
      let dueAmount = round2(Math.max(totalAmount - cash, 0));

      // Money the customer already handed over as advance comes off this bill
      // before any new credit is added. Without this, a customer holding Rs.
      // 200 advance buys a Rs. 150 item, pays Rs. 150 in cash, and still has
      // the Rs. 200 advance sitting on the khata — the shop has effectively
      // paid them twice for the same shopping.
      let advanceApplied = 0;
      if (customerId && dueAmount > 0) {
        const existing = await tx.customer.findUnique({
          where: { id: customerId },
          select: { currentBalance: true },
        });
        const advance = round2(Math.max(-(existing?.currentBalance ?? 0), 0));
        advanceApplied = round2(Math.min(advance, dueAmount));
        if (advanceApplied > 0) dueAmount = round2(dueAmount - advanceApplied);
      }

      // Cash over the total is never silently dropped — the old clamp made a
      // drawer overage vanish with no ledger row to explain it at closing
      // time. A walk-in overpay is a mistake to fix at the till; a khata
      // customer's overpay parks on their account as advance.
      const overpaid = round2(Math.max(cash - totalAmount, 0));
      if (overpaid > 0 && !customerId) {
        throw new Error(
          "Cash received is more than the bill total. Return the change, or select a customer to keep the extra as advance.",
        );
      }

      const paymentStatus =
        dueAmount <= 0 ? "PAID" : round2(cash + advanceApplied) > 0 ? "PARTIAL" : "UDHARO";
      if (dueAmount > 0 && !customerId) {
        throw new Error("Udharo (credit) sales need a customer on the khata. Select or create one to continue.");
      }

      // Check customer credit limit before proceeding with udharo
      const netUdharoAdded = round2(totalAmount - cash);
      if (customerId && netUdharoAdded > 0) {
        const cust = await tx.customer.findUnique({
          where: { id: customerId },
          select: { name: true, currentBalance: true, creditLimit: true },
        });
        if (cust && cust.creditLimit != null && cust.creditLimit > 0) {
          const projected = round2(cust.currentBalance + netUdharoAdded);
          if (projected >= cust.creditLimit) {
            let authorized = false;
            const [hashRow, saltRow] = await Promise.all([
              tx.appSetting.findUnique({ where: { key: "pinHash" } }),
              tx.appSetting.findUnique({ where: { key: "pinSalt" } }),
            ]);

            if (!hashRow?.value || !saltRow?.value) {
              authorized = true;
            } else if (input.creditOverridePin) {
              // This is the second surface that accepts an owner PIN, so it has
              // to honour the same lock as the unlock form — a verify that does
              // not count its guesses is just a quieter way to brute-force one.
              const locked = await pinLockMessageFrom(tx);
              if (locked) throw new PinRejectedError(locked, false);
              authorized = pinMatches(input.creditOverridePin.trim(), hashRow.value, saltRow.value);
              if (!authorized) {
                throw new PinRejectedError("Invalid owner PIN. Authorization failed.", true);
              }
              // A correct PIN ends the streak, exactly as unlocking does — read
              // and cleared on this transaction's own connection.
              await tx.appSetting.upsert({
                where: { key: "pinFailCount" },
                update: { value: "0" },
                create: { key: "pinFailCount", value: "0" },
              });
            }
            if (!authorized) {
              throw new Error(
                `Credit limit of Rs. ${cust.creditLimit} reached or exceeded (projected: Rs. ${projected}). Owner PIN override required.`
              );
            }

            await writeAuditTx(
              tx,
              "credit_override",
              `Credit limit override: bill of Rs. ${totalAmount} (Udharo Rs. ${netUdharoAdded}) allowed for ${cust.name} beyond limit Rs. ${cust.creditLimit}`,
              {
                customerId,
                customerName: cust.name,
                creditLimit: cust.creditLimit,
                previousBalance: cust.currentBalance,
                udharoAmount: netUdharoAdded,
                projectedBalance: projected,
                operator: input.operatorName ?? "Owner/Cashier",
              }
            );
          }
        }
      }

      // Guard stock before writing anything. Lines for the same product in
      // different units (3 kg + 1 Bora) draw from one shelf, so the check is
      // per product across lines, not line by line.
      const stockNeeded = new Map<string, number>();
      for (const line of lines) {
        stockNeeded.set(line.productId, round2((stockNeeded.get(line.productId) ?? 0) + line.baseQuantity));
      }
      for (const [productId, needed] of stockNeeded) {
        const product = productMap.get(productId)!;
        if (product.stockQuantity < needed) {
          throw new Error(
            `Not enough stock for ${product.name}. Available: ${product.stockQuantity} ${product.baseUnit}, requested: ${needed} ${product.baseUnit}.`,
          );
        }
      }

      const { taxableAmount, vatAmount } = input.isPanBill
        ? panVatSplit(totalAmount)
        : { taxableAmount: 0, vatAmount: 0 };

      // Link to active cashier shift if one is currently open
      let shiftId: string | null = null;
      try {
        const activeShift = await tx.cashierShift.findFirst({
          where: { status: "OPEN" },
          orderBy: { openedAt: "desc" },
          select: { id: true },
        });
        if (activeShift) shiftId = activeShift.id;
      } catch {
        // Shift linkage is best-effort
      }

      const recordedPayments = enteredPayments.length > 0
        ? collectedPayments
        : cash > 0 ? [{ method: "CASH" as const, amount: cash, reference: null }] : [];
      if (dueAmount > 0) {
        recordedPayments.push({ method: "UDHARO", amount: dueAmount, reference: null });
      }

      const transaction = await tx.transaction.create({
        data: {
          customerId,
          type,
          totalAmount,
          discountAmount,
          discountNote,
          paidAmount: round2(cash + advanceApplied),
          // Cash actually received. paidAmount above also counts advance that
          // came off the khata, so the cash-in reports subtract this back out
          // rather than counting money the drawer never saw.
          advanceApplied,
          paymentStatus,
          isPanBill: input.isPanBill === true,
          taxableAmount,
          vatAmount,
          operatorName: input.operatorName?.trim() || null,
          shiftId,
          // Automatic and unique — the shopkeeper never types it, and the
          // printed bill carries this same number.
          billNumber: await nextSalesBillNo(tx),
          payments: { create: recordedPayments },
          items: {
            create: lines.map((line) => ({
              productId: line.productId,
              quantity: line.baseQuantity,
              unitName: line.unitName === line.baseUnit ? "" : line.unitName,
              unitPrice: line.unitPrice,
              subtotal: line.subtotal,
              // The corrected goods are sold at today's cost.
              costAtSale: productMap.get(line.productId)?.costPrice ?? null,
            })),
          },
        },
      });

      await writeAuditTx(tx, "pricing_sale", `Pricing for bill #${transaction.billNumber}`, {
        transactionId: transaction.id, customerId, cashier: transaction.operatorName,
        predictorVersion: PREDICTOR_VERSION, completed: true,
        type, vat: input.isPanBill === true, policy: settings.policy,
        paymentMethods: recordedPayments.map(({ method, amount }) => ({ method, amount })),
        discountAmount, grossTotal, totalAmount,
        lines: decisions.map((decision, index) => ({
          ...decision,
          finalUnitPrice: lines[index].subtotal * (totalAmount / grossTotal) / decision.quantity,
        })),
      });

      for (const line of lines) {
        await tx.product.update({
          where: { id: line.productId },
          data: { stockQuantity: { decrement: line.baseQuantity } },
        });
        await tx.stockMove.create({
          data: {
            productId: line.productId,
            delta: -line.baseQuantity,
            reason: "SALE",
            unitName: line.unitName,
            quantity: line.quantity,
            refType: "TRANSACTION",
            refId: transaction.id,
          },
        });
      }

      // A sale adds exactly `total - cash` to the khata: advance spent + due
      // left, or (cash over the total) a negative amount that parks the
      // overpayment as advance. A Rs. 200 advance covering a Rs. 150 bill must
      // leave Rs. 50 of advance behind, not Rs. 200.
      const khataDelta = round2(totalAmount - cash);
      if (customerId && khataDelta !== 0) {
        await tx.customer.update({
          where: { id: customerId },
          data: { currentBalance: { increment: khataDelta } },
        });
      }

      const receipt: CheckoutResult = {
        transactionId: transaction.id,
        createdAt: transaction.createdAt.toISOString(),
        billNumber: transaction.billNumber,
        isPanBill: transaction.isPanBill,
        taxableAmount,
        vatAmount,
        operatorName: transaction.operatorName,
        type,
        grossTotal,
        discountAmount,
        discountNote,
        totalAmount,
        paidAmount: round2(cash + advanceApplied),
        advanceApplied,
        dueAmount,
        paymentStatus,
        payments: recordedPayments,
        lines,
      };
      if (attemptId) {
        await tx.checkoutAttempt.update({ where: { id: attemptId }, data: { result: JSON.stringify(receipt) } });
      }
      return { ok: true, data: receipt };
      // SQLite serialises writers, so a second till checking out at the same
      // moment makes this transaction wait on the write lock. The default 5s
      // budget is not enough headroom for a sale to survive that — a sale must
      // not fail outright because someone else rang one up a second earlier.
    }, { timeout: 20_000, maxWait: 20_000 });

    if (result.ok) {
      try {
        refreshShopPaths(["/", "/inventory", "/khata", "/reports", "/delivery", "/reorder"]);
      } catch (error) {
        console.error("Could not refresh shop views after saving a sale", error);
      }
    }
    return result;
  } catch (error) {
    if (error instanceof PinRejectedError) {
      // Counted here, not where the guess was made: the transaction that saw it
      // has already rolled back, and an increment written inside would have gone
      // with it — leaving the lock permanently disengaged on this path.
      if (error.countFailure) await registerPinFailure();
      return { ok: false, error: error.message };
    }
    if (error instanceof PricingChangedError) return { ok: false, error: error.message, code: "PRICING_CHANGED" };
    if (input?.attemptId && (error instanceof Prisma.PrismaClientKnownRequestError ||
      error instanceof Prisma.PrismaClientUnknownRequestError ||
      error instanceof Prisma.PrismaClientInitializationError)) {
      console.error("Could not confirm checkout", error);
      return { ok: false, error: "Could not confirm the sale. Check it again before starting another bill.", code: "SALE_UNCERTAIN" };
    }
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Khata payments                                                      */
/* ------------------------------------------------------------------ */

/**
 * Records a cash settlement from a customer: decrements their balance and
 * writes a PAYMENT transaction so the day report can total the cash.
 */
export async function recordPayment(input: {
  customerId: string;
  amount: number;
  note?: string | null;
  operationId?: string;
}): Promise<ActionResult<{ newBalance: number }>> {
  // Money in, written straight onto the ledger. Gated so a helper can't quietly
  // clear someone's udharo without the owner seeing it happen.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    if (input.operationId && !/^[a-f0-9]{32}$/.test(input.operationId)) throw new Error("Invalid payment reference.");
    let alreadySaved = false;
    const amount = round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment amount must be greater than zero.");
    const note = (input.note ?? "").trim() || null;
    let customerNameForPayment = "";

    const newBalance = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!customer) throw new Error("Customer not found — they may have already been removed.");
      customerNameForPayment = customer.name;
      if (input.operationId) {
        const entry = await tx.transaction.findUnique({ where: { id: input.operationId } });
        if (entry) {
          if (entry.customerId !== customer.id || entry.type !== "PAYMENT" || entry.totalAmount !== amount || entry.discountNote !== note) {
            throw new Error("This payment reference was already used. Check the payment history.");
          }
          alreadySaved = true;
          return customer.currentBalance;
        }
      }


      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: { currentBalance: { decrement: amount } },
      });

      await tx.transaction.create({
        data: {
          id: input.operationId,
          customerId: customer.id,
          type: "PAYMENT",
          totalAmount: amount,
          paidAmount: amount,
          paymentStatus: "PAID",
          discountNote: note,
        },
      });

      return updated.currentBalance;
    });

    if (!alreadySaved) await writeAudit("payment", `Received ${formatNPR(amount)} on ${customerNameForPayment}'s khata`, {
      customerId: input.customerId,
      amount,
      note,
    });
    refreshShopPaths(["/", "/khata", "/reports"]);
    return { ok: true, data: { newBalance: round2(newBalance) } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/**
 * Hands cash *back* to a customer who is sitting on an advance — they paid more
 * than they owed and left the difference with the shop.
 *
 * Capped to the advance actually held, because the shop cannot hand out money
 * it never received: refunding more than `-currentBalance` would push the
 * customer into a fresh udharo and quietly invent credit that was never given.
 * The whole thing is one transaction so the balance and its ledger row can
 * never disagree.
 */
export async function recordCustomerPayout(input: {
  customerId: string;
  amount: number;
  operationId?: string;
  note?: string | null;
}): Promise<ActionResult<{ newBalance: number }>> {
  // Money out of the drawer — the one action here that can be used to steal,
  // so it never runs on the lock's say-so alone.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    if (input.operationId && !/^[a-f0-9]{32}$/.test(input.operationId)) throw new Error("Invalid payment reference.");
    let alreadySaved = false;
    const amount = round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Refund amount must be greater than zero.");

    const note = (input.note ?? "").trim() || null;
    let customerNameForRefund = "";

    const newBalance = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!customer) throw new Error("Customer not found — they may have already been removed.");
      customerNameForRefund = customer.name;
      if (input.operationId) {
        const entry = await tx.transaction.findUnique({ where: { id: input.operationId } });
        if (entry) {
          if (entry.customerId !== customer.id || entry.type !== MONEY_OUT_TYPE || entry.totalAmount !== amount || entry.discountNote !== note) {
            throw new Error("This payment reference was already used. Check the payment history.");
          }
          alreadySaved = true;
          return customer.currentBalance;
        }
      }


      const advance = round2(-customer.currentBalance);
      if (advance <= 0.01) {
        throw new Error(
          customer.currentBalance > 0
            ? `${customer.name} owes Rs. ${formatQuantity(customer.currentBalance)}. Take a payment first — there is no advance to refund.`
            : `${customer.name}'s khata is already clear, so there is nothing to refund.`,
        );
      }
      if (amount > advance) {
        throw new Error(
          `You can only refund the Rs. ${formatQuantity(advance)} advance they are holding. Refund the rest, or record a payment instead.`,
        );
      }

      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: { currentBalance: { increment: amount } },
      });

      await tx.transaction.create({
        data: {
          id: input.operationId,
          customerId: customer.id,
          type: MONEY_OUT_TYPE,
          totalAmount: amount,
          // Not "paid" — no cash came in. Keeping this at 0 is what stops a
          // refund being summed into "total paid" on the statement.
          paidAmount: 0,
          paymentStatus: "PAID",
          discountNote: note,
        },
      });

      return updated.currentBalance;
    });

    if (!alreadySaved) await writeAudit(
      "payout",
      `Refunded ${formatNPR(amount)} of advance back to ${customerNameForRefund}${note ? ` — ${note}` : ""}`,
      { customerId: input.customerId, amount, note },
    );
    refreshShopPaths(["/", "/khata", "/reports"]);
    return { ok: true, data: { newBalance: round2(newBalance) } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/** Purchase + payment timeline for one customer's khata detail view.
 *
 *  The entry list is capped at 100 rows for display, so the lifetime totals
 *  are aggregated in the database — totalling the truncated list under-reported
 *  every active regular's history (the same trap getSupplierDetail avoids). */
export async function getCustomerHistory(customerId: string): Promise<ActionResult<CustomerHistoryData>> {
  try {
    const [transactions, salesAgg, paymentsAgg, payoutsAgg] = await Promise.all([
      prisma.transaction.findMany({
        where: { customerId },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { items: { include: { product: true } } },
      }),
      prisma.transaction.aggregate({
        where: { customerId, type: { in: [...SALE_TYPES] } },
        _sum: { totalAmount: true, paidAmount: true, advanceApplied: true },
        _count: { _all: true },
      }),
      prisma.transaction.aggregate({ where: { customerId, type: MONEY_IN_TYPE }, _sum: { totalAmount: true } }),
      prisma.transaction.aggregate({ where: { customerId, type: MONEY_OUT_TYPE }, _sum: { totalAmount: true } }),
    ]);

    const entries: HistoryEntry[] = transactions.map((t) => ({
      id: t.id,
      type: t.type,
      totalAmount: t.totalAmount,
      discountAmount: t.discountAmount,
      discountNote: t.discountNote,
      paidAmount: t.paidAmount,
      advanceApplied: t.advanceApplied,
      paymentStatus: t.paymentStatus,
      createdAt: t.createdAt.toISOString(),
      items: t.items.map((item) => ({
        productName: item.product.name,
        quantity: item.quantity,
        unitName: item.unitName,
        baseUnit: item.product.baseUnit,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
      })),
    }));

    // "Paid" is cash at the counter + khata settlements, with advance spent on
    // bills backed out — the customer handed that over earlier, and it already
    // shows as their advance, not as money handed over on the bill's day.
    // Visits counts every sale ever — the entry list is capped for display,
    // this figure is not.
    const totals = {
      billed: round2(salesAgg._sum.totalAmount ?? 0),
      paid: round2(
        (salesAgg._sum.paidAmount ?? 0) - (salesAgg._sum.advanceApplied ?? 0) + (paymentsAgg._sum.totalAmount ?? 0),
      ),
      refunded: round2(payoutsAgg._sum.totalAmount ?? 0),
      visits: salesAgg._count._all,
    };

    return { ok: true, data: { entries, totals } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Deliveries                                                          */
/* ------------------------------------------------------------------ */

const DELIVERY_STATUSES = [
  "PENDING",
  "ASSIGNED",
  "LOADED",
  "IN_TRANSIT",
  "DELIVERED",
  "SETTLED",
  "RETURNED",
  "CANCELLED",
] as const;

function validateStatus(status: string): boolean {
  return DELIVERY_STATUSES.includes(status as (typeof DELIVERY_STATUSES)[number]);
}

export async function createDeliveryLog(
  input: DeliveryInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    if (input.operationId && !/^[a-f0-9]{32}$/.test(input.operationId)) throw new Error("Invalid dispatch reference.");
    const driverName = (input.driverName ?? "").trim();
    const destinationClient = (input.destinationClient ?? "").trim();
    const itemsSummary = (input.itemsSummary ?? "").trim();
    if (!driverName) throw new Error("Driver name is required.");
    if (!destinationClient) throw new Error("Destination client / shop name is required.");
    if (!itemsSummary) throw new Error("Describe the items loaded for delivery.");

    const items = Array.isArray(input.items) ? input.items : [];

    // The dispatch form lets the driver write a plain-text summary instead of
    // picking products, so a delivery with no lines is legitimate — but it does
    // need the summary that the form would have built the summary from.
    if (items.length === 0 && !itemsSummary) {
      throw new Error("Add at least one product, or describe what was loaded.");
    }

    // Quantities and rates arrive from the browser, and this is the step that
    // draws stock down. A negative quantity would have subtracted a negative and
    // quietly put stock back on the shelf.
    //
    // Units are resolved against the product's real sell units — the server
    // never trusts the browser's idea of what a "Carton" is. Today the form
    // sends base units, so this is a no-op; the day a pack unit is sent the
    // stock draw-down and the settled bill still come out right.
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (scheduledAt && !Number.isFinite(scheduledAt.getTime())) throw new Error("Enter a valid dispatch date.");
    const driverPhone = (input.driverPhone ?? "").trim() || null;
    const vehicleNumber = (input.vehicleNumber ?? "").trim() || null;
    const customerId = input.customerId || null;
    const log = await prisma.$transaction(async (tx) => {
      const deliveryProductIds = [...new Set(items.map((item) => item.productId).filter(Boolean))];
      const deliveryProducts = await tx.product.findMany({
        where: { id: { in: deliveryProductIds } },
        include: { units: true },
      });
      const deliveryProductMap = new Map(deliveryProducts.map((p) => [p.id, p]));
      const lines = items.map((item, index) => {
        const quantity = Number(item.quantity);
        if (!Number.isFinite(quantity) || quantity <= 0) {
          throw new Error(`Line ${index + 1} needs a quantity greater than zero.`);
        }
        const unitPrice = Number(item.unitPrice);
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error(`Line ${index + 1} needs a rate of zero or more.`);
        }
        const product = deliveryProductMap.get(item.productId);
        if (!product) throw new Error(`Line ${index + 1} references a product that isn't in the catalogue.`);
        const unit = resolveUnit(product, item.unitName);
        priceLine(product, { productId: product.id, quantity, unitName: unit.unitName }, "WHOLESALE");
        return {
          productId: item.productId,
          quantity: round2(quantity * unit.factor),
          unitName: unit.unitName,
          unitPrice: round2(unitPrice),
          subtotal: round2(quantity * unitPrice),
        };
      });

      // With lines on file the lines are the truth: this is the figure that
      // becomes the bill at settlement, so deriving it here is what guarantees
      // the printed bill adds up to the goods on it. Only a text-only delivery
      // takes the shopkeeper's typed figure.
      const totalValue = lines.length
        ? round2(lines.reduce((sum, line) => sum + line.subtotal, 0))
        : round2(Number(input.totalValue));
      if (!Number.isFinite(totalValue) || totalValue < 0) throw new Error("Total value must be zero or more.");
      if (input.operationId) {
        const previous = await tx.deliveryLog.findUnique({ where: { id: input.operationId }, include: { items: true } });
        if (previous) {
          const lineKeys = (entries: typeof lines) => entries.map((line) => JSON.stringify([
            line.productId, line.quantity, line.unitName, line.unitPrice, line.subtotal,
          ])).sort().join("\n");
          if (previous.driverName !== driverName || previous.driverPhone !== driverPhone ||
              previous.vehicleNumber !== vehicleNumber || previous.destinationClient !== destinationClient ||
              previous.customerId !== customerId || previous.scheduledAt?.getTime() !== scheduledAt?.getTime() ||
              previous.itemsSummary !== itemsSummary || previous.totalValue !== totalValue ||
              lineKeys(previous.items) !== lineKeys(lines)) {
            throw new Error("This dispatch was already saved with different details. Check Deliveries before saving again.");
          }
          return previous;
        }
      }
      assertSaleMeetsCostFloor(
        lines.map((line) => ({ ...line, baseQuantity: line.quantity })),
        deliveryProductMap, totalValue, totalValue, await readPricingSettings(tx),
      );
      const delivery = await tx.deliveryLog.create({
        data: {
          id: input.operationId,
          driverName,
          driverPhone,
          vehicleNumber,
          destinationClient,
          customerId,
          scheduledAt,
          itemsSummary,
          totalValue,
          status: "PENDING",
          items: {
            create: lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
              unitName: line.unitName,
              unitPrice: line.unitPrice,
              subtotal: line.subtotal,
            })),
          },
        },
        include: { items: true },
      });

      // Decrement stock for each item (reserved for delivery)
      for (const item of lines) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) throw new Error(`Product ${item.productId} not found.`);
        if (product.stockQuantity < item.quantity) {
          throw new Error(`Not enough stock for ${product.name}. Available: ${product.stockQuantity} ${product.baseUnit}.`);
        }
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { decrement: item.quantity } },
        });
        await tx.stockMove.create({
          data: {
            productId: item.productId,
            delta: -item.quantity,
            reason: "DELIVERY",
            note: `Reserved for delivery to ${destinationClient}`,
            unitName: item.unitName,
            quantity: item.quantity,
            refType: "DELIVERY",
            refId: delivery.id,
          },
        });
      }

      return delivery;
    });

    refreshShopPaths(["/delivery", "/reports", "/inventory"]);
    return { ok: true, data: { id: log.id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function updateDeliveryStatus(id: string, status: string): Promise<ActionResult<null>> {
  try {
    if (!validateStatus(status)) throw new Error("Invalid delivery status.");
    // Only the driver-path steps go through here, one at a time. SETTLED is
    // deliberately unreachable — only settleDelivery may set it, because
    // settlement is what creates the numbered bill; RETURNED and CANCELLED
    // restock the shelf through their own actions.
    const FORWARD_STEPS: Record<string, string> = {
      PENDING: "ASSIGNED",
      ASSIGNED: "LOADED",
      LOADED: "IN_TRANSIT",
      IN_TRANSIT: "DELIVERED",
    };
    const existing = await prisma.deliveryLog.findUnique({ where: { id }, select: { status: true } });
    if (!existing) throw new Error("Delivery not found.");
    if (FORWARD_STEPS[existing.status] !== status) {
      throw new Error(`A ${existing.status.toLowerCase()} delivery can't move straight to ${status.toLowerCase()}.`);
    }
    const updateData: { status: string; startedAt?: Date; deliveredAt?: Date } = { status };
    if (status === "IN_TRANSIT") updateData.startedAt = new Date();
    if (status === "DELIVERED") updateData.deliveredAt = new Date();
    const updated = await prisma.deliveryLog.updateMany({
      where: { id, status: existing.status },
      data: updateData,
    });
    if (!updated.count) throw new Error("This delivery changed. Refresh and try again.");
    refreshShopPaths(["/delivery", "/reports"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function setDeliveryProof(id: string, proof: string, notes?: string): Promise<ActionResult<null>> {
  try {
    // Claim the DELIVERED flip the same way settle does: a proof dialog left
    // open across a settle (or a stale tab) must not flip a SETTLED order back
    // to DELIVERED — that re-armed settlement and billed the delivery twice.
    const claimed = await prisma.deliveryLog.updateMany({
      where: { id, status: "IN_TRANSIT" },
      data: {
        proofOfDelivery: proof,
        deliveryNotes: notes ? (notes.trim() || null) : undefined,
        status: "DELIVERED",
        deliveredAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      throw new Error("Only an in-transit order can be marked delivered with proof.");
    }
    refreshShopPaths(["/delivery", "/reports"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function settleDelivery(
  id: string,
  settlementNotes: string,
  paymentType: "CASH" | "KHATA" | "ONLINE",
  textOnlyCost?: number,
): Promise<ActionResult<null>> {
  try {
    const log = await prisma.deliveryLog.findUnique({
      where: { id },
      include: { customer: true, items: true },
    });
    if (!log) throw new Error("Delivery not found.");
    if (log.status !== "DELIVERED") throw new Error("Only delivered orders can be settled.");
    if (paymentType !== "CASH" && paymentType !== "KHATA" && paymentType !== "ONLINE") {
      throw new Error("Settlement must be cash, khata or online.");
    }
    if (paymentType === "KHATA" && !log.customerId) {
      throw new Error("Link this delivery to a customer first — there's no khata to add it to.");
    }

    const declaredCost = log.items.length === 0 ? Number(textOnlyCost) : null;
    if (declaredCost !== null) {
      const guard = await assertBooksUnlocked();
      if (!guard.ok) return guard;
      if (!Number.isFinite(declaredCost) || declaredCost <= 0) {
        throw new Error("Enter the total stock cost before settling a text-only delivery.");
      }
    }

    await prisma.$transaction(async (tx) => {
      const notes = `Settled via ${paymentType}. ${settlementNotes?.trim() || ""}`.trim();
      // Claim the SETTLED flip inside the transaction: two double-clicked
      // settles (or two devices) both pass the pre-check above, but only one
      // can win this update — the loser aborts before it can bill twice.
      const claimed = await tx.deliveryLog.updateMany({
        where: { id, status: "DELIVERED" },
        data: { status: "SETTLED", settlementNotes: notes },
      });
      if (claimed.count === 0) throw new Error("Only delivered orders can be settled.");

      // Settling a delivery is the moment the goods actually become a sale, so
      // it gets a real numbered bill carrying the delivered lines. Without the
      // lines the bill landed in Reports as revenue with no cost of goods, which
      // quietly overstated profit; without a number the customer had nothing to
      // quote. Stock is NOT touched here — it was already drawn down when the
      // order was reserved in createDeliveryLog, and the DELIVERY stock move
      // there is the ledger entry for it.
      const onCredit = paymentType === "KHATA" && Boolean(log.customerId);
      const creditFor = onCredit ? log.customerId : null;

      // A khata delivery settles from any advance the customer is already
      // holding, exactly as a counter sale does — otherwise a customer with
      // Rs. 500 in advance takes a Rs. 800 delivery on credit, ends up owing
      // Rs. 800, and still has the Rs. 500 advance stranded on their khata.
      let advanceApplied = 0;
      if (creditFor) {
        const existing = await tx.customer.findUnique({
          where: { id: creditFor },
          select: { currentBalance: true },
        });
        const advance = round2(Math.max(-(existing?.currentBalance ?? 0), 0));
        advanceApplied = round2(Math.min(advance, log.totalValue));
      }
      const dueForBill = onCredit ? round2(log.totalValue - advanceApplied) : 0;

      // Stamp the delivery's goods with their cost at settlement, same as a
      // counter sale, so this bill's profit is fixed no matter what the shelf
      // costs later.
      const saleProducts = await tx.product.findMany({
        where: { id: { in: log.items.map((item) => item.productId) } },
        select: { id: true, name: true, costPrice: true },
      });
      const productMap = new Map(saleProducts.map((p) => [p.id, p]));
      const pricingSettings = await readPricingSettings(tx);
      if (declaredCost === null) {
        assertSaleMeetsCostFloor(
          log.items.map((item) => ({ ...item, baseQuantity: item.quantity })),
          productMap, log.totalValue, log.totalValue, pricingSettings,
        );
      } else {
        assertSaleMeetsCostFloor(
          [{ productId: id, baseQuantity: 1, subtotal: log.totalValue }],
          new Map([[id, { name: "this delivery", costPrice: declaredCost }]]),
          log.totalValue, log.totalValue, pricingSettings,
        );
      }

      const bill = await tx.transaction.create({
        data: {
          customerId: log.customerId ?? undefined,
          type: "WHOLESALE",
          totalAmount: log.totalValue,
          unitemizedCost: declaredCost,
          paidAmount: onCredit ? advanceApplied : log.totalValue,
          advanceApplied,
          paymentStatus: onCredit
            ? dueForBill > 0
              ? advanceApplied > 0
                ? "PARTIAL"
                : "UDHARO"
              : "PAID"
            : "PAID",
          billNumber: await nextSalesBillNo(tx),
          payments: {
            create: onCredit
              ? (dueForBill > 0 ? [{ method: "UDHARO", amount: dueForBill }] : [])
              : [{ method: paymentType === "ONLINE" ? "BANK" : "CASH", amount: log.totalValue }],
          },
          items: {
            create: log.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitName: item.unitName,
              unitPrice: item.subtotal / item.quantity,
              subtotal: item.subtotal,
              costAtSale: productMap.get(item.productId)?.costPrice ?? null,
            })),
          },
        },
      });

      await writeAuditTx(tx, "pricing_sale", `Pricing for delivery bill #${bill.billNumber}`, {
        transactionId: bill.id, customerId: bill.customerId, deliveryId: id, completed: true, declaredCost,
        paymentMethods: [{ method: paymentType, amount: log.totalValue }],
        discountAmount: 0, grossTotal: log.totalValue, totalAmount: log.totalValue,
        lines: log.items.map((item) => ({
          productId: item.productId, quantity: item.quantity, soldUnit: item.unitName,
          costPrice: productMap.get(item.productId)?.costPrice ?? null,
          quote: null, choice: "manual", finalUnitPrice: item.subtotal / item.quantity,
        })),
      });

      // Only the credit case moves the khata. Cash/online was paid on the
      // doorstep against this very bill, so the balance was never raised and
      // must not be lowered — doing so used to hand out phantom advance credit.
      // Spending an advance moves the balance toward zero by what was used, so
      // net new credit is the shortfall only.
      if (creditFor && (advanceApplied > 0 || dueForBill > 0)) {
        await tx.customer.update({
          where: { id: creditFor },
          data: { currentBalance: { increment: round2(advanceApplied + dueForBill) } },
        });
      }
    });

    refreshShopPaths(["/delivery", "/reports", "/khata"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function returnDelivery(id: string, notes: string): Promise<ActionResult<null>> {
  try {
    const log = await prisma.deliveryLog.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!log) throw new Error("Delivery not found.");
    if (log.status === "RETURNED" || log.status === "CANCELLED") throw new Error("Already returned or cancelled.");
    // Settling raised a numbered sale bill and put the goods on a khata. Putting
    // the stock back here would undo neither, leaving the shop counting revenue
    // and an outstanding debt for goods the customer handed back. Voiding the
    // bill from Reports reverses stock and the balance together.
    if (log.status === "SETTLED") {
      throw new Error(
        "This order is already settled, so returning it would leave the sale and the khata out of step. Void the bill from Reports instead — that puts the stock back and reverses the balance together.",
      );
    }

    await prisma.$transaction(async (tx) => {
      // Claim the RETURNED flip inside the transaction before touching stock:
      // two devices returning at once both pass the pre-check above, but only
      // one can win this update — the loser aborts before it can restock twice.
      const claimed = await tx.deliveryLog.updateMany({
        where: { id, status: { notIn: ["RETURNED", "CANCELLED", "SETTLED"] } },
        data: { status: "RETURNED" },
      });
      if (claimed.count === 0) throw new Error("Already returned or cancelled.");

      // Return stock
      for (const item of log.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { increment: item.quantity } },
        });
        await tx.stockMove.create({
          data: {
            productId: item.productId,
            delta: item.quantity,
            reason: "RETURN",
            note: `Returned from delivery to ${log.destinationClient}: ${notes}`,
            unitName: item.unitName,
            quantity: item.quantity,
            refType: "DELIVERY",
            refId: log.id,
          },
        });
      }
      await tx.deliveryLog.update({
        where: { id },
        data: { deliveryNotes: notes },
      });
    });

    refreshShopPaths(["/delivery", "/reports", "/inventory"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function cancelDelivery(id: string): Promise<ActionResult<null>> {
  try {
    const log = await prisma.deliveryLog.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!log) throw new Error("Delivery not found.");
    // Only an order still holding its reserved stock can cancel: DELIVERED's
    // goods are with the customer, SETTLED's are a numbered sale, and
    // RETURNED/CANCELLED already restocked — cancelling again would return the
    // stock a second time and inflate the shelf with phantom quantity.
    if (!["PENDING", "ASSIGNED", "LOADED", "IN_TRANSIT"].includes(log.status)) {
      throw new Error("Only an order that hasn't been delivered, returned or settled can be cancelled.");
    }

    await prisma.$transaction(async (tx) => {
      // Claim the CANCELLED flip inside the transaction before touching stock —
      // same double-restock race as returnDelivery.
      const claimed = await tx.deliveryLog.updateMany({
        where: { id, status: { in: ["PENDING", "ASSIGNED", "LOADED", "IN_TRANSIT"] } },
        data: { status: "CANCELLED" },
      });
      if (claimed.count === 0) {
        throw new Error("Only an order that hasn't been delivered, returned or settled can be cancelled.");
      }

      // Return stock
      for (const item of log.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { increment: item.quantity } },
        });
        await tx.stockMove.create({
          data: {
            productId: item.productId,
            delta: item.quantity,
            reason: "RETURN",
            note: `Cancelled delivery to ${log.destinationClient}`,
            unitName: item.unitName,
            quantity: item.quantity,
            refType: "DELIVERY",
            refId: log.id,
          },
        });
      }
    });

    refreshShopPaths(["/delivery", "/reports", "/inventory"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function deleteDeliveryLog(id: string): Promise<ActionResult<null>> {
  try {
    const log = await prisma.deliveryLog.findUnique({ where: { id }, include: { items: true } });
    if (!log) throw new Error("Delivery not found.");
    // A settled order is the paperwork for a real sale: the bill is numbered and
    // the khata carries the debt. Dropping the log would leave that bill with no
    // trace of the delivery behind it, and — since settled orders skip the stock
    // return below — the goods stay written off for good.
    if (log.status === "SETTLED") {
      throw new Error(
        "This order is settled, so its record has to stay. If the sale itself was wrong, void the bill from Reports — that reverses the stock and the balance together.",
      );
    }

    await prisma.$transaction(async (tx) => {
      const deleted = await tx.deliveryLog.deleteMany({ where: { id, status: log.status } });
      if (!deleted.count) throw new Error("This delivery changed. Refresh and try again.");

      // Return stock if not already settled/returned
      if (!["SETTLED", "RETURNED", "CANCELLED"].includes(log.status)) {
        for (const item of log.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          });
          await tx.stockMove.create({
            data: {
              productId: item.productId,
              delta: item.quantity,
              reason: "RETURN",
              note: `Deleted delivery to ${log.destinationClient} - stock returned`,
              unitName: item.unitName,
              quantity: item.quantity,
              refType: "DELIVERY",
              refId: log.id,
            },
          });
        }
      }
    });

    refreshShopPaths(["/delivery", "/reports", "/inventory"]);
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function getDeliveries(): Promise<ActionResult<import("@/lib/types").DeliveryLogData[]>> {
  try {
    const logs = await prisma.deliveryLog.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { name: true, phone: true, address: true, currentBalance: true } },
        items: { include: { product: { select: { name: true, baseUnit: true } } } },
      },
    });

    const data: import("@/lib/types").DeliveryLogData[] = logs.map((log) => ({
      id: log.id,
      driverName: log.driverName,
      driverPhone: log.driverPhone,
      vehicleNumber: log.vehicleNumber,
      destinationClient: log.destinationClient,
      customerId: log.customerId,
      customerName: log.customer?.name ?? null,
      customerPhone: log.customer?.phone ?? null,
      customerAddress: log.customer?.address ?? null,
      customerBalance: log.customer?.currentBalance ?? 0,
      scheduledAt: log.scheduledAt?.toISOString() ?? null,
      startedAt: log.startedAt?.toISOString() ?? null,
      deliveredAt: log.deliveredAt?.toISOString() ?? null,
      itemsSummary: log.itemsSummary,
      totalValue: log.totalValue,
      status: log.status,
      proofOfDelivery: log.proofOfDelivery,
      deliveryNotes: log.deliveryNotes,
      settlementNotes: log.settlementNotes,
      createdAt: log.createdAt.toISOString(),
      updatedAt: log.updatedAt.toISOString(),
      items: log.items.map((item) => ({
        id: item.id,
        deliveryLogId: item.deliveryLogId,
        productId: item.productId,
        productName: item.product.name,
        productBaseUnit: item.product.baseUnit,
        quantity: item.quantity,
        unitName: item.unitName,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
      })),
    }));

    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Backups                                                             */
/* ------------------------------------------------------------------ */

export async function saveBackup(): Promise<ActionResult<{ filename: string; sizeBytes: number }>> {
  try {
    const backup = await createBackupFile();
    refreshShopPaths(["/reports"]);
    return { ok: true, data: { filename: backup.filename, sizeBytes: backup.sizeBytes } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Quick Returns & Exchanges (Counter)                                */
/* ------------------------------------------------------------------ */

function saleSearch(query: string): Prisma.TransactionWhereInput {
  const q = query.trim().slice(0, 120);
  const term = q.replace(/^#\s*/, "");
  if (q.startsWith("#") && term) {
    return {
      type: { in: [...SALE_TYPES] },
      OR: [{ billNumber: term }, ...(term.length === 8 ? [{ billNumber: null, id: { endsWith: term } }] : [])],
    };
  }
  const amount = term.replace(/^(?:rs\.?|रु\.?)\s*/i, "").replace(/,/g, "");
  const matches: Prisma.TransactionWhereInput[] = [
    { id: term },
    { billNumber: { contains: term } },
    { customer: { name: { contains: q } } },
    { customer: { phone: { contains: q } } },
    { items: { some: { product: { name: { contains: q } } } } },
  ];
  if (/^\d+(?:\.\d{1,2})?$/.test(amount) && Number.isFinite(Number(amount))) {
    matches.push({ totalAmount: Number(amount) });
  }
  return { type: { in: [...SALE_TYPES] }, ...(term ? { OR: matches } : {}) };
}

export async function searchReturnableBills(query: string): Promise<
  ActionResult<
    {
      id: string;
      billNumber: string | null;
      createdAt: string;
      customerName: string | null;
      customerId: string | null;
      totalAmount: number;
      paymentStatus: string;
      items: {
        id: string;
        productId: string;
        productName: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
        unitName: string;
        returnUnitName: string;
        returnUnitFactor: number;
      }[];
    }[]
  >
> {
  try {
    const txns = await prisma.transaction.findMany({
      where: saleSearch(query),
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        customer: { select: { id: true, name: true } },
        returns: { select: { items: { select: { productId: true, quantity: true } } } },
        items: {
          include: {
            product: { select: { name: true, baseUnit: true, retailPrice: true, wholesalePrice: true, units: true } },
          },
        },
      },
    });

    const data = txns.map((bill) => {
      const sold = new Map<string, { id: string; productId: string; productName: string; quantity: number; subtotal: number; unitName: string; returnUnitName: string; returnUnitFactor: number }>();
      for (const item of bill.items) {
        const unit = sellingUnits(item.product)[0];
        const line = sold.get(item.productId);
        if (line) {
          line.quantity += item.quantity;
          line.subtotal += item.subtotal;
        } else {
          sold.set(item.productId, {
            id: item.id,
            productId: item.productId,
            productName: item.product.name,
            quantity: item.quantity,
            subtotal: item.subtotal,
            unitName: item.product.baseUnit,
            returnUnitName: unit?.name ?? item.product.baseUnit,
            returnUnitFactor: unit?.factor ?? 1,
          });
        }
      }
      const returned = new Map<string, number>();
      for (const record of bill.returns) {
        for (const item of record.items) {
          returned.set(item.productId, (returned.get(item.productId) ?? 0) + item.quantity);
        }
      }
      const gross = bill.totalAmount + bill.discountAmount;
      const ratio = gross > 0 ? bill.totalAmount / gross : 0;
      return {
        id: bill.id,
        billNumber: bill.billNumber,
        createdAt: bill.createdAt.toISOString(),
        customerName: bill.customer?.name ?? null,
        customerId: bill.customerId,
        totalAmount: bill.totalAmount,
        paymentStatus: bill.paymentStatus,
        items: [...sold.values()].map((line) => ({
          ...line,
          quantity: Math.max(0, round2(line.quantity - (returned.get(line.productId) ?? 0))),
          unitPrice: line.quantity > 0 ? (line.subtotal * ratio) / line.quantity : 0,
        })).filter((line) => line.quantity > 0),
      };
    });

    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** Loads recent sales bills with line items and payments for fast counter recall and 1-click reprinting. */
export async function getRecentSalesBills(limit = 15, query = ""): Promise<ActionResult<ReceiptData[]>> {
  try {
    const txns = await prisma.transaction.findMany({
      where: saleSearch(query),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: Number.isSafeInteger(limit) ? Math.max(1, Math.min(limit, 50)) : 15,
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        items: {
          include: {
            product: { select: { name: true, baseUnit: true } },
          },
        },
        payments: true,
      },
    });

    const data: ReceiptData[] = txns.map((t) => ({
      id: t.id,
      billNumber: t.billNumber,
      isPanBill: t.isPanBill,
      taxableAmount: t.taxableAmount,
      vatAmount: t.vatAmount,
      operatorName: t.operatorName,
      createdAt: t.createdAt.toISOString(),
      type: t.type,
      totalAmount: t.totalAmount,
      discountAmount: t.discountAmount ?? 0,
      discountNote: t.discountNote,
      paidAmount: t.paidAmount,
      advanceApplied: t.advanceApplied ?? 0,
      paymentStatus: t.paymentStatus,
      customerLabel: t.customer?.name ?? null,
      items: t.items.map((i) => ({
        name: i.product?.name ?? "Item",
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        subtotal: i.subtotal,
        unitName: i.unitName ?? i.product?.baseUnit ?? "pcs",
        baseUnit: i.product?.baseUnit ?? "pcs",
      })),
      payments: t.payments.map((p) => ({
        // The column is plain text; the receipt type is the narrow union.
        method: p.method as SplitPaymentMethod,
        amount: p.amount,
      })),
    }));

    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function processReturn(
  input: ProcessReturnInput
): Promise<ActionResult<{ returnRecordId: string; totalRefund: number }>> {
  try {
    // A refund puts stock back and can move khata money, and the amounts are
    // supplied by the caller — the same shape of write as voidTransaction,
    // which is gated. Without this the action was an open door on the shop LAN.
    const guard = await assertBooksUnlocked();
    if (!guard.ok) return guard;

    const items = Array.isArray(input.items) ? input.items : [];
    if (items.length === 0) throw new Error("Select at least one item to return.");

    if (!["CASH", "KHATA", "FONEPAY", "ESEWA", "KHALTI", "CARD", "BANK"].includes(input.refundMethod)) {
      throw new Error("Choose a refund method.");
    }
    if (input.refundMethod === "KHATA" && !input.customerId) throw new Error("Choose a customer for a khata refund.");

    const quantities = new Map<string, number>();
    let totalRefund = 0;
    for (const item of items) {
      if (!Number.isFinite(item.quantity) || round2(item.quantity) <= 0) throw new Error("Return quantities must be greater than zero.");
      if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) throw new Error("Enter a valid refund rate.");
      quantities.set(item.productId, round2((quantities.get(item.productId) ?? 0) + item.quantity));
      totalRefund += round2(item.quantity * item.unitPrice);
    }
    totalRefund = round2(totalRefund);

    const record = await prisma.$transaction(async (tx) => {
      // Validate original bill and return quantities if returning against a specific transaction
      if (input.transactionId) {
        const origTx = await tx.transaction.findUnique({
          where: { id: input.transactionId },
          include: {
            items: true,
            returns: { include: { items: true } },
          },
        });
        if (!origTx) {
          throw new Error("This bill was not found or was already voided — returns cannot be accepted.");
        }

        if (input.customerId && input.customerId !== origTx.customerId) throw new Error("Choose the customer on the original bill.");
        for (const [productId, quantity] of quantities) {
          const sold = origTx.items.filter((item) => item.productId === productId)
            .reduce((total, item) => total + item.quantity, 0);
          const returned = origTx.returns.flatMap((record) => record.items)
            .filter((item) => item.productId === productId)
            .reduce((total, item) => total + item.quantity, 0);
          if (round2(returned + quantity) > round2(sold)) {
            throw new Error(`Cannot return more than purchased. Sold: ${sold}, already returned: ${returned}, requested: ${quantity}.`);
          }
        }
        const refunded = origTx.returns.reduce((total, record) => total + record.totalRefund, 0);
        if (round2(refunded + totalRefund) > round2(origTx.totalAmount)) {
          throw new Error("The total refund cannot exceed the amount on the original bill.");
        }
      }

      // 1. Create ReturnRecord
      const ret = await tx.returnRecord.create({
        data: {
          transactionId: input.transactionId ?? null,
          customerId: input.customerId ?? null,
          totalRefund,
          refundMethod: input.refundMethod,
          reason: input.reason?.trim() || null,
          items: {
            create: items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              subtotal: round2(i.quantity * i.unitPrice),
              restock: i.restock !== false,
            })),
          },
        },
      });

      // 2. Restock items into inventory if enabled
      for (const item of items) {
        if (item.restock !== false) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          });

          await tx.stockMove.create({
            data: {
              productId: item.productId,
              delta: item.quantity,
              reason: "RETURN",
              note: input.reason?.trim() ? `Return: ${input.reason.trim()}` : "Counter return",
              refType: "RETURN",
              refId: ret.id,
            },
          });
        }
      }

      // 3. If refund is Khata credit, decrement customer balance
      if (input.refundMethod === "KHATA" && input.customerId) {
        await tx.customer.update({
          where: { id: input.customerId },
          data: { currentBalance: { decrement: totalRefund } },
        });
      }

      // 4. Audit Log
      await writeAuditTx(tx, "return", `Return: Rs. ${totalRefund} (${input.refundMethod})`, {
        returnRecordId: ret.id,
        transactionId: input.transactionId ?? null,
        itemsCount: items.length,
        totalRefund,
        refundMethod: input.refundMethod,
        reason: input.reason,
      });

      return ret;
    });

    refreshShopPaths(["/", "/khata", "/inventory", "/reports"]);
    return { ok: true, data: { returnRecordId: record.id, totalRefund } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

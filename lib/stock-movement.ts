import type { Prisma } from "@prisma/client";
import { postStockDelta } from "@/lib/stock-balance";
import { createHash } from "node:crypto";
import { round2 } from "@/lib/format";
import { requiresWholeQuantity } from "@/lib/selling-units";

export class StockMovementValidationError extends Error {}

export type StockMovementKind = "STOCK_IN" | "STOCK_OUT" | "DAMAGE" | "EXPIRED";
export type StockMovementInput = {
  operationId: string;
  kind: StockMovementKind;
  note: string;
  lines: { productId: string; unitName: string; quantity: number; factor: number }[];
};

/** Physical-only movements: deliberately no invoices, cash, or supplier balances. */
export async function postStockMovement(tx: Prisma.TransactionClient, input: StockMovementInput) {
  if (!/^[a-f0-9]{32}$/.test(input.operationId)) throw new StockMovementValidationError("Invalid movement reference.");
  if (!["STOCK_IN", "STOCK_OUT", "DAMAGE", "EXPIRED"].includes(input.kind)) throw new StockMovementValidationError("Invalid movement type.");
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 50) throw new StockMovementValidationError("Enter 1–50 stock lines.");
  const note = input.note.trim();
  if (note.length > 500 || (input.kind !== "STOCK_IN" && !note)) throw new StockMovementValidationError("Enter a reason (up to 500 characters).");
  const fingerprint = createHash("sha256").update(JSON.stringify([input.kind, note, input.lines])).digest("hex");
  const existing = await tx.stockMove.findUnique({ where: { id: input.operationId } });
  if (existing) {
    if (existing.refType !== "PHYSICAL_MOVEMENT" || existing.refId !== fingerprint) throw new StockMovementValidationError("This reference belongs to another movement.");
    return { lines: input.lines.length, duplicate: true };
  }
  const incoming = input.kind === "STOCK_IN";
  const products = await tx.product.findMany({ where: { archivedAt: null, id: { in: input.lines.map(line => line.productId) } }, include: { units: true } });
  const byId = new Map(products.map(product => [product.id, product]));
  for (const [index, line] of input.lines.entries()) {
    const product = byId.get(line.productId);
    if (!product) throw new StockMovementValidationError("A product no longer exists. Refresh the list.");
    const unit = line.unitName === product.baseUnit ? { name: product.baseUnit, factor: 1 } : product.units.find(u => u.name === line.unitName);
    if (!unit || unit.factor !== line.factor || !Number.isFinite(unit.factor) || unit.factor <= 0) throw new StockMovementValidationError(`The unit for ${product.name} changed. Refresh the list.`);
    if (!Number.isFinite(line.quantity) || line.quantity <= 0 || (requiresWholeQuantity(unit.name) && !Number.isSafeInteger(line.quantity))) throw new StockMovementValidationError(`Enter a valid quantity for ${product.name}.`);
    const base = line.quantity * unit.factor;
    // The legacy ledger supports two decimal places. Reject rather than round
    // silently until every existing stock and billing path supports finer units.
    if (!Number.isFinite(base) || !Number.isSafeInteger(Math.round(base * 100)) || round2(base) <= 0 || Math.abs(base - round2(base)) > 1e-8 || (requiresWholeQuantity(product.baseUnit) && !Number.isSafeInteger(round2(base)))) throw new StockMovementValidationError(`${product.name}: quantity cannot be represented in ${product.baseUnit}.`);
    const delta = round2(base) * (incoming ? 1 : -1);
    const current = product.stockQuantity;
    const next = round2(current + delta);
    if (!Number.isFinite(next) || next < 0 || Math.abs(current - round2(current)) > 1e-8 || !Number.isSafeInteger(Math.round(next * 100))) throw new StockMovementValidationError(`${product.name}: insufficient stock or invalid existing quantity.`);
    await postStockDelta(tx, {
      ...(index === 0 ? { id: input.operationId } : {}),
      productId: product.id, delta, reason: input.kind, note: incoming ? [note, product.costPrice > 0 ? "New receipt cost not recorded; existing catalog cost retained as an estimate." : "New receipt cost not recorded."].filter(Boolean).join(" · ") : note,
      unitName: unit.name, quantity: line.quantity, refType: "PHYSICAL_MOVEMENT", refId: fingerprint,
    }, { expected: current });
    product.stockQuantity = next;
  }
  await tx.auditLog.create({ data: { action: "physical_stock_movement", summary: `${input.kind}: ${input.lines.length} line(s)`, detail: JSON.stringify({ operationId: input.operationId, kind: input.kind, note }) } });
  return { lines: input.lines.length, duplicate: false };
}

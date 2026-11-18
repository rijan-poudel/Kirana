import { round2 } from "@/lib/format";
import type { PriceMode } from "@/lib/types";

export const PACK_USES = ["PURCHASE", "RETAIL", "WHOLESALE", "BOTH"] as const;
export type PackUse = (typeof PACK_USES)[number];

type Unit = {
  name: string;
  factor: number;
  wholesaleOnly?: boolean;
  wholesalePrice?: number | null;
  retailPrice?: number | null;
  usage?: string | null;
};
type Product = { baseUnit: string; retailPrice: number; wholesalePrice: number; units: readonly Unit[] };

export function packUse(unit: Unit): PackUse | null {
  return PACK_USES.find((usage) => usage === unit.usage) ?? (unit.wholesaleOnly ? "WHOLESALE" : null);
}

/** Piece stock from older books stays intact, but is billed only as complete packs. */
export function isPieceUnit(name: string): boolean {
  return ["pcs", "pc", "piece", "pieces", "each"].includes(name.trim().toLowerCase());
}

export function requiresWholeQuantity(unit: string): boolean {
  return !["kg", "liter"].includes(unit.trim().toLowerCase());
}

type PurchasingProduct = { baseUnit: string; units: readonly Unit[] };

export function purchasingUnits(product: PurchasingProduct): Unit[] {
  const packs = product.units.filter((unit) => unit.factor >= 1 || (unit.factor > 0 && packUse(unit) === "PURCHASE"))
    .sort((a, b) => Number(packUse(b) === "PURCHASE") - Number(packUse(a) === "PURCHASE") || b.factor - a.factor || a.name.localeCompare(b.name));
  return isPieceUnit(product.baseUnit) ? packs : [...packs, { name: product.baseUnit, factor: 1 }];
}

export function preferredPurchasingUnit(product: PurchasingProduct): Unit {
  return purchasingUnits(product)[0] ?? { name: product.baseUnit, factor: 1 };
}

export function sellingUnits(product: Product, _mode: PriceMode = "wholesale"): Unit[] {
  const units = product.units.filter((unit) => packUse(unit) !== "PURCHASE" && unit.factor >= 1)
    .sort((a, b) => a.factor - b.factor || a.name.localeCompare(b.name));
  if (isPieceUnit(product.baseUnit)) return units.filter((unit) => unit.factor > 1);
  if ((product.wholesalePrice || product.retailPrice) <= 0 && units.length > 0) return units;
  return [{ name: product.baseUnit, factor: 1 }, ...units];
}

export function preferredSellingUnit(product: Product, mode: PriceMode = "wholesale"): string {
  return sellingUnits(product, mode)[0]?.name ?? "";
}

export function catalogSellingRate(product: Product, unitName: string, _mode: PriceMode = "wholesale"): number {
  const unit = product.units.find((entry) => entry.name.toLowerCase() === unitName.toLowerCase());
  const packPrice = unit?.wholesalePrice ?? unit?.retailPrice;
  return packPrice ?? round2((product.wholesalePrice || product.retailPrice) * (unit?.factor ?? 1));
}

/** One price/unit pair for shelf cards, stock lists and printed pack labels. */
export function sellingPrice(product: Product): { unit: string; price: number; factor: number } | null {
  const unit = sellingUnits(product)[0];
  if (!unit) return null;
  const price = catalogSellingRate(product, unit.name);
  return Number.isFinite(price) && price > 0 ? { unit: unit.name, price, factor: unit.factor } : null;
}

/** Value stock in its stored denomination, including products priced only by a larger pack. */
export function sellingPricePerStockUnit(product: Product): number {
  const basePrice = product.wholesalePrice || product.retailPrice;
  if (basePrice > 0) return basePrice;
  const price = sellingPrice(product);
  return price ? price.price / price.factor : 0;
}

export function canAddSellingUnit(available: number, unit: { factor: number }): boolean {
  return available >= unit.factor;
}

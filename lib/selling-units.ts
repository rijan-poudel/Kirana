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

export function sellingUnits(product: Product, mode: PriceMode): Unit[] {
  const units = product.units.filter((unit) => {
    const use = packUse(unit);
    return use === null || use === "BOTH" || use === (mode === "wholesale" ? "WHOLESALE" : "RETAIL");
  });
  const basePrice = mode === "wholesale" ? product.wholesalePrice : product.retailPrice;
  const packOnly = basePrice <= 0 && units.some((unit) => packUse(unit) !== null);
  return packOnly ? units : [{ name: product.baseUnit, factor: 1 }, ...units];
}

export function preferredSellingUnit(product: Product, mode: PriceMode): string {
  const options = sellingUnits(product, mode);
  const packs = options.filter((unit) => packUse(unit) !== null);
  if (mode === "wholesale" || !options.some((unit) => unit.name === product.baseUnit)) {
    const preferred = packs.sort((a, b) =>
      (mode === "wholesale" ? Number(packUse(b) === "WHOLESALE") - Number(packUse(a) === "WHOLESALE") : 0) ||
      a.factor - b.factor || a.name.localeCompare(b.name)
    )[0];
    if (preferred) return preferred.name;
  }
  return product.baseUnit;
}

export function catalogSellingRate(product: Product, unitName: string, mode: PriceMode): number {
  const unit = product.units.find((entry) => entry.name.toLowerCase() === unitName.toLowerCase());
  const packPrice = mode === "wholesale" ? unit?.wholesalePrice : unit?.retailPrice;
  if (packPrice != null) return packPrice;
  const price = mode === "wholesale" ? product.wholesalePrice : product.retailPrice;
  return round2(price * (unit?.factor ?? 1));
}


export function canAddSellingUnit(available: number, unit: { factor: number }): boolean {
  return available > 0 && (unit.factor <= 1 || available >= unit.factor);
}

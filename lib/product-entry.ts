/** Plain-language entry helpers. Stored stock and costs always use one stock unit. */
export type EntryUnit = { name: string; factor: string };
export type StockEntry = { unit: string; quantity: string; loose: string };
export type PurchaseCostEntry = { unit: string; amount: string };

export function entryUnit(baseUnit: string, units: readonly EntryUnit[], name: string) {
  const pack = units.find((unit) => unit.name.trim() === name && Number(unit.factor) > 0 && Number.isFinite(Number(unit.factor)));
  return name !== baseUnit && pack ? { name, factor: Number(pack.factor) } : { name: baseUnit, factor: 1 };
}

export function openingQuantity(entry: StockEntry | undefined, fallback: string, baseUnit: string, units: readonly EntryUnit[]) {
  if (!entry) return Number(fallback);
  const unit = entryUnit(baseUnit, units, entry.unit);
  return Number((Number(entry.quantity) * unit.factor + (unit.name === baseUnit ? 0 : Number(entry.loose))).toFixed(6));
}

export function stockEntryInUnit(stock: number, unit: { name: string; factor: number }, baseUnit: string): StockEntry {
  if (unit.name === baseUnit) return { unit: baseUnit, quantity: String(stock), loose: "0" };
  const ratio = stock / unit.factor;
  const nearest = Math.round(ratio);
  const count = Math.abs(ratio - nearest) <= Number.EPSILON * Math.max(1, Math.abs(ratio)) * 8 ? nearest : Math.floor(ratio);
  return { unit: unit.name, quantity: String(count), loose: String(Number((stock - count * unit.factor).toFixed(6))) };
}

export function purchaseUnitCost(entry: PurchaseCostEntry | undefined, fallback: string, baseUnit: string, units: readonly EntryUnit[]) {
  if (!entry) return Number(fallback);
  return Number(entry.amount) / entryUnit(baseUnit, units, entry.unit).factor;
}

export function entryNumber(value: number) {
  return Number.isFinite(value) ? String(Number(value.toFixed(6))) : "";
}

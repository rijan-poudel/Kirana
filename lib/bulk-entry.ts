import { PACK_USES, requiresWholeQuantity } from "@/lib/selling-units";
import { round2 } from "@/lib/format";
import type { CustomerInput, ProductInput } from "@/lib/types";

export type BulkEntryKind = "customers" | "products";
export const BULK_ENTRY_LIMIT = 100;
export const bulkColumns = {
  customers: ["Name", "Phone", "Address"],
  products: ["Product", "Category", "Barcode", "Base unit", "Cost / unit", "Selling / unit", "Opening units", "Pack name", "Units / pack", "Selling / larger pack", "Price override / unit", "Extra packs", "Stock counted in"],
} as const;

export function parseBulkRows(kind: BulkEntryKind, input: string) {
  if (input.length > 100_000) throw new Error("Paste a smaller batch.");
  const columns = bulkColumns[kind];
  const rows = input.split(/\r?\n/).flatMap((line, index) => {
    if (!line.trim()) return [];
    const cells = line.split("\t").map((cell) => cell.trim());
    return [{ number: index + 1, cells }];
  });
  const heading = rows[0]?.cells;
  if (heading && heading.length >= 2 && heading.every(
    (cell, index) => cell.toLowerCase() === columns[index]?.toLowerCase() ||
      (kind === "products" && ({ 5: "retail / unit", 9: "wholesale / pack", 10: "wholesale / unit" } as Record<number, string>)[index] === cell.toLowerCase()),
  )) rows.shift();
  if (!rows.length) throw new Error("Paste at least one row.");
  if (rows.length > BULK_ENTRY_LIMIT) throw new Error(`Paste up to ${BULK_ENTRY_LIMIT} rows at a time.`);
  for (const row of rows) {
    if (row.cells.length > columns.length) throw new Error(`Row ${row.number} has too many columns.`);
    if (row.cells.length < 2) throw new Error(`Row ${row.number} needs tab-separated columns. Copy cells from your spreadsheet.`);
  }
  return rows;
}

export function bulkCustomer(cells: string[]): CustomerInput {
  const [name, phone, address = ""] = cells;
  return { name, phone, address };
}

export function bulkProduct(cells: string[]): ProductInput {
  const [name, category, barcode, baseUnit, cost, retail, opening, pack, count, wholesale, wholesaleUnit, extraPacks, stockUnit] = cells;
  if (!name?.trim()) throw new Error("Enter a product name.");
  function amount(value: string | undefined, label: string, required = true) {
    if (!value && required) throw new Error(`Enter ${label}.`);
    const number = Number(value || 0);
    if (!Number.isFinite(number) || number < 0) throw new Error(`Enter a valid ${label}.`);
    return number;
  }
  const costPrice = amount(cost, "cost per unit");
  const retailPrice = retail ? round2(amount(retail, "selling price per unit")) : 0;
  const looseWholesale = wholesaleUnit ? round2(amount(wholesaleUnit, "selling price per unit")) : null;
  if (costPrice <= 0) throw new Error("Cost per unit must be greater than zero.");
  if (retail && retailPrice < costPrice) throw new Error("Selling price is below cost.");
  const hasPack = Boolean(pack || count || wholesale);
  const factor = hasPack ? amount(count, "units per pack") : 0;
  const packPrice = hasPack ? round2(wholesale ? amount(wholesale, "selling price per carton") : retailPrice * factor) : 0;
  if (hasPack && (!Number.isSafeInteger(factor) || factor < 2)) {
    throw new Error("Enter at least 2 units per carton, using a whole number.");
  }
  if (hasPack && packPrice / factor < costPrice) throw new Error("Selling price per carton is below cost.");
  if (looseWholesale !== null && looseWholesale < costPrice) throw new Error("Selling price per unit is below cost.");
  const units: ProductInput["units"] = hasPack
    ? [{ name: pack || "Carton", factor, usage: "WHOLESALE", wholesalePrice: packPrice }] : [];
  for (const specification of (extraPacks ?? "").split(";").filter((entry) => entry.trim())) {
    const [name, size, role, firstPrice, secondPrice, ...extra] = specification.split("|").map((field) => field.trim());
    const usage = role?.toUpperCase() === "SALE" ? "WHOLESALE" : PACK_USES.find((entry) => entry === role?.toUpperCase());
    const factor = amount(size, `pieces in ${name || "pack"}`);
    if (!name || !usage || extra.length || !Number.isSafeInteger(factor) || factor < 2 ||
        (usage === "PURCHASE" && (firstPrice || secondPrice)) || (usage !== "BOTH" && secondPrice)) {
      throw new Error(`Invalid extra pack "${name || specification}". Use name|pieces|use|price.`);
    }
    const price = (value: string | undefined, mode: string) => {
      const rate = round2(amount(value, `${mode} price for ${name}`));
      if (rate / factor < costPrice) throw new Error(`${mode} price for ${name} is below cost.`);
      return rate;
    };
    units.push({ name, factor, usage: usage === "PURCHASE" ? "PURCHASE" : "WHOLESALE", retailPrice: null,
      wholesalePrice: usage === "PURCHASE" ? null : price(usage === "BOTH" ? secondPrice : firstPrice, "Selling"),
    });
  }
  if (retailPrice <= 0 && looseWholesale === null && !units.some((unit) => unit.wholesalePrice)) throw new Error("Enter a selling price for the stock unit or a larger pack.");
  const openingAmount = amount(opening, "opening quantity", false);
  if (stockUnit && stockUnit !== "pack") throw new Error('Use "pack" to count stock in packs or leave the stock unit blank.');
  if (stockUnit === "pack" && (!hasPack || !Number.isSafeInteger(openingAmount * factor))) {
    throw new Error("Enter a pack size and a stock quantity that converts to whole units.");
  }
  if (stockUnit === "pack" && !Number.isSafeInteger(openingAmount)) throw new Error("Enter a whole number of opening packs.");
  const openingStock = stockUnit === "pack" ? openingAmount * factor : openingAmount;
  if (requiresWholeQuantity(baseUnit || "packet") && !Number.isSafeInteger(openingStock)) throw new Error("Opening stock must be a whole number of recorded packs.");
  return {
    name, category, barcode, baseUnit: baseUnit || "packet", costPrice, retailPrice: looseWholesale ?? retailPrice,
    wholesalePrice: looseWholesale ?? retailPrice,
    sellAs: "WHOLESALE",
    openingStock,
    lowStockAt: 10,
    units,
  };
}

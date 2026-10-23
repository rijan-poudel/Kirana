/**
 * GS1 Prefix 20-29 In-Store Variable Measure Barcode Parser
 *
 * In retail environments, EAN-13 barcodes beginning with prefixes 20 through 29
 * are reserved for variable measure goods (weighed produce, meat, bulk grains,
 * and pre-packaged price-embedded items).
 *
 * Structure (13 digits):
 *   [P1][P2] [I1][I2][I3][I4][I5] [V1][V2][V3][V4][V5] [C]
 *   - P1-P2: Prefix 20-29
 *   - I1-I5: 5-digit Product / Item identification code
 *   - V1-V5: 5-digit Value (embedded weight in grams or price in minor units)
 *   - C: EAN-13 modulo-10 check digit
 *
 * Standard Conventions:
 *   - 20, 21: Price-embedded items (value / 100 = NPR price)
 *   - 22, 23, 24, 25, 26, 27, 28, 29: Weight-embedded items (value / 1000 = kg)
 */

export type GS1MeasurementType = "price" | "weight";

export type ParsedGS1Barcode = {
  isGS1Variable: boolean;
  rawBarcode: string;
  prefix?: string;
  itemCode?: string;
  type?: GS1MeasurementType;
  rawValue?: number;
  priceNpr?: number;
  weightKg?: number;
  weightGrams?: number;
  checkDigit?: number;
  isValidCheckDigit?: boolean;
};

/**
 * Calculates standard EAN-13 modulo 10 check digit for the first 12 digits.
 */
export function calculateEanCheckDigit(digits12: string): number {
  if (!/^\d{12}$/.test(digits12)) {
    throw new Error("calculateEanCheckDigit requires exactly 12 numeric digits");
  }

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(digits12[i], 10);
    // Odd positions (0-indexed: 0, 2, 4...) have weight 1; Even positions (1, 3, 5...) have weight 3
    sum += i % 2 === 0 ? digit : digit * 3;
  }

  const remainder = sum % 10;
  return remainder === 0 ? 0 : 10 - remainder;
}

/**
 * Parse a scanned barcode string to identify if it is a GS1 variable weight/price barcode.
 */
export function parseGS1Barcode(barcode: string): ParsedGS1Barcode {
  const trimmed = (barcode || "").trim();

  // Must be 13 digits
  if (!/^\d{13}$/.test(trimmed)) {
    return { isGS1Variable: false, rawBarcode: trimmed };
  }

  const prefix = trimmed.slice(0, 2);
  const prefixNum = parseInt(prefix, 10);

  // Must have prefix 20 to 29
  if (prefixNum < 20 || prefixNum > 29) {
    return { isGS1Variable: false, rawBarcode: trimmed };
  }

  const digits12 = trimmed.slice(0, 12);
  const actualCheckDigit = parseInt(trimmed[12], 10);
  const expectedCheckDigit = calculateEanCheckDigit(digits12);
  const isValidCheckDigit = actualCheckDigit === expectedCheckDigit;

  const itemCode = trimmed.slice(2, 7);
  const valueStr = trimmed.slice(7, 12);
  const rawValue = parseInt(valueStr, 10);

  // Standard retail classification: 20-21 = Price embedded, 22-29 = Weight embedded
  const isPrice = prefixNum === 20 || prefixNum === 21;
  const type: GS1MeasurementType = isPrice ? "price" : "weight";

  if (type === "price") {
    // Value represents price in minor currency units (paisa / cents)
    const priceNpr = Math.round((rawValue / 100) * 100) / 100;
    return {
      isGS1Variable: true,
      rawBarcode: trimmed,
      prefix,
      itemCode,
      type,
      rawValue,
      priceNpr,
      checkDigit: actualCheckDigit,
      isValidCheckDigit,
    };
  }

  // Value represents weight in grams (e.g. 01500 = 1500g = 1.5kg)
  const weightGrams = rawValue;
  const weightKg = Math.round((rawValue / 1000) * 1000) / 1000;

  return {
    isGS1Variable: true,
    rawBarcode: trimmed,
    prefix,
    itemCode,
    type,
    rawValue,
    weightGrams,
    weightKg,
    checkDigit: actualCheckDigit,
    isValidCheckDigit,
  };
}

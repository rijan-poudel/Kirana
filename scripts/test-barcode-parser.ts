import assert from "node:assert/strict";
import { calculateEanCheckDigit, parseGS1Barcode } from "../lib/barcode-parser.ts";

console.log("GS1 prefix 20-29 price/weight barcode parser unit tests");

// 1. EAN-13 Check Digit Calculation
const validBase12 = "200012302550";
const checkDigit1 = calculateEanCheckDigit(validBase12);
assert.equal(typeof checkDigit1, "number", "check digit must be a number");
assert.ok(checkDigit1 >= 0 && checkDigit1 <= 9, "check digit must be between 0 and 9");
console.log(`  ok   calculated check digit for ${validBase12}: ${checkDigit1}`);

// 2. Non-GS1 Barcode rejection
const nonGs1 = parseGS1Barcode("8901030383448"); // Standard Unilever Nepal EAN-13 starting with 890
assert.equal(nonGs1.isGS1Variable, false, "890 barcode is not GS1 variable");

const shortCode = parseGS1Barcode("12345678");
assert.equal(shortCode.isGS1Variable, false, "8-digit barcode is not GS1 variable");

const emptyCode = parseGS1Barcode("");
assert.equal(emptyCode.isGS1Variable, false, "empty string is not GS1 variable");
console.log("  ok   standard and non-GS1 barcodes correctly flagged as non-variable");

// 3. Price-embedded GS1 Barcode (Prefix 20, Item: 00123, Price: Rs. 25.50 -> 02550)
const priceBarcodeBase = "200012302550";
const priceCheck = calculateEanCheckDigit(priceBarcodeBase);
const fullPriceBarcode = `${priceBarcodeBase}${priceCheck}`;

const parsedPrice = parseGS1Barcode(fullPriceBarcode);
assert.equal(parsedPrice.isGS1Variable, true, "prefix 20 must be recognized as GS1 variable");
assert.equal(parsedPrice.prefix, "20", "prefix must be 20");
assert.equal(parsedPrice.itemCode, "00123", "itemCode must match");
assert.equal(parsedPrice.type, "price", "type must be price");
assert.equal(parsedPrice.priceNpr, 25.5, "priceNpr must be 25.50");
assert.equal(parsedPrice.isValidCheckDigit, true, "check digit must be valid");
console.log(`  ok   price-embedded barcode parsed: item ${parsedPrice.itemCode}, Rs. ${parsedPrice.priceNpr}`);

// 4. Weight-embedded GS1 Barcode (Prefix 22, Item: 05432, Weight: 1750g = 1.75kg -> 01750)
const weightBarcodeBase = "220543201750";
const weightCheck = calculateEanCheckDigit(weightBarcodeBase);
const fullWeightBarcode = `${weightBarcodeBase}${weightCheck}`;

const parsedWeight = parseGS1Barcode(fullWeightBarcode);
assert.equal(parsedWeight.isGS1Variable, true, "prefix 22 must be recognized as GS1 variable");
assert.equal(parsedWeight.prefix, "22", "prefix must be 22");
assert.equal(parsedWeight.itemCode, "05432", "itemCode must match");
assert.equal(parsedWeight.type, "weight", "type must be weight");
assert.equal(parsedWeight.weightGrams, 1750, "weightGrams must be 1750");
assert.equal(parsedWeight.weightKg, 1.75, "weightKg must be 1.750");
assert.equal(parsedWeight.isValidCheckDigit, true, "check digit must be valid");
console.log(`  ok   weight-embedded barcode parsed: item ${parsedWeight.itemCode}, ${parsedWeight.weightKg} kg (${parsedWeight.weightGrams}g)`);

// 5. Weight-embedded GS1 Barcode with Prefix 28 (e.g. 500g bulk potato item 99001)
const produceBase = "289900100500";
const produceCheck = calculateEanCheckDigit(produceBase);
const fullProduceBarcode = `${produceBase}${produceCheck}`;

const parsedProduce = parseGS1Barcode(fullProduceBarcode);
assert.equal(parsedProduce.isGS1Variable, true);
assert.equal(parsedProduce.prefix, "28");
assert.equal(parsedProduce.type, "weight");
assert.equal(parsedProduce.itemCode, "99001");
assert.equal(parsedProduce.weightKg, 0.5);
assert.equal(parsedProduce.isValidCheckDigit, true);
console.log(`  ok   prefix 28 produce barcode parsed: item ${parsedProduce.itemCode}, ${parsedProduce.weightKg} kg`);

// 6. Barcode with invalid check digit
const corruptBarcode = `${priceBarcodeBase}${(priceCheck + 1) % 10}`;
const parsedCorrupt = parseGS1Barcode(corruptBarcode);
assert.equal(parsedCorrupt.isGS1Variable, true);
assert.equal(parsedCorrupt.isValidCheckDigit, false, "tampered check digit must fail validation");
console.log("  ok   tampered check digit correctly detected as invalid");

console.log("all GS1 barcode parser unit tests passed\n");

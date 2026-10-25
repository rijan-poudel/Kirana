import assert from "node:assert/strict";
import { encodeCode128B, generateBarcodeSvg } from "../lib/barcode-svg.ts";

console.log("Code 128-B SVG Barcode Generator tests");

// 1. Encoding test
const code = "12345678";
const binary = encodeCode128B(code);
assert.ok(binary.length > 50, "binary string must have adequate module width");
assert.ok(binary.startsWith("0000000000"), "must start with quiet zone");
assert.ok(binary.endsWith("0000000000"), "must end with quiet zone");
console.log(`  ok   binary pattern generated, length: ${binary.length} modules`);

// 2. SVG string test
const svg = generateBarcodeSvg(code, { height: 40, barWidth: 2, showText: true });
assert.ok(svg.includes("<svg"), "output must include svg root tag");
assert.ok(svg.includes("<rect"), "output must include rect elements for bars");
assert.ok(svg.includes(code), "output must include text representation");
console.log("  ok   valid SVG generated with rect elements and human readable text");

// 3. EAN-style 13-digit code
const eanCode = "8901030383448";
const eanSvg = generateBarcodeSvg(eanCode, { height: 45, showText: true });
assert.ok(eanSvg.includes(eanCode), "output must encode full EAN numeric string");
console.log(`  ok   successfully generated SVG for 13-digit code: ${eanCode}`);

console.log("all Code 128 barcode generator tests passed\n");

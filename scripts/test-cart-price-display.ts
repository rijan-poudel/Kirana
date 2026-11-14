import assert from "node:assert/strict";
import { displayCartPrice } from "../lib/cart-price-display.ts";
import { cartLineTotal, quoteAllowsPayment, type CartLine } from "../hooks/use-cart.ts";
import type { PricingQuote } from "../lib/pricing-types.ts";

const previous: PricingQuote = {
  token: "previous", normalRate: 80, suggestedRate: 70, suggestionBasis: null,
  floorRate: 50, minimumSubtotal: 50, minimumContribution: 50,
  vat: false, saleFeePercent: 0, source: "Quantity tier", issue: null,
  factor: 1, baseQuantity: 1,
};
const line: CartLine = { productId: "test", unitName: "pcs", quantity: 3, rate: 100, priceSelection: { kind: "standard" } };

const pending = displayCartPrice(line, undefined, previous, 100);
assert.equal(pending.rate, 80, "Keep the last confirmed rate instead of briefly showing the catalog price");
assert.equal(cartLineTotal(pending), 240, "Use the CURRENT quantity, never the previous quote's quantity");
assert.equal(pending.quote, undefined, "A displayed quote cannot authorize payment");
assert.equal(pending.displayQuote, previous);
assert.equal(quoteAllowsPayment(pending.quote, 240, 240, 240), false);

const manual = displayCartPrice({ ...line, rate: 95, priceSelection: { kind: "manual" } }, undefined, previous, 100);
assert.equal(cartLineTotal(manual), 285, "Keep the cashier's manual rate during refresh");
const legacy = displayCartPrice({ ...line, rate: 95, priceSelection: undefined }, undefined, previous, 100);
assert.equal(legacy.priceSelection?.kind, "manual");
assert.equal(legacy.rate, 95);

const suggestion = displayCartPrice({ ...line, priceSelection: { kind: "suggested", token: previous.token } }, undefined, previous, 100);
assert.equal(cartLineTotal(suggestion), 210);
assert.equal(suggestion.quote, undefined);
const current = { ...previous, token: "new", normalRate: 75, baseQuantity: 3 };
const expired = displayCartPrice({ ...line, priceSelection: { kind: "suggested", token: previous.token } }, current, previous, 100);
assert.equal(expired.rate, 75);
assert.equal(expired.suggestionExpired, true);
assert.equal(expired.priceSelection?.kind, "standard");
assert.equal(cartLineTotal(expired), 225);
assert.equal(expired.quote, current, "Only the new response supplies a current quote");

const pack = displayCartPrice({ ...line, unitName: "Carton", quantity: 2 }, undefined,
  { ...previous, normalRate: 960, factor: 12, baseQuantity: 12 }, 100);
assert.equal(cartLineTotal(pack), 1920, "Two cartons must not inherit the old one-carton base quantity");
const freshPack = displayCartPrice({ ...line, unitName: "Carton", quantity: 2 },
  { ...previous, normalRate: 900, factor: 12, baseQuantity: 24 }, previous, 100);
assert.equal(cartLineTotal(freshPack), 1800);

const noHistory = displayCartPrice({ ...line, quote: previous, displayQuote: previous }, undefined, undefined, 100);
assert.equal(noHistory.quote, undefined, "Persisted draft quotes are discarded");
assert.equal(noHistory.displayQuote, undefined);
assert.equal(cartLineTotal(noHistory), 300);
console.log("Counter display: steady rates, live quantities, packs, manual prices and quote safety passed.");

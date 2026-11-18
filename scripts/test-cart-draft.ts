import assert from "node:assert/strict";
import { restoreCartDraft } from "../lib/cart-draft.ts";

const line = { productId: "product-1", unitName: "Carton", quantity: 2, rate: 480 };
for (const raw of [null, "", "{broken", "null", "{}", "123", '"cart"']) {
  assert.deepEqual(restoreCartDraft(raw), [], "Malformed drafts do not break the counter");
}
const invalid = [null, false, 2, "line", {}, { ...line, productId: "" },
  { ...line, unitName: " " }, { ...line, quantity: "2" }, { ...line, quantity: 0 },
  { ...line, quantity: -1 }, { ...line, rate: -10 }, { ...line, rate: null }];
assert.deepEqual(restoreCartDraft(JSON.stringify([...invalid, line])), [line], "Recover intact lines from a damaged draft");
let warnings = 0;
restoreCartDraft(JSON.stringify([...invalid, line]), () => { warnings++; });
assert.equal(warnings, 1, "Warn once when damaged entries were omitted");
restoreCartDraft("{broken", () => { warnings++; });
assert.equal(warnings, 2, "Malformed JSON also needs a visible recovery warning");
restoreCartDraft(null, () => { warnings++; });
restoreCartDraft(JSON.stringify([line]), () => { warnings++; });
assert.equal(warnings, 2, "Do not warn for fresh or intact bills");
assert.deepEqual(restoreCartDraft('[{"productId":"p","unitName":"box","quantity":1e999,"rate":1}]'), []);
assert.deepEqual(restoreCartDraft('[{"productId":"p","unitName":"box","quantity":1,"rate":1e999}]'), []);
assert.deepEqual(restoreCartDraft(JSON.stringify([{ ...line, unitName: "kg", quantity: 0.25, rate: 0 }])),
  [{ ...line, unitName: "kg", quantity: 0.25, rate: 0 }], "Do not rewrite legacy weight quantities or zero rates");

for (const priceSelection of [{ kind: "standard" }, { kind: "manual", reason: "Agreed rate" },
  { kind: "suggested", token: "old-token" }]) {
  assert.deepEqual(restoreCartDraft(JSON.stringify([{ ...line, priceSelection,
    quote: { token: "stale", factor: 0, baseQuantity: 1000 }, displayQuote: { token: "stale" }, suggestionExpired: true }])),
  [{ ...line, priceSelection }], "Preserve price intent while discarding persisted authorization quotes");
}
for (const priceSelection of [null, "manual", { kind: "unknown" }, { kind: "suggested", token: 12 }]) {
  assert.deepEqual(restoreCartDraft(JSON.stringify([{ ...line, priceSelection }])), [line]);
}
assert.deepEqual(restoreCartDraft(JSON.stringify([{ ...line, priceSelection: { kind: "manual", reason: {} } }])),
  [{ ...line, priceSelection: { kind: "manual" } }]);
console.log("Cart draft recovery: malformed records, valid lines, exact prices/units and fresh quote safety passed.");

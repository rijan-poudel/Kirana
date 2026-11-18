import assert from "node:assert/strict";
import { heldBillTotal, restoreHeldBillDrafts } from "../lib/held-bill-draft.ts";

const cart = [{ productId: "p1", unitName: "Carton", quantity: 2, rate: 480 }];
const bill = { id: "held-1", label: "Rice", cart, mode: "wholesale", heldAt: 123,
  customerId: "customer-1", discount: { type: "percent", value: 10, note: "Agreed" }, total: 864 };
assert.equal(heldBillTotal(cart, bill.discount as { type: "percent"; value: number }), 864);
assert.equal(heldBillTotal(cart, { type: "flat", value: 60 }), 900);
assert.equal(heldBillTotal(cart, { type: "flat", value: 2000 }), 0);
assert.deepEqual(restoreHeldBillDrafts(JSON.stringify([bill])), [bill]);
assert.deepEqual(restoreHeldBillDrafts(JSON.stringify([{ ...bill, total: 1,
  cart: [{ ...cart[0], quote: { factor: 0, baseQuantity: 999 } }] }])), [bill],
  "Recompute the displayed amount and remove stale pricing approvals");

for (const raw of [null, "", "{broken", "null", "{}", "42"]) assert.deepEqual(restoreHeldBillDrafts(raw), []);
const invalid = [null, {}, { ...bill, id: "" }, { ...bill, heldAt: -1 },
  { ...bill, mode: "unknown" }, { ...bill, customerId: {} }, { ...bill, cart: [] },
  { ...bill, cart: [cart[0], null] }, { ...bill, discount: { type: "flat", value: -1 } },
  { ...bill, discount: { type: "flat", value: "20" } },
  { ...bill, discount: { type: "percent", value: 10, note: {} } }];
let warnings = 0;
assert.deepEqual(restoreHeldBillDrafts(JSON.stringify([...invalid, bill, bill]), () => { warnings++; }), [bill]);
assert.equal(warnings, 1, "Warn once for damaged or duplicate held bills");
assert.deepEqual(restoreHeldBillDrafts(JSON.stringify([{ ...bill, discount: null, customerId: null }])),
  [{ ...bill, discount: null, customerId: null, total: 960 }], "Keep walk-in bills distinct from a pinned customer");
assert.deepEqual(restoreHeldBillDrafts(JSON.stringify([{ ...bill, mode: "retail" }]))[0].mode, "retail",
  "Retain historical held-bill metadata without reintroducing mode switching");
console.log("Held bill recovery: whole-bill validation, customer/discount context, totals, duplicate IDs and quote safety passed.");

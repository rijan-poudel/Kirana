import assert from "node:assert/strict";
import { restoreEntryDraft } from "../lib/entry-draft.ts";

const initial = { name: "", rows: [[""]], active: false, amount: 0,
  details: { supplier: "", reference: null as string | null }, units: [] as { name: string }[] };
const saved = { name: "Rice", rows: [["Carton", "2", "480"], ["Box", "1"]], active: true, amount: 960,
  details: { supplier: "Supplier A", reference: "Invoice 123" }, units: [{ name: "Carton" }], optionalNewField: "preserved" };
assert.deepEqual(restoreEntryDraft(JSON.stringify(saved), initial), saved);
assert.deepEqual(restoreEntryDraft(JSON.stringify({ ...saved, rows: [], units: [] }), initial), { ...saved, rows: [], units: [] });
assert.deepEqual(restoreEntryDraft('{"extra":"value"}', {}), { extra: "value" }, "Dictionary drafts remain supported");
for (const raw of [null, "", "{broken", "null", "false", "42", '"draft"', "[]"]) {
  assert.equal(restoreEntryDraft(raw, initial), null);
}
for (const changes of [{ name: {} }, { rows: null }, { rows: [null] }, { rows: [[{}]] }, { active: "false" },
  { amount: "960" }, { details: [] }, { details: { supplier: 12, reference: null } }, { units: {} }]) {
  let warnings = 0;
  assert.equal(restoreEntryDraft(JSON.stringify({ ...saved, ...changes }), initial, () => { warnings++; }), null);
  assert.equal(warnings, 1);
}
assert.equal(restoreEntryDraft('{"amount":1e999}', { amount: 0 }), null);
assert.deepEqual(restoreEntryDraft('{"name":"Rice"}', { name: "", optional: undefined }), { name: "Rice" }, "Optional fields do not invalidate older drafts");
assert.equal(restoreEntryDraft('{"name":"Rice"}', { name: "", amount: 0 }), null, "Missing required fields cannot be resumed");
console.log("Entry draft recovery: nested form/row types, optional fields, dictionaries and damaged data passed.");

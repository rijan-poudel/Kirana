import assert from "node:assert/strict";
import { asciiPhoneDigits } from "../lib/phone-digits.ts";
import { buildReminderText, whatsappLink } from "../lib/statement.ts";
import type { CustomerOption } from "../lib/types.ts";

const customer: CustomerOption = {
  id: "fictional-recipient", name: "Fixture customer", phone: null, address: "",
  currentBalance: 175, isFavorite: false,
};
const reminder = buildReminderText(customer, "en");
const exampleNumber = "9779800000042";

for (const value of [
  "9800000042",
  "९८००००००४२",
  "98००००००4२",
  "  +९७7 (98०) ०००-००४2  ",
  "977-९८००००००४२",
  "०९८००००००४२",
]) {
  const link = whatsappLink(value, reminder);
  assert.ok(link, "Expected a link for a complete Nepal mobile");
  const url = new URL(link);
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, `/${exampleNumber}`, "Expected every original subscriber digit");
  assert.equal(url.searchParams.get("text"), reminder);
}

assert.equal(whatsappLink("+९७७ (१) ४००००४२", "test"), "https://wa.me/97714000042?text=test");
// Explicit domestic or international notation unambiguously identifies the national part.
assert.equal(whatsappLink("+977 ९७७१४००००४", "test"), "https://wa.me/9779771400004?text=test");
assert.equal(whatsappLink("०९७७१४००००४", "test"), "https://wa.me/9779771400004?text=test");
assert.equal(asciiPhoneDigits("  +९७7 (98०) ०००-००४2  "), "  +977 (980) 000-0042  ");

for (const value of [
  null, undefined, "", "  ---  ", "980०0042", "+९७7९800०0004",
  "+977980०000042२", "+9779800000042 x9", "+९१ 9800000042", "+९८००००००४२",
  "+977 09800000042", "+९७७ १ ४००००४", "+९७७१४००००४", "९७७१४००००४", "००९८००००००४२", "9800000042\n9800000041",
]) {
  assert.equal(whatsappLink(value, reminder), null, "Incomplete or ambiguous numbers must not open a reminder");
}

// Every mixture of the two scripts must yield the exact same recipient.
const localNumber = "9800000042";
for (let mask = 0; mask < (1 << localNumber.length); mask++) {
  const mixed = Array.from(localNumber, (digit, index) =>
    mask & (1 << index) ? "०१२३४५६७८९"[Number(digit)] : digit,
  ).join("");
  assert.equal(whatsappLink(mixed, "test"), `https://wa.me/${exampleNumber}?text=test`);
}

console.log("WhatsApp recipients preserve ASCII, Devanagari and mixed-script digits; malformed numbers are rejected.");

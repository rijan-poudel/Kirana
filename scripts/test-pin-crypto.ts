/**
 * Tests for the owner PIN's crypto — the code standing between a guessed PIN
 * and the shop's books. Run with node (v23+ strips types natively):
 *
 *   node scripts/test-pin-crypto.ts
 *
 * Split out of lib/pin.ts into lib/pin-crypto.ts precisely so this can import it
 * without a database or a Next request context. Run it after touching hashing,
 * the unlock cookie, or the lock's expiry.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  PIN_TTL_MS,
  checkUnlockCookie,
  hashPin,
  isValidPin,
  makeUnlockCookieValue,
  pinMatches,
} from "../lib/pin-crypto.ts";

// --- what counts as a PIN -----------------------------------------------------
console.log("pin format");
for (const good of ["1234", "0000", "4821", "12345678"]) {
  assert.equal(isValidPin(good), true, `${good} should be accepted`);
}
for (const bad of ["", "1", "123", "123456789", "12a4", " 1234", "12 34", "-123", "१२३४"]) {
  assert.equal(isValidPin(bad), false, `${JSON.stringify(bad)} should be rejected`);
}

// --- hashing ------------------------------------------------------------------
console.log("hashing");
const salt = randomBytes(16).toString("hex");
const hash = hashPin("4821", salt);

assert.equal(pinMatches("4821", hash, salt), true, "the right PIN opens it");
assert.equal(pinMatches("4822", hash, salt), false, "one digit off does not");
assert.equal(pinMatches("", hash, salt), false, "empty does not");
assert.notEqual(hash, "4821", "the PIN is not stored in the clear");
assert.ok(!hash.includes(salt), "the salt is not embedded in the hash");

// Same PIN, different salt -> different hash, both still verify. This is why
// storePin() mints a fresh salt instead of reusing one.
const otherSalt = randomBytes(16).toString("hex");
const otherHash = hashPin("4821", otherSalt);
assert.notEqual(hash, otherHash, "salt changes the hash");
assert.equal(pinMatches("4821", otherHash, otherSalt), true, "and still verifies");
assert.equal(pinMatches("4821", otherHash, salt), false, "the wrong salt fails");

// A stored hash that isn't the shape we wrote must not throw or pass.
assert.equal(pinMatches("4821", "not-hex", salt), false, "malformed stored hash is refused");
assert.equal(pinMatches("4821", "", salt), false, "empty stored hash is refused");

// --- the unlock cookie --------------------------------------------------------
console.log("unlock cookie");
const secret = randomBytes(32).toString("hex");
const now = Date.parse("2026-09-30T12:00:00Z");

const value = makeUnlockCookieValue(secret, now);
assert.equal(checkUnlockCookie(value, secret, now), true, "a fresh cookie unlocks");
assert.equal(
  checkUnlockCookie(value, secret, now + PIN_TTL_MS - 1000),
  true,
  "still good one second before the TTL",
);

// The whole point of the TTL: an abandoned tablet re-locks itself.
assert.equal(checkUnlockCookie(value, secret, now + PIN_TTL_MS), false, "dead at the TTL");
assert.equal(checkUnlockCookie(value, secret, now + PIN_TTL_MS + 1), false, "and after it");

// Forgery. Each of these is an attempt to walk in without the owner's PIN.
assert.equal(checkUnlockCookie(undefined, secret, now), false, "no cookie at all");
assert.equal(checkUnlockCookie("", secret, now), false, "empty cookie");
assert.equal(checkUnlockCookie("garbage", secret, now), false, "no separator");
assert.equal(checkUnlockCookie(".sig", secret, now), false, "no expiry");
assert.equal(checkUnlockCookie("1234.", secret, now), false, "no signature");
assert.equal(checkUnlockCookie(`${now + PIN_TTL_MS}.deadbeef`, secret, now), false, "forged signature");
assert.equal(
  checkUnlockCookie(makeUnlockCookieValue(randomBytes(32).toString("hex"), now), secret, now),
  false,
  "a cookie signed with someone else's secret",
);

// Replaying a real signature against a stretched expiry must not work: the
// signature covers the expiry, so editing the number invalidates it.
const [expiry, signature] = value.split(".");
const stretched = `${Number(expiry) + PIN_TTL_MS * 10}.${signature}`;
assert.equal(checkUnlockCookie(stretched, secret, now), false, "stretching the expiry breaks the signature");

// Changing the secret (i.e. the owner setting a new PIN) retires old cookies.
assert.equal(checkUnlockCookie(value, randomBytes(32).toString("hex"), now), false, "a new secret retires old cookies");

// A non-numeric expiry is rejected rather than coerced to NaN-comparison truth.
assert.equal(checkUnlockCookie(`abc.${signature}`, secret, now), false, "non-numeric expiry");

console.log("all pin crypto tests passed");

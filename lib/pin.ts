import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import {
  PIN_COOKIE,
  PIN_TTL_MS,
  checkUnlockCookie,
  hashPin,
  isValidPin,
  makeUnlockCookieValue,
  pinMatches,
} from "@/lib/pin-crypto";

/**
 * Owner PIN — the lock on the books (ROADMAP #22).
 *
 * One shop, one owner: a single shared PIN (not user accounts) fits how the
 * shop actually runs. Helpers bill from the Counter freely; anything that
 * rewrites the books — Reports, khata edits, voids, refunds — checks here.
 *
 * Storage: scrypt hash + salt in the AppSetting table, so the PIN rides the
 * same nightly backups as the data it protects. "Unlocked" is an HMAC-signed
 * expiry in an HttpOnly cookie — no server-side session store, survives page
 * reloads, dies with the browser or after the TTL.
 *
 * The hashing and cookie signing live in lib/pin-crypto.ts, which has no
 * database or request dependencies and is covered by scripts/test-pin-crypto.ts.
 */

const PIN_KEYS = ["pinHash", "pinSalt", "pinSecret"] as const;

export { PIN_COOKIE, PIN_TTL_MS, checkUnlockCookie, isValidPin, makeUnlockCookieValue };

async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function putSetting(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

/** Is a PIN configured, and is this browser currently unlocked? */
export async function getPinStatus(): Promise<{ pinSet: boolean; unlocked: boolean }> {
  const [hash, secret, cookieJar] = await Promise.all([getSetting("pinHash"), getSetting("pinSecret"), cookies()]);
  if (!hash || !secret) return { pinSet: false, unlocked: false };
  return { pinSet: true, unlocked: checkUnlockCookie(cookieJar.get(PIN_COOKIE)?.value, secret) };
}

/** Guard for server actions that rewrite the books — returns a LOCKED result
 *  while the PIN lock is on, so the client UI can never be the only gate. The
 *  code is what lets the UI answer with a PIN prompt + retry rather than
 *  showing the same sentence as a dead-end error. */
export async function assertBooksUnlocked(): Promise<
  { ok: true } | { ok: false; error: string; code: "LOCKED" }
> {
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return {
      ok: false,
      error: "The books are locked — ask the owner to unlock with their PIN.",
      code: "LOCKED",
    };
  }
  return { ok: true };
}

/** Verify a PIN against the stored hash. False when no PIN is set. */
export async function verifyPin(pin: string): Promise<boolean> {
  const [hash, salt] = await Promise.all([getSetting("pinHash"), getSetting("pinSalt")]);
  if (!hash || !salt) return false;
  return pinMatches(pin, hash, salt);
}

/** Store a new PIN (or replace the old one), minting its salt + cookie secret. */
export async function storePin(pin: string): Promise<void> {
  const salt = randomBytes(16).toString("hex");
  await Promise.all([
    putSetting("pinHash", hashPin(pin, salt)),
    putSetting("pinSalt", salt),
    putSetting("pinSecret", randomBytes(32).toString("hex")),
  ]);
}

/** Remove the PIN entirely — the lock and its cookie go with it. */
export async function deletePin(): Promise<void> {
  await prisma.appSetting.deleteMany({ where: { key: { in: [...PIN_KEYS] } } });
}

/** The cookie secret only exists while a PIN is set — callers verify first. */
export async function getPinSecret(): Promise<string | null> {
  return getSetting("pinSecret");
}

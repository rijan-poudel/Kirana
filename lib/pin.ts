import { randomBytes } from "crypto";
import { cookies, headers } from "next/headers";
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

export async function requestIsHttps(): Promise<boolean> {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
}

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

const LOCKED_MESSAGE = "The books are locked — ask the owner to unlock with their PIN.";

/** The only slice of the Prisma client the lock guard reads. Both the shared
 *  client and an open transaction satisfy it, which matters because SQLite
 *  takes one writer: a guard that reached for the shared client from inside a
 *  running transaction would block behind that very transaction instead of
 *  answering. */
export type PinSettingsReader = {
  appSetting: { findUnique(args: { where: { key: string } }): Promise<{ value: string } | null> };
};

/** Guard for server actions that rewrite the books — returns a LOCKED result
 *  while the PIN lock is on, so the client UI can never be the only gate. The
 *  code is what lets the UI answer with a PIN prompt + retry rather than
 *  showing the same sentence as a dead-end error.
 *
 *  Pass the transaction client when the check has to happen inside a
 *  $transaction, so the lock is read on the same connection doing the write. */
export async function assertBooksUnlockedWith(reader: PinSettingsReader): Promise<
  { ok: true } | { ok: false; error: string; code: "LOCKED" }
> {
  const [hash, secret, cookieJar] = await Promise.all([
    reader.appSetting.findUnique({ where: { key: "pinHash" } }),
    reader.appSetting.findUnique({ where: { key: "pinSecret" } }),
    cookies(),
  ]);
  // No PIN configured, or this browser already holds a valid unlock.
  if (!hash?.value || !secret?.value) return { ok: true };
  if (checkUnlockCookie(cookieJar.get(PIN_COOKIE)?.value, secret.value)) return { ok: true };
  return { ok: false, error: LOCKED_MESSAGE, code: "LOCKED" };
}

export async function assertBooksUnlocked(): Promise<
  { ok: true } | { ok: false; error: string; code: "LOCKED" }
> {
  return assertBooksUnlockedWith(prisma);
}

/** Verify a PIN against the stored hash. False when no PIN is set. */
export async function verifyPin(pin: string): Promise<boolean> {
  const [hash, salt] = await Promise.all([getSetting("pinHash"), getSetting("pinSalt")]);
  if (!hash || !salt) return false;
  return pinMatches(pin, hash, salt);
}

/** Brute-force guard: 5 wrong attempts lock the unlock form for 5 minutes.
 *  A 4-digit PIN is minutes of scripted guesses on the shop LAN, and this lock
 *  is the only barrier in front of the books. State rides AppSetting. */
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;

export async function pinLockRemainingMs(): Promise<number> {
  const until = Number(await getSetting("pinLockUntil")) || 0;
  return Math.max(0, until - Date.now());
}

export async function registerPinFailure(): Promise<number> {
  // Increment atomically: two parallel scripted guesses (the exact threat this
  // guard exists for) both doing read-then-write used to land on the same
  // count and slip past the 5-attempt cap. SQLite's RETURNING hands back the
  // post-increment value, so every failure is counted exactly once.
  const rows = await prisma.$queryRaw<{ value: string }[]>`
    INSERT INTO "AppSetting" ("key", "value", "updatedAt")
    VALUES ('pinFailCount', '1', CURRENT_TIMESTAMP)
    ON CONFLICT("key") DO UPDATE SET
      "value" = CAST(CAST("value" AS INTEGER) + 1 AS TEXT),
      "updatedAt" = CURRENT_TIMESTAMP
    RETURNING "value"`;
  const attempts = Number(rows[0]?.value ?? 1) || 1;
  if (attempts >= PIN_MAX_ATTEMPTS) {
    await putSetting("pinLockUntil", String(Date.now() + PIN_LOCKOUT_MS));
    await putSetting("pinFailCount", "0");
  }
  return attempts;
}

export async function clearPinFailures(): Promise<void> {
  await putSetting("pinFailCount", "0");
}

function lockMessage(remainingMs: number): string {
  const minutes = Math.ceil(remainingMs / 60000);
  return `Too many wrong attempts — wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`;
}

/** Verify a PIN for any path other than the unlock form, honouring the same
 *  5-attempt lock. Every surface that accepts a PIN has to come through here:
 *  a path that verifies without counting is a way straight around the lock,
 *  which is the only thing between a 4-digit PIN and a scripted guess on the
 *  shop LAN. */
export async function verifyPinThrottled(pin: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const lockRemaining = await pinLockRemainingMs();
  if (lockRemaining > 0) return { ok: false, error: lockMessage(lockRemaining) };
  if (await verifyPin(pin)) {
    await clearPinFailures();
    return { ok: true };
  }
  const attempts = await registerPinFailure();
  const left = PIN_MAX_ATTEMPTS - attempts;
  return {
    ok: false,
    error:
      left > 0
        ? `Wrong PIN — ${left} attempt${left === 1 ? "" : "s"} left before a 5-minute lock.`
        : "Wrong PIN — the lock refuses attempts for 5 minutes.",
  };
}

/** Lock state for a caller that is already inside a transaction. Returns the
 *  message to show while locked, or null when attempts may proceed. */
export async function pinLockMessageFrom(reader: PinSettingsReader): Promise<string | null> {
  const row = await reader.appSetting.findUnique({ where: { key: "pinLockUntil" } });
  const remaining = (Number(row?.value) || 0) - Date.now();
  return remaining > 0 ? lockMessage(remaining) : null;
}

/** Store a new PIN (or replace the old one), minting its salt + cookie secret. */
export async function storePin(pin: string): Promise<void> {
  const salt = randomBytes(16).toString("hex");
  const entries = [
    { key: "pinHash", value: hashPin(pin, salt) },
    { key: "pinSalt", value: salt },
    { key: "pinSecret", value: randomBytes(32).toString("hex") },
  ];
  // One atomic write — a power cut between separate upserts could pair the new
  // hash with the old salt and lock the owner out until pin:reset.
  await prisma.$transaction(
    entries.map((entry) =>
      prisma.appSetting.upsert({ where: { key: entry.key }, update: { value: entry.value }, create: entry }),
    ),
  );
}

/** Remove the PIN entirely — the lock and its cookie go with it. */
export async function deletePin(): Promise<void> {
  await prisma.appSetting.deleteMany({ where: { key: { in: [...PIN_KEYS, "pinFailCount", "pinLockUntil"] } } });
}

/** The cookie secret only exists while a PIN is set — callers verify first. */
export async function getPinSecret(): Promise<string | null> {
  return getSetting("pinSecret");
}

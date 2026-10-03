"use server";

import fs from "fs";
import path from "path";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { assertBooksUnlocked } from "@/lib/pin";
import { BILL_PHOTOS_DIR, deleteBillPhoto, saveBillPhoto } from "@/lib/bill-photos";
import { round2 } from "@/lib/format";
import { padBillNo, withUniqueBillNo } from "@/lib/bill-number";
import { fiscalYearForBs } from "@/lib/vat-qr";
import { parseCalendarDate } from "@/lib/calendar-date";
import { errorMessage } from "@/lib/utils";
import { writeAudit } from "@/lib/audit";
import type { ActionResult, BillInput, SaveBillResult } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Bills — the paper trail of everything the shop buys                 */
/* ------------------------------------------------------------------ */

/** Canonical BS date "YYYY.MM.DD" from whatever the QR/typing produced. */
function normalizeBsDate(value?: string | null): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (!match) return null;
  const [, y, m, d] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${y}.${m.padStart(2, "0")}.${d.padStart(2, "0")}`;
}

function parseBillInput(input: BillInput) {
  const vendorName = (input.vendorName ?? "").trim();
  if (!vendorName) throw new Error("Vendor name is required.");

  const vendorPan = (input.vendorPan ?? "").trim() || null;
  if (vendorPan && !/^\d{9}$/.test(vendorPan)) {
    throw new Error("A PAN is 9 digits — check the number printed on the bill.");
  }

  // The number printed on the vendor's bill is captured when we can read it
  // (QR) or the shopkeeper types it for a plain bill. It is NOT required — our
  // own billNumber is what makes a record unique. One canonical case: the same
  // physical bill rendering "inv-001" once and "INV-001" the next must not
  // become two records with the VAT counted twice.
  const vendorBillNo = ((input.vendorBillNo ?? "").trim().toUpperCase()) || null;

  const taxableAmount = round2(Number(input.taxableAmount) || 0);
  const vatAmount = round2(Number(input.vatAmount) || 0);
  const totalAmount = round2(Number(input.totalAmount) || 0);
  if (taxableAmount < 0 || vatAmount < 0 || totalAmount < 0) {
    throw new Error("Amounts cannot be negative.");
  }

  const billDateBs = normalizeBsDate(input.billDateBs);
  const billDateAd = parseCalendarDate(input.billDateAd);
  const fiscalYear = billDateBs ? (fiscalYearForBs(billDateBs) ?? null) : null;

  // On a VAT bill the three figures key the CBMS filing — taxable + VAT must
  // actually come to the total, or the input is a fat-fingered amount. A rupee
  // of slack absorbs the vendors' rounding; a QR-scanned bill already carried
  // consistent figures, so this only guards the typed path.
  if (input.isVatBill === true && Math.abs(taxableAmount + vatAmount - totalAmount) > 1) {
    throw new Error("Taxable + VAT should equal the total — re-check the amounts printed on the bill.");
  }

  return {
    vendorName,
    vendorPan,
    vendorBillNo,
    billDateBs,
    billDateAd,
    fiscalYear,
    taxableAmount,
    vatAmount,
    totalAmount,
    isVatBill: input.isVatBill === true,
    note: (input.note ?? "").trim() || null,
  };
}

function refreshBills() {
  revalidatePath("/bills");
}

/* ------------------------------------------------------------------ */
/* Automatic bill numbering                                             */
/* ------------------------------------------------------------------ */

/**
 * The highest vendor-bill number issued so far.
 *
 * Compared numerically, not as text: zero-padded numbers only sort correctly
 * while they stay within BILL_NO_WIDTH digits — past bill 99999 a lexicographic
 * "highest" keeps proposing the same colliding number, and the retry loop in
 * withUniqueBillNo would burn all twelve attempts on it.
 */
async function highestBillNumber(): Promise<number> {
  const rows = await prisma.$queryRaw<{ max_no: number | null }[]>`
    SELECT MAX(CAST("billNumber" AS INTEGER)) AS max_no FROM "PurchaseBill" WHERE "billNumber" IS NOT NULL`;
  // Number(): SQLite INTEGER arrives as a BigInt through $queryRaw, and the
  // bare `+ 1` on the caller side would throw on the second vendor bill.
  return Number(rows[0]?.max_no ?? 0);
}

/** The number the next saved bill will get — shown in the form as a preview. */
export async function previewBillNumber(): Promise<ActionResult<string>> {
  try {
    return { ok: true, data: padBillNo((await highestBillNumber()) + 1) };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

function toActionError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return "This vendor + bill number is already recorded — check the list before saving again.";
  }
  return errorMessage(error);
}

/** The same physical bill: same vendor PAN + the vendor's own bill number (the
 *  CBMS identity), or — when the PAN was never captured — same vendor name +
 *  number. Our own `billNumber` is deliberately not part of this: it is unique
 *  by construction and would never match. SQLite has no case-insensitive
 *  filter, so name matching happens on the small result set. The `match` kind
 *  decides whether "save anyway" can ever succeed: the DB's unique index
 *  enforces the PAN identity, the name match is advisory only. */
/** The CBMS identity compares case-insensitively: the same physical bill can
 *  scan in once as "inv-001" and once as "INV-001", and records saved before
 *  the store-side normalization carry the old casing. */
function normalizedBillNo(value: string | null): string {
  return (value ?? "").trim().toUpperCase();
}

async function findDuplicate(
  values: { vendorName: string; vendorPan: string | null; vendorBillNo: string | null },
  ignoreId?: string,
): Promise<{ bill: { id: string; vendorName: string; vendorBillNo: string | null; createdAt: Date }; match: "pan" | "name" } | null> {
  if (!values.vendorBillNo) return null; // nothing to compare against
  const notIgnored = ignoreId ? { id: { not: ignoreId } } : {};
  if (values.vendorPan) {
    const candidates = await prisma.purchaseBill.findMany({
      where: { vendorPan: values.vendorPan, vendorBillNo: { not: null }, ...notIgnored },
      take: 200,
      select: { id: true, vendorName: true, vendorBillNo: true, createdAt: true },
    });
    const wanted = normalizedBillNo(values.vendorBillNo);
    const byPan = candidates.find((bill) => normalizedBillNo(bill.vendorBillNo) === wanted);
    if (byPan) return { bill: byPan, match: "pan" };
  }
  if (values.vendorName) {
    const candidates = await prisma.purchaseBill.findMany({
      where: { vendorPan: null, vendorBillNo: values.vendorBillNo, ...notIgnored },
      take: 20,
    });
    const wanted = values.vendorName.toLowerCase();
    const byName = candidates.find((bill) => bill.vendorName.toLowerCase() === wanted);
    if (byName) return { bill: byName, match: "name" };
  }
  return null;
}

export async function saveBill(input: BillInput, options?: { allowDuplicate?: boolean }): Promise<ActionResult<SaveBillResult>> {
  try {
    const parsed = parseBillInput(input);
    const duplicate = await findDuplicate(parsed);
    if (duplicate && !options?.allowDuplicate) {
      return {
        ok: true,
        data: {
          status: "duplicate",
          match: duplicate.match,
          existing: {
            id: duplicate.bill.id,
            vendorName: duplicate.bill.vendorName,
            billNumber: duplicate.bill.vendorBillNo,
            createdAt: duplicate.bill.createdAt.toISOString(),
          },
        },
      };
    }

    const payload = {
      ...parsed,
      source: input.source === "MANUAL" ? "MANUAL" : "QR",
      rawPayload: (input.rawPayload ?? "").trim() || null,
    };

    // The bill number is ours, never the user's, and never repeats.
    const created = await withUniqueBillNo(highestBillNumber, (billNumber) =>
      prisma.purchaseBill.create({ data: { ...payload, billNumber } }),
    );
    refreshBills();
    return { ok: true, data: { status: "saved", id: created.id, billNumber: created.billNumber } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function updateBill(id: string, input: BillInput): Promise<ActionResult<{ id: string }>> {
  // Rewriting a VAT bill's figures is a books change, exactly like deleting it.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const parsed = parseBillInput(input);
    const duplicate = await findDuplicate(parsed, id);
    if (duplicate) {
      const ref = duplicate.bill.vendorBillNo ?? "bill";
      return { ok: false, error: `${duplicate.bill.vendorName}'s bill ${ref} is already recorded.` };
    }
    // `parsed` deliberately carries no billNumber — the assigned number is a
    // permanent filing reference, so editing a bill never renumbers it.
    const before = await prisma.purchaseBill.findUnique({ where: { id } });
    if (!before) throw new Error("Bill not found — it may have already been removed.");
    await prisma.purchaseBill.update({ where: { id }, data: parsed });
    await writeAudit(
      "update_bill",
      `Corrected ${parsed.vendorName}'s bill ${before.billNumber} — total ${before.totalAmount.toFixed(2)} → ${parsed.totalAmount.toFixed(2)}, VAT ${before.vatAmount.toFixed(2)} → ${parsed.vatAmount.toFixed(2)}`,
      { billId: id, before: { total: before.totalAmount, vat: before.vatAmount, taxable: before.taxableAmount }, after: { total: parsed.totalAmount, vat: parsed.vatAmount, taxable: parsed.taxableAmount } },
    );
    refreshBills();
    return { ok: true, data: { id } };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function deleteBill(id: string): Promise<ActionResult<null>> {
  // Deleting a bill destroys the VAT paper trail (and its photo) — owner only.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const bill = await prisma.purchaseBill.delete({ where: { id } });
    deleteBillPhoto(bill.photoPath);
    await writeAudit(
      "delete_bill",
      `Deleted ${bill.vendorName}'s bill ${bill.billNumber} (${bill.totalAmount.toFixed(2)}, VAT ${bill.vatAmount.toFixed(2)}) from the VAT records`,
      { vendor: bill.vendorName, billNumber: bill.billNumber, total: bill.totalAmount, vat: bill.vatAmount },
    );
    refreshBills();
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

/** Attach a compressed photo (client-side WebP/JPEG data URL) to a saved bill. */
export async function attachBillPhoto(id: string, dataUrl: string): Promise<ActionResult<{ photoPath: string }>> {
  try {
    // Validate the bill before the file write — a bogus id would strand an
    // orphan photo on disk.
    const existing = await prisma.purchaseBill.findUnique({ where: { id }, select: { id: true, photoPath: true } });
    if (!existing) throw new Error("Bill not found.");
    const filename = saveBillPhoto(id, dataUrl);
    await prisma.purchaseBill.update({ where: { id }, data: { photoPath: filename } });
    // Re-attaching over an old photo (say a WebP over a JPEG) must not leave
    // the previous file orphaned on disk with no record pointing at it.
    if (existing.photoPath && existing.photoPath !== filename) {
      deleteBillPhoto(existing.photoPath);
    }
    refreshBills();
    return { ok: true, data: { photoPath: filename } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function removeBillPhoto(id: string): Promise<ActionResult<null>> {
  try {
    // Prisma's update returns the post-update row, so photoPath would already
    // be null here — read the old value first or the file lives on forever.
    const existing = await prisma.purchaseBill.findUnique({ where: { id }, select: { photoPath: true } });
    if (!existing) throw new Error("Bill not found.");
    await prisma.purchaseBill.update({ where: { id }, data: { photoPath: null } });
    deleteBillPhoto(existing.photoPath);
    refreshBills();
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/**
 * Storage keeps itself small: photos older than the retention window are
 * deleted, the bill records stay forever. Runs on page open with the
 * shopkeeper's saved choice (0 or less = keep forever, nothing happens).
 *
 * Age is the photo file's own mtime, not the bill's createdAt — a photo
 * attached to a years-old bill today is a fresh photo and must survive its
 * full retention window.
 */
export async function pruneBillPhotos(retentionDays: number): Promise<ActionResult<{ removed: number; freedBytes: number }>> {
  try {
    if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
      return { ok: true, data: { removed: 0, freedBytes: 0 } };
    }
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const attached = await prisma.purchaseBill.findMany({
      where: { photoPath: { not: null } },
      select: { id: true, photoPath: true },
    });
    let removed = 0;
    let freedBytes = 0;
    for (const bill of attached) {
      const photoPath = path.join(BILL_PHOTOS_DIR, path.basename(bill.photoPath ?? ""));
      try {
        if (fs.statSync(photoPath).mtimeMs >= cutoff) continue; // still inside the window
        freedBytes += fs.statSync(photoPath).size;
      } catch {
        // The file may already be gone; the record still gets cleaned.
      }
      await prisma.purchaseBill.update({ where: { id: bill.id }, data: { photoPath: null } });
      deleteBillPhoto(bill.photoPath);
      removed += 1;
    }
    refreshBills();
    return { ok: true, data: { removed, freedBytes } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

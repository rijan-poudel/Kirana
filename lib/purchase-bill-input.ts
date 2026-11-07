import { round2 } from "@/lib/format";
import { parseCalendarDate } from "@/lib/calendar-date";
import { fiscalYearForBs } from "@/lib/vat-qr";
import type { BillInput } from "@/lib/types";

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

export function parseBillInput(input: BillInput) {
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

  const taxableAmount = round2(Number(input.taxableAmount ?? 0));
  const vatAmount = round2(Number(input.vatAmount ?? 0));
  const totalAmount = round2(Number(input.totalAmount ?? 0));
  if (![taxableAmount, vatAmount, totalAmount].every(Number.isFinite)) throw new Error("Enter valid bill amounts.");
  if (taxableAmount < 0 || vatAmount < 0 || totalAmount < 0) {
    throw new Error("Amounts cannot be negative.");
  }

  const billDateBs = normalizeBsDate(input.billDateBs);
  const billDateAd = parseCalendarDate(input.billDateAd);
  if (input.billDateBs?.trim() && !billDateBs) throw new Error("Enter a valid BS bill date.");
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


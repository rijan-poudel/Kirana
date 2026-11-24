import { LEGACY_SHOP_PROFILE, type ShopProfile } from "@/lib/shop-profile";
import { formatDate, formatNPR, formatQuantity, round2 } from "@/lib/format";
import { asciiPhoneDigits } from "@/lib/phone-digits";
import { isMoneyIn, isMoneyOut, isSaleType } from "@/lib/transaction-types";
import type { CustomerOption, DeliveryLogData, HistoryEntry } from "@/lib/types";

/** Nepal country code prefix for wa.me deep links. */
const CC = "977";
const NEPAL_MOBILE = /^9[678]\d{8}$/;
const NEPAL_FIXED_LINE = /^[1-8]\d{7}$/;

/**
 * Preserve every recipient digit. Accept complete Nepal mobiles and an
 * already-country-coded fixed line; never infer an area code from a local line.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const formatted = asciiPhoneDigits(raw.trim());
  if (!/^\+?[0-9 ()-]+$/.test(formatted)) return null;
  const digits = formatted.replace(/[^0-9]/g, "");
  // Treat a bare 977 as country-coded. A ten-digit value starting that way
  // is ambiguous with a seven-digit local line missing its area code.
  if (formatted.startsWith("+") || digits.startsWith(CC)) {
    if (!digits.startsWith(CC)) return null;
    const national = digits.slice(CC.length);
    return NEPAL_MOBILE.test(national) || NEPAL_FIXED_LINE.test(national) ? digits : null;
  }
  // Preserve the supported leading-zero notation only for domestic mobiles.
  const national = digits.startsWith("0") ? digits.slice(1) : digits;
  return NEPAL_MOBILE.test(national) ? CC + national : null;
}

/** WhatsApp deep link with a pre-filled message (the user sends it themselves). */
export function whatsappLink(phoneRaw: string | null | undefined, text: string): string | null {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

/** Short nudge for the customer card menu — balance only, no full ledger. */
export function buildReminderText(customer: CustomerOption, lang: "ne" | "en" = "en", shop: ShopProfile = LEGACY_SHOP_PROFILE): string {
  if (lang === "ne") {
    return [
      `नमस्ते ${customer.name}ज्यू!`,
      "",
      `यो ${shop.name}बाट पठाएको विनम्र सम्झौता सन्देश हो।`,
      customer.currentBalance < 0
        ? `तपाईंको हाम्रो पसलमा अग्रिम (एडभान्स) रकम रहेको छ: ${formatNPR(-customer.currentBalance)}`
        : `तपाईंको उधारो खाता बाँकी हिसाब: ${formatNPR(customer.currentBalance)}`,
      customer.currentBalance < 0
        ? "काउन्टरमा आउँदा यो रकम फिर्ता लिन वा अर्को खरिदमा मिलाउन सक्नुहुन्छ।"
        : customer.currentBalance <= 0
          ? "तपाईंको खाता चुक्ता छ — धन्यवाद!"
          : "सहुलियत अनुसार भुक्तानी गरिदिनुहुन अनुरोध गर्दछौं। धन्यवाद!",
    ].join("\n");
  }

  return [
    `Namaste ${customer.name}!`,
    "",
    `This is a friendly reminder from ${shop.name}.`,
    customer.currentBalance < 0
      ? `You are holding advance credit with us of: ${formatNPR(-customer.currentBalance)}`
      : `Your khata (udharo) balance is: ${formatNPR(customer.currentBalance)}`,
    customer.currentBalance < 0
      ? "Ask at the counter whenever you would like this refunded."
      : customer.currentBalance <= 0
        ? "Your khata is clear — dhanyabad!"
        : "Please clear it when convenient. Dhanyabad!",
  ].join("\n");
}

/**
 * Plain-text khata statement — for WhatsApp, clipboard or printing. Reads like
 * the paper notebook the shop replaced: entries newest first, then totals.
 *
 * The entry list is display-capped, so when the caller passes lifetime totals
 * aggregated in the database they win — totalling a truncated list presented
 * wrong "Total billed / paid" figures for every customer with more history
 * than fits on the list.
 */
export function buildStatementText(
  customer: CustomerOption,
  entries: HistoryEntry[],
  totals?: { billed: number; paid: number; refunded: number },
  shop: ShopProfile = LEGACY_SHOP_PROFILE,
): string {
  const sales = entries.filter((e) => isSaleType(e.type));
  const billed = totals?.billed ?? round2(sales.reduce((sum, e) => sum + e.totalAmount, 0));
  // Everything the customer has actually handed over: cash at the counter plus
  // khata settlements. A bill's paidAmount also counts any advance spent on it,
  // so that part is backed out — they handed it over earlier, and it is already
  // reflected in the advance figure. A refund going back out is money leaving,
  // tracked on its own line and never netted into "paid".
  const paid =
    totals?.paid ??
    round2(
      sales.reduce((sum, e) => sum + (e.paidAmount - e.advanceApplied), 0) +
        entries.filter((e) => isMoneyIn(e.type)).reduce((sum, e) => sum + e.totalAmount, 0),
    );
  const refunded =
    totals?.refunded ?? round2(entries.filter((e) => isMoneyOut(e.type)).reduce((sum, e) => sum + e.totalAmount, 0));
  const outstanding = round2(Math.max(customer.currentBalance, 0));
  const advance = round2(Math.max(-customer.currentBalance, 0));

  const lines: string[] = [
    `${shop.name}${shop.address ? ` — ${shop.address}` : ""}`,
    `Khata statement: ${customer.name}`,
    customer.address ? `Ward/Area: ${customer.address}` : "",
    `As of ${formatDate(new Date())}`,
    "------------------------------",
  ].filter((l) => l !== "");

  if (entries.length === 0) {
    lines.push("No transactions on this khata yet.");
  }
  for (const entry of entries.slice(0, 30)) {
    const when = formatDate(entry.createdAt);
    if (isMoneyOut(entry.type)) {
      lines.push(`${when} — ADVANCE REFUNDED to customer ${formatNPR(entry.totalAmount)}`);
    } else if (isMoneyIn(entry.type)) {
      lines.push(`${when} — PAYMENT received ${formatNPR(entry.totalAmount)}`);
    } else {
      const items = entry.items
        .map((i) => `${formatQuantity(i.quantity)} ${i.unitName || i.baseUnit} ${i.productName}`.trim())
        .slice(0, 4)
        .join(", ");
      const due = round2(entry.totalAmount - entry.paidAmount);
      lines.push(
        `${when} — ${items} — bill ${formatNPR(entry.totalAmount)}, paid ${formatNPR(entry.paidAmount)}` +
          (due > 0 ? ` (due ${formatNPR(due)})` : ""),
      );
    }
  }
  if (entries.length > 30) {
    lines.push(`… and ${entries.length - 30} older entries (ask at the counter for the full history).`);
  }
  lines.push(
    "------------------------------",
    `Total billed: ${formatNPR(billed)}`,
    `Total paid: ${formatNPR(paid)}`,
    ...(refunded > 0 ? [`Total refunded: ${formatNPR(refunded)}`] : []),
    ...(advance > 0
      ? [`ADVANCE WITH YOU: ${formatNPR(advance)}`]
      : [`OUTSTANDING: ${formatNPR(outstanding)}`]),
    "",
    outgoingLine(outstanding, advance),
  );
  return lines.join("\n");
}

function outgoingLine(outstanding: number, advance: number): string {
  if (advance > 0) {
    return `This advance is yours — ask at the counter to have it refunded. Dhanyabad! 🙏`;
  }
  if (outstanding <= 0) return "Your khata is fully clear. Dhanyabad! 🙏";
  return "Please clear this balance when convenient. Dhanyabad! 🙏";
}

/**
 * Plain-text statement for a supplier / vendor ledger — for WhatsApp or clipboard.
 */
export function buildSupplierStatementText(
  supplier: { name: string; balance: number },
  purchases: { createdAt: Date | string; costTotal: number | null; supplierBillNo: string | null }[],
  payments: { createdAt: Date | string; amount: number; note: string | null }[],
  lifetimeBought?: number,
  lifetimePaid?: number,
  shop: ShopProfile = LEGACY_SHOP_PROFILE,
): string {
  const owed = round2(Math.max(supplier.balance, 0));
  const advance = round2(Math.max(-supplier.balance, 0));

  const lines: string[] = [
    `Namaste ${supplier.name}!`,
    `Purchase & Payment Ledger from ${shop.name}:`,
    "",
    owed > 0
      ? `Our current payable balance: ${formatNPR(owed)}`
      : advance > 0
        ? `Advance held with you: ${formatNPR(advance)}`
        : `Account is settled: ${formatNPR(0)}`,
  ];

  if (lifetimeBought != null || lifetimePaid != null) {
    lines.push(`Total purchases: ${formatNPR(lifetimeBought ?? 0)}`);
    lines.push(`Total paid to you: ${formatNPR(lifetimePaid ?? 0)}`);
  }

  lines.push("");
  lines.push("Recent transactions:");
  const combined = [
    ...purchases.slice(0, 5).map((p) => ({
      date: formatDate(p.createdAt),
      text: `[Purchase] ${p.supplierBillNo ? `Bill #${p.supplierBillNo}: ` : ""}${formatNPR(p.costTotal ?? 0)}`,
    })),
    ...payments.slice(0, 5).map((pm) => ({
      date: formatDate(pm.createdAt),
      text: `[Payment Paid] ${formatNPR(pm.amount)}${pm.note ? ` (${pm.note})` : ""}`,
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6);

  for (const c of combined) {
    lines.push(`• ${c.date}: ${c.text}`);
  }

  lines.push("");
  lines.push(`Dhanyabad — ${shop.name}`);
  return lines.join("\n");
}

/**
 * WhatsApp dispatch instruction text sent to the driver for home/B2B delivery.
 */
export function buildDeliveryDispatchText(log: DeliveryLogData, shop: ShopProfile = LEGACY_SHOP_PROFILE): string {
  const itemsText =
    log.items && log.items.length > 0
      ? log.items
          .map((i) => `• ${i.productName} (${formatQuantity(i.quantity)} ${i.unitName || i.productBaseUnit})`)
          .join("\n")
      : log.itemsSummary || "सामानहरू";

  return [
    `📦 *${shop.name} - ढुवानी आदेश*`,
    `चालक: ${log.driverName}${log.vehicleNumber ? ` (${log.vehicleNumber})` : ""}`,
    "------------------------------",
    `👤 *ग्राहक:* ${log.customerName || log.destinationClient}`,
    log.customerPhone ? `📞 *ग्राहक फोन:* ${log.customerPhone}` : "",
    `📍 *ठेगाना:* ${log.destinationClient || log.customerAddress || shop.address}`,
    "",
    "📋 *सामानहरूको विवरण:*",
    itemsText,
    "",
    log.totalValue > 0 ? `💰 *उठाउनुपर्ने रकम:* ${formatNPR(log.totalValue)}` : "💰 *रकम:* पहिले नै चुक्ता / खाता",
    log.deliveryNotes ? `📝 *कैफियत:* ${log.deliveryNotes}` : "",
    "------------------------------",
    "कृपया सामान सुरक्षित डेलिभर गरी हस्ताक्षर/पुष्टि लिनुहोला।",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/**
 * WhatsApp notification sent to the customer that their delivery is on the way.
 */
export function buildDeliveryCustomerNoticeText(log: DeliveryLogData, shop: ShopProfile = LEGACY_SHOP_PROFILE): string {
  return [
    `नमस्ते ${log.customerName || "ग्राहक महानुभाव"}!`,
    "",
    `तपाईंको ${shop.name} बाट अर्डर ढुवानीको लागि निस्किएको छ।`,
    `🚚 चालक: ${log.driverName}${log.driverPhone ? ` (${log.driverPhone})` : ""}`,
    log.totalValue > 0 ? `💰 डेलिभरीमा तिर्नुपर्ने रकम: ${formatNPR(log.totalValue)}` : "",
    "",
    "चालक छिट्टै तपाईंको ठेगानामा पुग्दै हुनुहुन्छ। धन्यवाद!",
  ]
    .filter((line) => line !== "")
    .join("\n");
}


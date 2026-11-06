import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { catalogSellingRate, packUse, sellingUnits } from "@/lib/selling-units";
import { round2 } from "@/lib/format";
import { minimumLineContribution, minimumLineRevenue } from "@/lib/pricing-policy";
import {
  DEFAULT_PRICING_SETTINGS, PRICING_SETTINGS_KEY, RULE_LABELS,
  type PricingQuote, type PricingRuleKind, type PricingSettings, type QuoteLineInput,
} from "@/lib/pricing-types";

export const PREDICTOR_VERSION = "purchase-history-v1";

type Product = {
  id: string;
  name: string;
  costPrice: number;
  retailPrice: number;
  wholesalePrice: number;
  stockQuantity: number;
  baseUnit: string;
  units: import("@/lib/types").ProductUnitData[];
};

const priority: PricingRuleKind[] = ["agreement", "customer", "category", "quantity", "retail"];
const shopDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kathmandu" });

export class PricingChangedError extends Error {}

export async function readPricingSettings(tx: Prisma.TransactionClient): Promise<PricingSettings> {
  const row = await tx.appSetting.findUnique({ where: { key: PRICING_SETTINGS_KEY } });
  return row ? JSON.parse(row.value) as PricingSettings : DEFAULT_PRICING_SETTINGS;
}

export function priceLine(product: Product, item: QuoteLineInput, type: "RETAIL" | "WHOLESALE") {
  const requested = item.unitName?.trim().toLowerCase();
  const unit = sellingUnits(product, type === "WHOLESALE" ? "wholesale" : "retail")
    .find((entry) => entry.name.toLowerCase() === (requested || product.baseUnit.toLowerCase()));
  if (!unit) throw new Error(`${product.name} is not sold in that unit in this mode.`);
  if (packUse(unit) !== null && !Number.isSafeInteger(item.quantity)) {
    throw new Error(`Enter a whole number of ${unit.name} packs for ${product.name}.`);
  }
  const baseQuantity = round2(item.quantity * unit.factor);
  if (!Number.isFinite(baseQuantity) || baseQuantity <= 0) {
    throw new Error(`Enter a valid quantity for ${product.name}.`);
  }
  return { product, quantity: item.quantity, unitName: unit.name, factor: unit.factor, baseQuantity };
}

type PricedLine = ReturnType<typeof priceLine>;

export async function quotePrices(
  tx: Prisma.TransactionClient,
  settings: PricingSettings,
  lines: PricedLine[],
  customerId: string | null,
  type: "RETAIL" | "WHOLESALE",
  vat: boolean,
): Promise<PricingQuote[]> {
  const today = shopDate.format(new Date());
  const category = settings.assignments[customerId ?? "walk-in"];
  const totals = new Map<string, number>();
  for (const { product, baseQuantity } of lines) {
    totals.set(product.id, round2((totals.get(product.id) ?? 0) + baseQuantity));
  }

  const history = new Map<string, { quantity: number; rate: number }[]>();
  const firstVisit = customerId && (settings.policy.introductoryDiscountPercent ?? 0) > 0
    ? !await tx.transaction.findFirst({
      where: { customerId, type: { in: ["RETAIL", "WHOLESALE"] } },
      select: { id: true },
    })
    : false;
  if (customerId && totals.size > 0) {
    const purchases = await tx.$queryRaw<{ productId: string; quantity: number; rate: number }[]>`
      WITH recent_sales AS (
        SELECT i."productId",
               SUM(i."quantity") AS quantity,
               SUM(i."subtotal" * t."totalAmount" / (t."totalAmount" + t."discountAmount")) / SUM(i."quantity") AS rate,
               ROW_NUMBER() OVER (PARTITION BY i."productId" ORDER BY t."createdAt" DESC, t."id" DESC) AS recency
        FROM "Transaction" t
        JOIN "TransactionItem" i ON i."transactionId" = t."id"
        WHERE t."customerId" = ${customerId}
          AND t."type" IN ('RETAIL', 'WHOLESALE')
          AND t."createdAt" >= ${new Date(Date.now() - 180 * 86400000)}
          AND t."totalAmount" + t."discountAmount" > 0
          AND i."quantity" > 0
          AND i."productId" IN (${Prisma.join([...totals.keys()])})
          AND NOT EXISTS (SELECT 1 FROM "ReturnRecord" r WHERE r."transactionId" = t."id")
        GROUP BY i."productId", t."id"
      )
      SELECT "productId", quantity, rate FROM recent_sales
      WHERE recency <= 12
      ORDER BY "productId", recency
    `;
    for (const purchase of purchases) {
      const entries = history.get(purchase.productId) ?? [];
      entries.push({ quantity: purchase.quantity, rate: purchase.rate });
      history.set(purchase.productId, entries);
    }
  }

  return lines.map(({ product, factor, baseQuantity, quantity, unitName }) => {
    const totalQuantity = totals.get(product.id) ?? baseQuantity;
    const rule = settings.rules.filter((candidate) =>
      candidate.productId === product.id &&
      (!candidate.startsOn || candidate.startsOn <= today) &&
      (!candidate.endsOn || candidate.endsOn >= today) &&
      candidate.minimumQuantity <= totalQuantity &&
      (candidate.maximumQuantity === null || totalQuantity <= candidate.maximumQuantity) &&
      (candidate.kind !== "retail" || type === "RETAIL") &&
      (candidate.kind !== "category" || candidate.targetId === category) &&
      (!["agreement", "customer"].includes(candidate.kind) || candidate.targetId === customerId)
    ).sort((a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind) ||
      b.minimumQuantity - a.minimumQuantity || (b.startsOn ?? "").localeCompare(a.startsOn ?? "") ||
      a.id.localeCompare(b.id))[0];

    const normalRate = rule
      ? round2(rule.price * factor)
      : catalogSellingRate(product, unitName, type === "WHOLESALE" ? "wholesale" : "retail");
    const source = rule ? RULE_LABELS[rule.kind] : type === "WHOLESALE" ? "Catalog wholesale" : "Catalog retail";
    const variableCost = settings.saleCosts[product.id] ?? 0;
    const required = product.costPrice > 0
      ? minimumLineRevenue(product.costPrice, variableCost, baseQuantity, settings.policy, vat)
      : null;
    const floorRate = required === null ? null : required.toDecimalPlaces(2, Prisma.Decimal.ROUND_UP)
      .times(factor).div(baseQuantity).times(100).ceil().div(100).toNumber();
    const issue = required === null
      ? "Record a cost price before selling this item."
      : required.gt(round2(normalRate / factor * baseQuantity))
        ? `${source} is below the current minimum.`
        : null;

    const similar = (history.get(product.id) ?? []).filter((purchase) =>
      purchase.quantity >= totalQuantity * 0.75 && purchase.quantity <= totalQuantity * 1.25
    ).slice(0, 5);
    // The median of recent comparable paid prices is a conservative candidate.
    // Agreements and individual rules already express a negotiated price.
    const rates = similar.map((purchase) => purchase.rate).sort((a, b) => a - b);
    const baseline = rates.length >= 2
      ? rates[Math.floor(rates.length / 2)] * factor
      : firstVisit ? normalRate * (1 - (settings.policy.introductoryDiscountPercent ?? 0) / 100) : null;
    const candidate = baseline !== null && floorRate !== null && !issue &&
      rule?.kind !== "agreement" && rule?.kind !== "customer"
      ? Math.max(floorRate, round2(baseline))
      : null;
    const suggestedRate = candidate !== null && candidate < normalRate ? candidate : null;
    const suggestionBasis = suggestedRate === null ? null : rates.length >= 2 ? "Recent purchases" : "First-visit offer";
    const snapshot = {
      normalRate, suggestedRate, floorRate, source, issue, factor, baseQuantity, suggestionBasis, vat,
      minimumSubtotal: required?.toNumber() ?? null,
      minimumContribution: required
        ? minimumLineContribution(product.costPrice, variableCost, baseQuantity, settings.policy).toNumber() : null,
      saleFeePercent: settings.policy.saleFeePercent,
    };
    const token = createHash("sha256").update(JSON.stringify([
      PREDICTOR_VERSION, customerId, type, vat, product.id, unitName, quantity, totalQuantity,
      product.costPrice, settings.policy, settings.saleCosts[product.id], rule?.id, snapshot,
    ])).digest("hex");
    return { ...snapshot, token };
  });
}

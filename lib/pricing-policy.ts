import { Prisma } from "@prisma/client";
import { round2 } from "@/lib/format";
import { DEFAULT_PRICING_SETTINGS, type PricingPolicy, type PricingSettings } from "@/lib/pricing-types";

type SaleLine = {
  productId: string;
  baseQuantity: number;
  subtotal: number;
};

export function minimumLineContribution(cost: number, variableCost: number, quantity: number, policy: PricingPolicy) {
  return new Prisma.Decimal(cost).plus(variableCost).plus(policy.minimumProfit).times(quantity);
}

export function minimumLineRevenue(
  cost: number,
  variableCost: number,
  quantity: number,
  policy: PricingPolicy,
  vat: boolean,
) {
  const taxMultiplier = vat ? 1.13 : 1;
  const retained = new Prisma.Decimal(1).minus(new Prisma.Decimal(policy.saleFeePercent).times(taxMultiplier).div(100));
  return minimumLineContribution(cost, variableCost, quantity, policy).times(taxMultiplier).div(retained);
}

export function assertSaleMeetsCostFloor(
  lines: readonly SaleLine[],
  products: ReadonlyMap<string, { name: string; costPrice: number }>,
  grossTotal: number,
  netTotal: number,
  settings: PricingSettings = DEFAULT_PRICING_SETTINGS,
  vat = false,
) {
  if (!Number.isFinite(grossTotal) || !Number.isFinite(netTotal)) {
    throw new Error("Enter a smaller quantity, rate or discount.");
  }

  // The ledger rounds VAT at the bill level. Use the booked taxable
  // amount when it is smaller than the unrounded amount used by quotes.
  const bookedTaxable = new Prisma.Decimal(vat ? round2(netTotal / 1.13) : netTotal);
  const retainedRevenue = bookedTaxable.minus(new Prisma.Decimal(netTotal).times(settings.policy.saleFeePercent).div(100));

  for (const line of lines) {
    const product = products.get(line.productId);
    if (!product || !Number.isFinite(product.costPrice) || product.costPrice <= 0) {
      throw new Error(`Record a cost price for ${product?.name ?? "this product"} before selling it.`);
    }
    if (!Number.isFinite(line.baseQuantity) || line.baseQuantity <= 0 || !Number.isFinite(line.subtotal)) {
      throw new Error(`Enter a valid quantity and rate for ${product.name}.`);
    }

    const variableCost = settings.saleCosts[line.productId] ?? 0;
    const floor = minimumLineRevenue(product.costPrice, variableCost, line.baseQuantity, settings.policy, vat);
    const subtotal = new Prisma.Decimal(line.subtotal);
    const minimum = variableCost || vat || settings.policy.minimumProfit || settings.policy.saleFeePercent
      ? "the required minimum"
      : "cost";
    if (subtotal.lt(floor)) {
      throw new Error(`The selling price for ${product.name} is below ${minimum}. Increase the rate to continue.`);
    }
    // Compare the proportional discount without rounding fractional paisa.
    if (subtotal.times(netTotal).lt(floor.times(grossTotal))) {
      throw new Error(`The bill discount would leave ${product.name} below ${minimum}. Reduce the discount or review the rate.`);
    }
    const contributionNeeded = minimumLineContribution(product.costPrice, variableCost, line.baseQuantity, settings.policy);
    if (vat && subtotal.times(retainedRevenue).lt(contributionNeeded.times(grossTotal))) {
      throw new Error(`After VAT and fees, ${product.name} would be below ${minimum}. Review the rate or discount.`);
    }
  }
}

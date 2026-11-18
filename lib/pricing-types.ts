export const PRICING_SETTINGS_KEY = "pricing";

export type PricingPolicy = {
  minimumProfit: number;
  saleFeePercent: number;
  introductoryDiscountPercent?: number;
};

export type PricingRuleKind = "agreement" | "customer" | "category" | "quantity" | "retail";

export type PricingRule = {
  id: string;
  kind: PricingRuleKind;
  productId: string;
  targetId: string;
  price: number;
  minimumQuantity: number;
  maximumQuantity: number | null;
  startsOn: string | null;
  endsOn: string | null;
  createdBy: string;
};

export type PricingSettings = {
  policy: PricingPolicy;
  categories: { id: string; name: string }[];
  assignments: Record<string, string>;
  saleCosts: Record<string, number>;
  rules: PricingRule[];
};

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  policy: { minimumProfit: 0, saleFeePercent: 0 },
  categories: [],
  assignments: {},
  saleCosts: {},
  rules: [],
};

export const RULE_LABELS: Record<PricingRuleKind, string> = {
  agreement: "Customer agreement",
  customer: "Customer rule",
  category: "Category price",
  quantity: "Quantity tier",
  retail: "Standard selling price",
};

export type QuoteLineInput = { productId: string; quantity: number; unitName?: string };
export type PriceChoice = "standard" | "suggested" | "manual";

export type PricingQuote = {
  token: string;
  normalRate: number;
  suggestedRate: number | null;
  suggestionBasis: string | null;
  floorRate: number | null;
  minimumSubtotal: number | null;
  minimumContribution: number | null;
  vat: boolean;
  saleFeePercent: number;
  source: string;
  issue: string | null;
  factor: number;
  baseQuantity: number;
};

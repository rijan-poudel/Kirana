import type { CartLine } from "@/hooks/use-cart";
import type { PricingQuote } from "@/lib/pricing-types";

/** Keep the last displayed price while refreshing, without treating it as a
 * current quote. Checkout still requires the newly verified cart response. */
export function displayCartPrice(line: CartLine, quote: PricingQuote | undefined,
  previous: PricingQuote | undefined, catalogRate: number): CartLine {
  const selection = line.priceSelection ?? (line.rate !== catalogRate ? { kind: "manual" } : { kind: "standard" });
  const displayed = quote ?? previous;
  if (selection.kind === "manual" || !displayed) {
    return { ...line, quote, displayQuote: displayed, priceSelection: selection, suggestionExpired: false };
  }
  if (selection.kind === "suggested" && selection.token === displayed.token && displayed.suggestedRate !== null) {
    return { ...line, rate: displayed.suggestedRate, quote, displayQuote: displayed, priceSelection: selection, suggestionExpired: false };
  }
  return {
    ...line, rate: displayed.normalRate, quote, displayQuote: displayed,
    suggestionExpired: selection.kind === "suggested",
    priceSelection: { kind: "standard" },
  };
}

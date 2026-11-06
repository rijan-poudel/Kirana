"use client";

import { useEffect, useState } from "react";
import { getCartPrices } from "@/actions/shop-actions";
import type { PriceMode, ProductCardData } from "@/lib/types";
import type { PricingQuote } from "@/lib/pricing-types";
import { cartLineTotal, defaultRate, type CartLine } from "@/hooks/use-cart";
import { round2 } from "@/lib/format";

export function useCartPricing(
  cart: CartLine[], products: ProductCardData[], customerId: string | null, mode: PriceMode, vat: boolean,
) {
  const [revision, setRevision] = useState(0);
  const input = JSON.stringify({
    items: cart.map(({ productId, quantity, unitName }) => ({ productId, quantity, unitName })),
    customerId, type: mode === "wholesale" ? "WHOLESALE" : "RETAIL", vat,
  });
  const key = `${revision}:${input}`;
  const [result, setResult] = useState<{ key: string; quotes?: PricingQuote[]; error?: string }>();
  const hasItems = cart.length > 0;

  useEffect(() => {
    if (!hasItems) return;
    let active = true;
    const timeout = setTimeout(() => {
      getCartPrices(JSON.parse(input)).then((response) => {
        if (!active) return;
        setResult(response.ok ? { key, quotes: response.data } : { key, error: response.error });
      }).catch(() => {
        if (active) setResult({ key, error: "Could not check prices. Try again." });
      });
    }, 100);
    return () => { active = false; clearTimeout(timeout); };
  }, [input, key, hasItems]);

  const current = result?.key === key ? result : undefined;
  const lines = cart.map((line, index): CartLine => {
    const quote = current?.quotes?.[index];
    const product = products.find((entry) => entry.id === line.productId);
    // Existing drafts predate the explicit selection flag. Keep a custom rate.
    const catalogRate = product ? defaultRate(product, line.unitName, mode) : line.rate;
    const priceSelection = line.priceSelection ?? (line.rate !== catalogRate ? { kind: "manual" } : { kind: "standard" });
    if (!quote || priceSelection.kind === "manual") return { ...line, quote, priceSelection, suggestionExpired: false };
    if (priceSelection.kind === "suggested" && priceSelection.token === quote.token && quote.suggestedRate !== null) {
      return { ...line, rate: quote.suggestedRate, quote, priceSelection, suggestionExpired: false };
    }
    return {
      ...line, rate: quote.normalRate, quote,
      suggestionExpired: priceSelection.kind === "suggested",
      priceSelection: { kind: "standard" },
    };
  });

  return {
    lines,
    subtotal: round2(lines.reduce((sum, line) => sum + cartLineTotal(line), 0)),
    error: current?.error,
    ready: !hasItems || !!current?.quotes,
    refresh: () => setRevision((value) => value + 1),
  };
}

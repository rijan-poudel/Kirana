"use client";

import { useEffect, useMemo, useState } from "react";
import { getCartPrices } from "@/actions/shop-actions";
import type { PriceMode, ProductCardData } from "@/lib/types";
import type { PricingQuote } from "@/lib/pricing-types";
import { cartLineTotal, defaultRate, type CartLine } from "@/hooks/use-cart";
import { displayCartPrice } from "@/lib/cart-price-display";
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
  const [result, setResult] = useState<{ key: string; input: Parameters<typeof getCartPrices>[0]; quotes?: PricingQuote[]; error?: string }>();
  const hasItems = cart.length > 0;

  useEffect(() => {
    if (!hasItems) {
      setResult(undefined);
      return;
    }
    let active = true;
    const timeout = setTimeout(() => {
      const request: Parameters<typeof getCartPrices>[0] = JSON.parse(input);
      getCartPrices(request).then((response) => {
        if (!active) return;
        setResult(response.ok ? { key, input: request, quotes: response.data } : { key, input: request, error: response.error });
      }).catch(() => {
        if (active) setResult({ key, input: request, error: "Could not check prices. Try again." });
      });
    }, 100);
    return () => { active = false; clearTimeout(timeout); };
  }, [input, key, hasItems]);

  const current = result?.key === key ? result : undefined;
  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const previousQuotes = useMemo(() => {
    const quotes = new Map<string, PricingQuote>();
    if (!result?.quotes || result.input.customerId !== customerId || result.input.vat !== vat ||
        result.input.type !== (mode === "wholesale" ? "WHOLESALE" : "RETAIL")) return quotes;
    result.input.items.forEach((item, index) => {
      const quote = result.quotes?.[index];
      if (quote) quotes.set(JSON.stringify([item.productId, item.unitName]), quote);
    });
    return quotes;
  }, [result, customerId, mode, vat]);
  const lines = cart.map((line, index): CartLine => {
    const quote = current?.quotes?.[index];
    const product = productsById.get(line.productId);
    const catalogRate = product ? defaultRate(product, line.unitName, mode) : line.rate;
    return displayCartPrice(line, quote,
      previousQuotes.get(JSON.stringify([line.productId, line.unitName])), catalogRate);
  });

  return {
    lines,
    subtotal: round2(lines.reduce((sum, line) => sum + cartLineTotal(line), 0)),
    error: current?.error,
    ready: !hasItems || !!current?.quotes,
    refresh: () => setRevision((value) => value + 1),
  };
}

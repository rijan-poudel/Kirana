type CostedSale = {
  unitemizedCost: number | null;
  items: readonly {
    quantity: number;
    costAtSale: number | null;
    product: { costPrice: number };
  }[];
};

export function saleCost(sale: CostedSale): number | null {
  if (sale.items.length === 0) return sale.unitemizedCost;
  let total = 0;
  for (const item of sale.items) {
    const unitCost = item.costAtSale ?? item.product.costPrice;
    if (unitCost <= 0) return null;
    total += item.quantity * unitCost;
  }
  return total;
}

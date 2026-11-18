# Wholesale shop workflow

The shop has one sales flow and one selling price for each recorded pack. There is no retail switch. Small sales handled outside the app are outside these books; reports describe recorded sales, rather than every sale made in the shop.

## Set up products

Choose the smallest pack you want to record: packet, box, carton, bag, sack, bundle, tray or drum. For example, a KitKat packet can be one stock unit, a box can contain 12 packets, and a carton can contain 288 packets. Individual chocolates do not need a product or a sale entry.

Add larger pack sizes using the number of stock units they contain. Give a larger pack its own total selling price, or let the app calculate it from the stock-unit price. Products can be linked to a supplier in the product editor; receiving a supplier purchase also updates that link. Supplier product links and the Stock supplier filter make these products easy to find.

## Record incoming supplier bills

Choose **Record purchase** from Sales or Stock, or **Record purchase** from Purchases. Select or create the supplier, enter the bill number and date, add the products and quantities, and enter each line's total cost including VAT and allocated bill charges. Enter how much was paid now; the remainder increases the supplier balance.

Choose whether the invoice lists costs per buying pack or as line totals. Add or update the selling price for the pack you sell. Leave it blank for existing products to keep their current price. A below-cost notice compares the selling price with the cost on this invoice.

Saving records the purchase bill, stock movements, product supplier, stock cost, supplier payment and outstanding balance together. Item costs must match an entered invoice total. Repeating a saved request does not receive stock or pay the supplier again. A second receipt against the same supplier bill is refused.

Under **Purchase totals & photo storage**, the **File bill only** action preserves a document without changing stock. It is useful for bills already entered elsewhere; it is not a substitute for recording received goods.

## Reorder from suppliers

Reorder groups use the supplier linked to each product, including products that have never had a purchase receipt. Review orders in buying packs such as cartons or boxes. Suggestions round up to full packs, and the review shows the equivalent stock quantity. Recording an order leaves stock unchanged until goods arrive.

Choose **Receive invoice** on a supplier order to open its outstanding products. Enter the quantities and costs for items that arrived and leave the other rows blank. Saving the invoice updates the order, stock and supplier balance together. Partial receipts use the original pack size even if the product is edited later.

Bulk product entry includes the smallest recorded stock pack on each row. Cost and selling prices are labelled with their pack, and opening quantities must contain full packs. Larger packs can be added alongside the stock pack.

## Record outgoing sales

Add full packets, boxes or cartons to a bill. Recorded sales reduce the same stock and update customer credit where applicable. Deliveries use the same selling units. Choose a packet, box or carton on each delivery line; the price updates to that pack, and the form checks whole-pack quantities against available stock. Individual pieces and fractional pack sales are unavailable. Existing weight-based commodity products retain their stock denomination and supported bulk quantities.

Customer returns use the recorded selling packs too. The return form converts a full returned pack back to the stored stock quantity and refunds the price actually paid, including any original bill discount. Historical weight-based returns remain supported.

Use stock counts or adjustments for physical differences caused by unrecorded activity. The app cannot infer those differences from small sales that are handled outside it.

Stock values and stock-count differences use the selling price of the recorded packs, including items priced only by a carton. Stock cards show purchase cost for the same pack as the selling price. Barcode labels use this pack and price; a real product barcode and a configured selling pack are required before printing. Scanning that barcode into a stock count adds one of the same packs, converted to the stored stock unit.

A bill previously filed without stock must still match its item costs when the goods are received.

## Existing books and upgrade

No existing quantities, sales or purchase history are reset. The migrations add saved supplier-order pack sizes and an optional product supplier link and fills it from the latest known supplier receipt. Existing products counted in pieces can be sold only through a configured full pack; add a selling pack in Stock when needed. Stock units with existing history cannot be silently changed to another denomination.

Desktop startup applies the versioned migration using the existing snapshot and rollback workflow. Source-based installations must apply the migration before serving the updated app. Legacy price and transaction fields remain in storage for compatibility with existing books and backups; new sales always use the single shop flow.

## Verification

- `npm run typecheck`
- `npm run build`
- `npm test` (includes the disposable wholesale workflow database)
- `npx playwright test tests/wholesale-workflow.spec.ts tests/wholesale-operations.spec.ts tests/bulk-entry-layout.spec.ts tests/design-consistency.spec.ts`

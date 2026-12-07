import type { PriceChoice } from "@/lib/pricing-types";
/**
 * Shared types used by both server actions and client components.
 */

/** Why an action refused. `LOCKED` means the owner PIN is on and this browser
 *  isn't unlocked — the client answers that with a PIN prompt and a retry
 *  instead of an error toast. */
export type ActionErrorCode = "LOCKED" | "SALE_VOIDED" | "SALE_UNCERTAIN" | "RETURN_REFUSED" | "PRICING_CHANGED" | "STOCK_MOVEMENT_REFUSED" | "STOCK_MOVEMENT_UNCERTAIN" | "STOCK_COUNT_REFUSED" | "STOCK_COUNT_UNCERTAIN";

/** Standard envelope returned by every server action. */
export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: ActionErrorCode };

/** Pricing mode for the billing screen. */
export type PriceMode = "retail" | "wholesale";

/** Who a product is sold to: walk-in retail, wholesale buyers, or both. */
export type SellAs = "RETAIL" | "WHOLESALE" | "BOTH";

/** A sellable pack size defined on a product ("Carton" ×30 pcs, "gram" ×0.001 kg…). */
export type ProductUnitData = { id: string; name: string; factor: number; wholesaleOnly?: boolean; wholesalePrice?: number | null; usage?: string | null; retailPrice?: number | null };

/** Product fields the billing / inventory screens work with. */
export type ProductCardData = {
  archivedAt?: string | null;
  supplierId?: string | null;
  supplierName?: string | null;
  id: string;
  name: string;
  category: string;
  barcode: string | null;
  retailPrice: number;
  wholesalePrice: number;
  costPrice: number; // purchase cost per base unit
  sellAs: SellAs;
  stockQuantity: number; // in base units
  baseUnit: string;
  lowStockAt: number;
  manufacturingDate: string | null; // ISO date, batch manufactured
  expiryDate: string | null; // ISO date, batch expires
  units: ProductUnitData[];
  imageUrl?: string | null;
};

/** Customer fields used across khata / billing screens. */
export type CustomerOption = {
  pan?: string | null;
  id: string;
  name: string;
  phone: string | null;
  address: string;
  currentBalance: number;
  creditLimit?: number | null;
  isFavorite: boolean;
};

export type ProductUnitInput = Omit<ProductUnitData, "id">;

export type ProductInput = {
  /** Explicit stock-only registration; selling prices may be supplied later. */
  inventoryOnly?: boolean;
  supplierId?: string | null;
  name: string;
  category: string;
  barcode: string;
  retailPrice: number;
  wholesalePrice: number;
  costPrice: number; // purchase cost per base unit
  sellAs: SellAs;
  baseUnit: string;
  lowStockAt: number;
  openingStock: number; // create only; logged as an OPENING stock move
  manufacturingDate?: string | null; // ISO date, optional
  expiryDate?: string | null; // ISO date, optional
  units: ProductUnitInput[];
  imageUrl?: string | null;
};

export type ReturnLineInput = {
  productId: string;
  quantity: number;
  unitPrice: number;
  restock?: boolean;
};

export type ProcessReturnInput = {
  operationId?: string;
  transactionId?: string | null;
  customerId?: string | null;
  items: ReturnLineInput[];
  refundMethod: "CASH" | "KHATA" | "FONEPAY" | "ESEWA" | "KHALTI" | "CARD" | "BANK";
  reason?: string | null;
};

export type CustomerInput = {
  pan?: string;
  name: string;
  phone: string;
  address: string;
  creditLimit?: number | null;
};

export type CheckoutLineInput = {
  productId: string;
  quantity: number; // in the chosen unit
  unitName?: string; // omit = product base unit
  /** Per base unit, in rupees. Omit to charge the product's current retail/wholesale price. */
  unitPrice?: number;
  pricing?: { token: string; choice: PriceChoice; reason?: string };
};

/** Bhaansi choice applied to a whole bill. `value` is rupees (flat) or a percent. */
export type BillDiscount = { type: "flat" | "percent"; value: number; note?: string | null };

/** Counter-side quick discount state (none until the cashier opens the drawer). */
export type CartDiscountState = { type: "none" | "flat" | "percent"; value: number; note?: string };

export type SplitPaymentMethod =
  | "CASH"
  | "FONEPAY"
  | "ESEWA"
  | "KHALTI"
  | "CARD"
  | "BANK"
  | "UDHARO";

export type SplitPaymentLine = {
  method: SplitPaymentMethod;
  amount: number;
  reference?: string | null;
};

export type CheckoutInput = {
  attemptId?: string;
  type: "RETAIL" | "WHOLESALE";
  customerId: string | null;
  newCustomer: { name: string; phone: string; address: string } | null;
  items: CheckoutLineInput[];
  paidAmount: number;
  discount?: BillDiscount | null;
  /** Issued as a tax invoice. The bill number itself is assigned by the server. */
  isPanBill?: boolean;
  /** Optional split tender payment breakdown */
  payments?: SplitPaymentLine[];
  /** Optional owner PIN provided to override customer credit limit if reached */
  creditOverridePin?: string | null;
  /** Optional operator / cashier name who rang up the bill */
  operatorName?: string | null;
};

export type CheckoutLineResult = {
  productId: string;
  name: string;
  quantity: number; // as entered
  unitName: string; // as billed
  baseQuantity: number; // in base units
  baseUnit: string;
  unitPrice: number; // per base unit
  subtotal: number;
};

export type EditTransactionInput = {
  transactionId: string;
  items: CheckoutLineInput[];
  customerId: string | null;
  discount: BillDiscount | null;
};

export type CheckoutResult = {
  transactionId: string;
  createdAt?: string;
  billNumber: string | null; // automatic, unique
  isPanBill: boolean;
  taxableAmount?: number;
  vatAmount?: number;
  operatorName?: string | null;
  type: string;
  grossTotal: number; // before any discount
  discountAmount: number; // bhaansi taken off, in rupees
  discountNote: string | null;
  totalAmount: number; // net of discount — what actually gets paid/keditised
  paidAmount: number; // cash received at the counter
  advanceApplied: number; // part of the bill settled from the customer's existing advance
  dueAmount: number;
  paymentStatus: string;
  payments?: SplitPaymentLine[];
  lines: CheckoutLineResult[];
};

export type HistoryEntry = {
  id: string;
  type: string;
  totalAmount: number;
  discountAmount: number;
  discountNote: string | null;
  paidAmount: number;
  advanceApplied: number; // part of paidAmount that was the customer's own advance
  paymentStatus: string;
  createdAt: string;
  items: {
    productName: string;
    quantity: number; // base units
    unitName: string; // billed unit ("" = base)
    baseUnit: string;
    unitPrice: number;
    subtotal: number;
  }[];
};

/** Lifetime money totals for one customer, aggregated in the database — the
 *  entry list is capped for display, these figures (and the visit count) are not. */
export type CustomerHistoryTotals = { billed: number; paid: number; refunded: number; visits: number };
export type CustomerHistoryData = { entries: HistoryEntry[]; totals: CustomerHistoryTotals };

/** Stock-ledger adjustment, entered in a product unit (COUNT = absolute base-unit stock).
 * `costTotal` is only used on PURCHASE — the rupees paid for the lot, which updates the
 * product's cost price (weighted average per base unit). */
export type StockAdjustInput = {
  productId: string;
  mode: "PURCHASE" | "DAMAGE" | "RETURN" | "ADJUST" | "COUNT";
  quantity: number;
  unitName?: string;
  note?: string;
  costTotal?: number;
  landedCost?: number; // transport and other receiving costs for this lot
  manufacturingDate?: string | null; // batch dates, applied on PURCHASE
  expiryDate?: string | null; // batch dates, applied on PURCHASE
  supplierId?: string | null; // vendors we buy from, applied on PURCHASE
  supplierBillNo?: string | null; // the vendor's own bill number for this lot
  purchasePayment?: "CREDIT" | "PAID";
  orderReceipt?: { lineId: string; id: string };
  operationId?: string;
};

/** One line of the batch "Receive stock" flow. Existing products are matched by
 * `productId`; otherwise a brand-new product is created from the typed name.
 * Received quantity + optional per-line cost; batch dates are applied to every line. */
export type ReceiveStockLineInput = {
  name: string;
  productId?: string | null;
  category?: string;
  retailPrice?: number; // legacy new-product price
  sellingPrice?: number;
  sellingUnitName?: string;
  sellingUnitFactor?: number;
  quantity: number;
  unitName?: string;
  costTotal?: number;
  landedCost?: number;
  buyingPackSize?: number; // for a new product bought in a larger pack
  baseUnit?: string; // for new products
};

export type StockMoveData = {
  id: string;
  productName: string;
  baseUnit: string;
  delta: number; // in base units
  reason: string;
  note: string | null;
  unitName: string | null;
  quantity: number | null; // as entered, in unitName
  supplierName: string | null; // set on PURCHASE rows bought from a supplier
  purchaseBillId?: string | null;
  supplierBillNo: string | null;
  costTotal?: number | null;
  createdAt: string;
};

export type DeliveryLogData = {
  id: string;
  driverName: string;
  driverPhone: string | null;
  vehicleNumber: string | null;
  destinationClient: string;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  customerBalance: number;
  scheduledAt: string | null;
  startedAt: string | null;
  deliveredAt: string | null;
  itemsSummary: string;
  totalValue: number;
  status: string;
  proofOfDelivery: string | null;
  deliveryNotes: string | null;
  settlementNotes: string | null;
  createdAt: string;
  updatedAt: string;
  items: DeliveryItemData[];
};

export type DeliveryItemData = {
  id: string;
  deliveryLogId: string;
  productId: string;
  productName: string;
  productBaseUnit: string;
  quantity: number;
  unitName: string;
  unitPrice: number;
  subtotal: number;
};

export type DeliveryInput = {
  operationId?: string;
  driverName: string;
  driverPhone?: string | null;
  vehicleNumber?: string | null;
  destinationClient: string;
  customerId?: string | null;
  scheduledAt?: string | null; // ISO string
  itemsSummary: string;
  totalValue: number;
  items: DeliveryItemInput[];
};

export type DeliveryItemInput = {
  productId: string;
  quantity: number; // in the selected unit
  unitName: string;
  unitPrice: number; // price per selected unit
};

export type BackupInfo = {
  filename: string;
  sizeBytes: number;
  createdAt: string;
};

/* ------------------------------------------------------------------ */
/* Suppliers (payables — what the shop owes its vendors)                */
/* ------------------------------------------------------------------ */

/** A vendor the shop buys stock from, as shown on the Suppliers screen. */
export type SupplierData = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  balance: number; // still owed to this supplier
  totalBought: number; // lifetime cost of purchases recorded against them
  lastPurchaseAt: string | null;
  createdAt: string;
};

/** Lightweight supplier record for the picker inside "Receive stock". */
export type SupplierOption = {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
};

export type SupplierInput = {
  name: string;
  phone?: string | null;
  address?: string | null;
};

/** One stock lot received from a supplier, shown in that supplier's history. */
export type SupplierPurchaseData = {
  id: string;
  productName: string;
  baseUnit: string;
  quantity: number | null; // as entered, in unitName
  unitName: string | null;
  delta: number; // base units added
  costTotal: number | null; // what this line cost, if recorded
  supplierBillNo: string | null;
  note: string | null;
  createdAt: string;
};

/** A cash payment made to a supplier to settle what the shop owes. */
export type SupplierPaymentData = {
  id: string;
  amount: number;
  note: string | null;
  createdAt: string;
};

/** Everything the Suppliers screen needs for one supplier's detail dialog. */
export type SupplierDetailData = {
  supplier: SupplierData;
  purchases: SupplierPurchaseData[];
  payments: SupplierPaymentData[];
  lifetimeBought: number;
  lifetimePaid: number;
};

/** A received (purchase) bill on the Bills screen. */
export type BillData = {
  id: string;
  vendorName: string;
  vendorPan: string | null;
  billNumber: string; // our automatic reference, unique across all bills
  vendorBillNo: string | null; // the vendor's own number as printed on the bill
  billDateBs: string | null; // as printed on the bill (Bikram Sambat)
  billDateAd: string | null; // ISO date when known
  fiscalYear: string | null; // e.g. "2082/83"
  taxableAmount: number;
  vatAmount: number;
  totalAmount: number;
  isVatBill: boolean;
  source: string; // QR | MANUAL | STOCK
  rawPayload: string | null;
  hasPhoto: boolean;
  note: string | null;
  createdAt: string;
  stockItems?: { id: string; name: string; quantity: number; unit: string; cost: number | null }[];
};

/** Create/edit input for a bill. Amounts come straight from the bill/QR.
 *  `billNumber` is absent on purpose — the server assigns it. */
export type BillInput = {
  vendorName: string;
  vendorPan?: string | null;
  vendorBillNo?: string | null; // optional: the number printed on the vendor's bill
  billDateBs?: string | null;
  billDateAd?: string | null; // ISO date string
  taxableAmount: number;
  vatAmount: number;
  totalAmount: number;
  isVatBill: boolean;
  note?: string | null;
  /** Only on create from a QR scan — the verifiable original payload. */
  rawPayload?: string | null;
  source?: string;
};

/** Saving may be stopped by an existing record for the same vendor + bill no.
 *  `match: "pan"` is the same physical bill (uniqueness-enforced, cannot be
 *  overridden); `match: "name"` matched only the vendor name, so saving anyway
 *  is allowed (the PAN was simply never captured). */
export type SaveBillResult =
  | { status: "saved"; id: string; billNumber: string }
  | {
      status: "duplicate";
      match: "pan" | "name";
      existing: { id: string; vendorName: string; billNumber: string | null; createdAt: string };
    };

/** One line of a saved transaction, as re-printed on receipts and reports. */
export type ReceiptLine = {
  name: string;
  quantity: number; // base units
  unitName: string; // billed unit ("" = base unit)
  baseUnit: string;
  unitPrice: number; // per base unit
  subtotal: number;
};

/** A saved transaction rendered by the shared receipt + report components. */
export type ReceiptData = {
  seller?: { name: string; address: string; pan: string; phone: string };
  buyerPan?: string | null;
  buyerAddress?: string | null;
  id: string;
  billNumber?: string | null; // automatic, unique — printed in place of the raw id
  isPanBill?: boolean; // tax invoice
  taxableAmount?: number | null;
  vatAmount?: number | null;
  operatorName?: string | null;
  logoUrl?: string | null;
  createdAt: string; // ISO
  type: string; // RETAIL | WHOLESALE
  totalAmount: number;
  discountAmount?: number; // bhaansi taken off, in rupees
  discountNote?: string | null;
  paidAmount: number;
  advanceApplied?: number; // part of paidAmount settled from the customer's advance, not cash
  paymentStatus: string;
  customerLabel: string | null;
  items: ReceiptLine[];
  payments?: SplitPaymentLine[];
};

/** A line on a day-report row, with the product id so it can be edited later. */
export type ReportLineData = ReceiptLine & { productId: string };

/** One row of the day report table. */
export type ReportRowData = {
  savedReceipt?: ReceiptData;
  id: string;
  billNumber: string | null; // automatic, unique — printed on the receipt
  isPanBill: boolean;
  taxableAmount?: number | null;
  vatAmount?: number | null;
  operatorName?: string | null;
  time: string;
  typeLabel: string; // RETAIL | WHOLESALE | PAYMENT
  customerName: string | null;
  customerId: string | null;
  itemSummary: string;
  items: ReportLineData[];
  totalAmount: number;
  discountAmount: number;
  discountNote: string | null;
  paidAmount: number;
  advanceApplied?: number;
  payments?: SplitPaymentLine[];
  paymentStatus: string;
};

/** One day's totals inside a range report (weekly/monthly closing). */
export type RangeDayRow = {
  dateKey: string; // "2026-09-13"
  bills: number;
  salesTotal: number;
  discounts: number;
  cash: number; // paid at the counter that day
  udharoAdded: number;
  creditPayments: number;
};

/** One product's sales inside a range ("what actually sells"). */
export type ProductSalesRow = {
  productId: string;
  name: string;
  category: string;
  quantitySold: number; // base units
  revenue: number; // after bhaansi is excluded — line subtotals summed
  cogs: number; // quantity × cost price (0 when no cost price set)
};

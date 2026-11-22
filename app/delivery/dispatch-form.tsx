"use client";

import { catalogSellingRate, preferredSellingUnit, sellingPrice, sellingUnits, requiresWholeQuantity } from "@/lib/selling-units";
import { NativeSelect } from "@/components/ui/native-select";
import { newOperationId } from "@/lib/operation-id";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useState, useMemo, useRef, useEffect, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatNPR, round2 } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { OptionalFields } from "@/components/optional-fields";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import { createDeliveryLog } from "@/actions/shop-actions";
import type { CustomerOption, ProductCardData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DialogFooter } from "@/components/ui/dialog";
import { NprFlow } from "@/components/number-flow";
import CustomerPicker from "@/app/customer-picker";
import {
  Plus,
  Loader2,
  UserRound,
  MapPin,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

export function DispatchForm({
  customers,
  products,
  onSuccess,
  onBusyChange,
}: {
  customers: CustomerOption[];
  products: ProductCardData[];
  onSuccess?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const initial = { operationId: "", driverName: "", driverPhone: "", vehicleNumber: "", customerId: null as string | null, manualDestination: "", useManual: false, scheduledAt: "", itemsSummary: "", totalValue: "", selectedItems: [] as { productId: string; productName: string; quantity: string; unit: string; price: number; wholePack: boolean }[] };
  const draft = useEntryDraft("delivery-dispatch", initial);
  const { driverName, driverPhone, vehicleNumber, customerId, manualDestination, useManual, scheduledAt, itemsSummary, totalValue, selectedItems } = draft.value;
  const [productSearch, setProductSearch] = useState("");
  const [activeProduct, setActiveProduct] = useState<number | null>(null);
  const productSearchRef = useRef<HTMLInputElement>(null);
  const saveErrorRef = useRef<HTMLParagraphElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState("");
  useEffect(() => { if (saveError) saveErrorRef.current?.focus(); }, [saveError]);
  const [addedCustomers, setAddedCustomers] = useState<CustomerOption[]>([]);

  const customerOptions = useMemo(() => [...customers, ...addedCustomers.filter((added) =>
    !customers.some((customer) => customer.id === added.id))], [customers, addedCustomers]);
  const manualMode = useManual || customerOptions.length === 0;
  const selectedCustomer = manualMode ? null : customerOptions.find((c) => c.id === customerId) ?? null;

  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return [];
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q))
      .filter((p) => { const price = sellingPrice(p); return price && p.stockQuantity > 0 && (!requiresWholeQuantity(price.unit) || p.stockQuantity >= price.factor); })
      .filter((p) => !selectedItems.some((s) => s.productId === p.id))
      .slice(0, 5);
  }, [products, productSearch, selectedItems]);

  function addItem(product: ProductCardData) {
    productSearchRef.current?.focus();
    const unit = preferredSellingUnit(product, "wholesale");
    draft.set("selectedItems", (prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        quantity: "1",
        unit,
        price: catalogSellingRate(product, unit, "wholesale"),
        wholePack: requiresWholeQuantity(unit),
      },
    ]);
    setProductSearch("");
    setActiveProduct(null);
    setErrors((current) => ({ ...current, items: "" }));
  }

  function removeItem(idx: number) {
    productSearchRef.current?.focus();
    draft.set("selectedItems", (prev) => prev.filter((_, i) => i !== idx));
    setErrors((current) => ({ ...current, items: "" }));
  }

  function updateItemQty(idx: number, qty: string) {
    draft.set("selectedItems", (prev) =>
      prev.map((item, i) => (i === idx ? { ...item, quantity: qty } : item))
    );
  }

  function itemQuantityError(item: (typeof selectedItems)[number]) {
    const quantity = parseInputNumber(item.quantity);
    if ("error" in quantity || quantity.value <= 0) return t("Enter a quantity greater than zero.", "शून्यभन्दा बढी मात्रा लेख्नुहोस्।");
    if (requiresWholeQuantity(item.unit) && !Number.isSafeInteger(quantity.value)) return t("Use a whole number of packs.", "प्याकको पूरा सङ्ख्या लेख्नुहोस्।");
    const product = products.find((product) => product.id === item.productId);
    const unit = product && sellingUnits(product).find((unit) => unit.name === item.unit);
    if (!product || !unit) return t("This pack is unavailable. Remove it and choose a current pack.", "यो प्याक उपलब्ध छैन। हटाएर हालको प्याक छान्नुहोस्।");
    if (round2(quantity.value * unit.factor) > product.stockQuantity) return t(`Not enough stock for ${item.quantity} ${item.unit}.`, `${item.quantity} ${item.unit} का लागि पर्याप्त स्टक छैन।`);
    return null;
  }

  function computeTotal(): number {
    let total = 0;
    for (const item of selectedItems) {
      const qty = parseFloat(item.quantity);
      if (Number.isFinite(qty) && qty > 0) total += round2(qty * item.price);
    }
    return round2(total);
  }

  function getDestination(): string {
    return manualMode ? manualDestination.trim() : selectedCustomer?.name ?? "";
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!driverName.trim()) errs.driver = t("Driver name is required.", "चालकको नाम चाहिन्छ।");
    if (!getDestination())
      errs.destination = t(
        "Select a customer or type a destination name.",
        "ग्राहक छान्नुहोस् वा गन्तव्य लेख्नुहोस्।"
      );
    if (selectedItems.length === 0 && !itemsSummary.trim())
      errs.items = t("Add products or enter an items summary.", "सामान थप्नुहोस् वा विवरण लेख्नुहोस्।");
    if (selectedItems.length > 0) {
      const issue = selectedItems.map(itemQuantityError).find(Boolean);
      if (issue) errs.items = issue;
    }
    if (selectedItems.length === 0 && totalValue.trim() !== "") {
      const parsed = parseInputNumber(totalValue);
      if ("error" in parsed) errs.value = parsed.error;
      else if (parsed.value < 0) errs.value = t("Value cannot be negative.", "मूल्य ऋणात्मक हुनुहुँदैन।");
    }
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) requestAnimationFrame(() => {
      const invalidItem = selectedItems.find((item) => itemQuantityError(item));
      const id = first === "driver" ? "d-driver" : first === "destination" ? "d-destination"
        : first === "value" ? "d-value" : invalidItem ? `d-qty-${invalidItem.productId}` : "d-items";
      document.getElementById(id)?.focus();
    });
    return !first;
  }

  async function handleSubmit(event: FormEvent, andAnother = false) {
    event.preventDefault();
    setSaveError("");
    if (submitting || !validate()) return;
    const operationId = draft.value.operationId || newOperationId();
    draft.set("operationId", operationId);
    setSubmitting(true);
    onBusyChange?.(true);

    const computedTotal = selectedItems.length > 0 ? computeTotal() : num(totalValue);
    const typedSummary = itemsSummary.trim();
    const autoSummary = selectedItems
      .map((i) => `${i.quantity} ${i.unit} ${i.productName}`)
      .join(", ");
    const summary =
      selectedItems.length > 0
        ? typedSummary && typedSummary !== autoSummary
          ? `${typedSummary}; ${autoSummary}`
          : autoSummary
        : typedSummary;

    const destination = getDestination();

    try {
      const response = await createDeliveryLog({
        operationId,
        driverName,
        driverPhone: driverPhone || null,
        vehicleNumber: vehicleNumber || null,
        destinationClient: destination,
        customerId: selectedCustomer?.id ?? null,
        scheduledAt: scheduledAt || null,
        itemsSummary: summary,
        totalValue: computedTotal,
        items: selectedItems.map((i) => ({
          productId: i.productId,
          quantity: num(i.quantity),
          unitName: i.unit,
          unitPrice: i.price,
        })),
      });

      if (response.ok) {
        if (andAnother) {
          toast.success(
            t(
              `Dispatch to ${destination} logged. Ready for next order.`,
              `${destination} को ढुवानी दर्ता भयो। अर्को अर्डर तयार छ।`
            )
          );
        } else {
          toast.success(
            t(
              `Dispatch to ${destination} logged.`,
              `${destination} को ढुवानी दर्ता भयो।`
            )
          );
        }
        draft.clear(andAnother ? { ...initial, driverName, driverPhone, vehicleNumber, useManual: manualMode } : initial);
        setProductSearch("");
        if (andAnother) requestAnimationFrame(() => document.getElementById("d-destination")?.focus());
        setErrors({});
        if (!andAnother) {
          onSuccess?.();
        }
        router.refresh();
      } else {
        setSaveError(response.error);
      }
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSubmitting(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bulk-entry-workspace">
      <div className="product-entry-body">
      <fieldset disabled={submitting} className="product-entry-fields min-w-0 space-y-4 border-0 p-0">
      {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
      {/* Driver */}
      <FormField label={t("Driver name *", "चालकको नाम *")} htmlFor="d-driver" error={errors.driver}>
        <Input
          id="d-driver"
          autoFocus
          value={driverName}
          onChange={(e) => {
            draft.set("driverName", e.target.value);
            setErrors((p) => ({ ...p, driver: "" }));
          }}
          placeholder={t("e.g., Ramesh (Brother)", "जस्तै, रमेश (दाइ)")}
          aria-invalid={!!errors.driver}
          required
        />
      </FormField>

      <OptionalFields title={t("Driver contact & vehicle · Optional", "चालकको सम्पर्क र गाडी · वैकल्पिक")} hasValues={Boolean(driverPhone || vehicleNumber)}>
      {/* Driver phone & vehicle */}
      <div className="grid grid-cols-2 gap-2">
        <FormField label={t("Driver phone", "चालकको फोन")} htmlFor="d-phone">
          <Input
            id="d-phone"
            value={driverPhone}
            onChange={(e) => draft.set("driverPhone", e.target.value)}
            type="tel"
            inputMode="tel"
            placeholder={t("Optional", "ऐच्छिक")}
          />
        </FormField>
        <FormField label={t("Vehicle #", "गाडी नं.")} htmlFor="d-vehicle">
          <Input
            id="d-vehicle"
            value={vehicleNumber}
            onChange={(e) => draft.set("vehicleNumber", e.target.value)}
            placeholder="e.g., Ba 12 Pa 3456"
          />
        </FormField>
      </div>

      </OptionalFields>
      {/* Destination */}
      <FormField label={t("Destination *", "गन्तव्य *")} htmlFor="d-destination" error={errors.destination}>
        {customerOptions.length > 0 && (
          <div className="mb-2 flex items-center gap-2">
            <Button
              type="button"
              variant={!useManual ? "default" : "outline"}
              size="sm"
              onClick={() => {
                draft.set("useManual", false);
                draft.set("manualDestination", "");
                setErrors((p) => ({ ...p, destination: "" }));
              }}
            >
              <UserRound size={14} /> {t("From Khata", "खाताबाट")}
            </Button>
            <Button
              type="button"
              variant={useManual ? "default" : "outline"}
              size="sm"
              onClick={() => {
                draft.set("useManual", true);
                draft.set("customerId", null);
                setErrors((p) => ({ ...p, destination: "" }));
              }}
            >
              <MapPin size={14} /> {t("Manual", "म्यानुअल")}
            </Button>
          </div>
        )}

        {!manualMode ? (
          <CustomerPicker customers={customerOptions} selectedId={customerId} inputId="d-destination" allowClear
            aria-invalid={Boolean(errors.destination)} aria-describedby={errors.destination ? "d-destination-message" : undefined}
            label={t("Find a customer by name or phone", "नाम वा फोनबाट ग्राहक खोज्नुहोस्")}
            onCustomerCreated={(customer) => setAddedCustomers((previous) => [...previous, customer])}
            onSelect={(value) => {
              draft.set("customerId", value);
              setErrors((previous) => ({ ...previous, destination: "" }));
            }} />
        ) : (
          <Input
            id="d-destination"
            aria-label={t("Destination name", "गन्तव्यको नाम")}
            value={manualDestination}
            onChange={(e) => {
              draft.set("manualDestination", e.target.value);
              setErrors((p) => ({ ...p, destination: "" }));
            }}
            placeholder={t("e.g., Bishal Store, Gaindakot-4", "जस्तै, विशाल स्टोर, गैंडाकोट-४")}
            aria-invalid={!!errors.destination}
            aria-describedby={errors.destination ? "d-destination-message" : undefined}
          />
        )}

        {selectedCustomer && (
          <div className="mt-2 rounded-xl bg-surface-muted px-3 py-2 text-xs text-ink-muted">
            {selectedCustomer.address && <span>{selectedCustomer.address}</span>}
            {selectedCustomer.phone && <span> · {selectedCustomer.phone}</span>}
            {selectedCustomer.currentBalance > 0 && (
              <span className="ml-1 font-semibold text-danger">
                · {t("Balance", "बाँकी")}: {formatNPR(selectedCustomer.currentBalance)}
              </span>
            )}
          </div>
        )}
      </FormField>

      {/* Scheduled date */}
      <FormField
        label={t("Scheduled delivery date", "तोकिएको मिति")}
        htmlFor="d-scheduled"
        hint={t("Optional — for planning", "ऐच्छिक — योजनाका लागि")}
      >
        <Input
          id="d-scheduled"
          type="date"
          value={scheduledAt}
          onChange={(e) => draft.set("scheduledAt", e.target.value)}
          min={new Date().toISOString().split("T")[0]}
        />
      </FormField>

      {/* Products picker */}
      <FormField label={t("Add products", "सामान थप्नुहोस्")}>
        <Input
          ref={productSearchRef}
          role="combobox" aria-autocomplete="list"
          aria-expanded={filteredProducts.length > 0}
          aria-controls={filteredProducts.length > 0 ? "dispatch-product-matches" : undefined}
          aria-activedescendant={activeProduct !== null && filteredProducts[activeProduct] ? `dispatch-match-${filteredProducts[activeProduct].id}` : undefined}
          value={productSearch}
          onChange={(e) => { setProductSearch(e.target.value); setActiveProduct(null); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if ((event.key === "ArrowDown" || event.key === "ArrowUp") && filteredProducts.length) {
              event.preventDefault();
              const next = activeProduct === null ? (event.key === "ArrowDown" ? 0 : filteredProducts.length - 1)
                : (activeProduct + (event.key === "ArrowDown" ? 1 : -1) + filteredProducts.length) % filteredProducts.length;
              setActiveProduct(next);
              document.getElementById(`dispatch-match-${filteredProducts[next].id}`)?.scrollIntoView({ block: "nearest" });
              return;
            }
            if (event.key === "Escape" && productSearch) { event.preventDefault(); event.stopPropagation(); setProductSearch(""); setActiveProduct(null); return; }
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (event.repeat) return;
            const term = productSearch.trim().toLowerCase();
            const exact = filteredProducts.find((product) => product.barcode?.toLowerCase() === term);
            const product = activeProduct !== null ? filteredProducts[activeProduct] : exact ?? (filteredProducts.length === 1 ? filteredProducts[0] : undefined);
            if (product) addItem(product);
          }}
          placeholder={t("Search by name or barcode", "नाम वा बारकोड खोज्नुहोस्")}
          aria-label={t("Search products to add", "थप्ने सामान खोज्नुहोस्")}
        />
        {productSearch.trim() && filteredProducts.length === 0 && (
          <p role="status" className="mt-1 text-xs text-ink-muted">{t("No matching products to add.", "थप्न मिल्ने थोक सामान भेटिएन।")}</p>
        )}
        {filteredProducts.length > 0 && (
          <div id="dispatch-product-matches" role="listbox" aria-label={t("Product matches", "मिल्ने थोक सामान")} className="mt-1.5 max-h-52 overflow-y-auto rounded-xl border border-border bg-surface shadow-md">
            {filteredProducts.map((p, index) => (
              <button
                key={p.id} id={`dispatch-match-${p.id}`} role="option" aria-selected={activeProduct === index}
                type="button" tabIndex={-1}
                className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 border-b border-border/40 px-3 py-2 text-left text-sm transition-colors last:border-0 hover:bg-brand-soft aria-selected:bg-brand-soft aria-selected:text-brand-ink"
                onClick={() => addItem(p)}
              >
                <span className="min-w-0 break-words font-semibold text-ink">{p.name}</span>
                <span className="text-ink-muted">
                  {formatNPR(catalogSellingRate(p, preferredSellingUnit(p, "wholesale"), "wholesale"))} / {preferredSellingUnit(p, "wholesale")} · Stock: {p.stockQuantity} {p.baseUnit}
                </span>
              </button>
            ))}
          </div>
        )}
      </FormField>

      {/* Selected items list */}
      {selectedItems.length > 0 && (
        <div className="min-w-0 rounded-xl border border-border">
          <table className="block w-full text-sm sm:table">
            <caption className="sr-only">{t("Selected dispatch products", "ढुवानीका लागि छानिएका सामान")}</caption>
            <thead className="hidden sm:table-header-group">
              <tr className="border-b border-border bg-surface-muted text-left text-ink-muted">
                <th className="px-3 py-2 font-medium">{t("Product", "सामान")}</th>
                <th className="px-3 py-2 w-20 text-right font-medium">{t("Qty", "परिमाण")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("Price", "मूल्य")}</th>
                <th className="px-2 py-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-border/60 sm:table-row-group">
              {selectedItems.map((item, idx) => (
                <tr key={item.productId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-surface p-3 hover:bg-brand-soft sm:table-row sm:p-0">
                  <td className="col-span-2 min-w-0 break-words font-semibold text-ink sm:px-3 sm:py-2">{item.productName}</td>
                  <td className="min-w-0 sm:px-3 sm:py-2 sm:text-right">
                    <label htmlFor={`d-qty-${item.productId}`} className="mb-1 block text-xs text-ink-muted sm:sr-only">{t("Quantity", "मात्रा")} · {item.unit}</label>
                    <Input
                      id={`d-qty-${item.productId}`}
                      aria-invalid={Boolean(itemQuantityError(item))}
                      aria-describedby={itemQuantityError(item) ? `d-qty-error-${item.productId}` : undefined}
                      type="number"
                      inputMode="decimal"
                      min={requiresWholeQuantity(item.unit) ? 1 : 0.01}
                      step={requiresWholeQuantity(item.unit) ? 1 : "any"}
                      value={item.quantity}
                      onChange={(e) => { updateItemQty(idx, e.target.value); setErrors((current) => ({ ...current, items: "" })); }}
                      aria-label={t(`Quantity of ${item.productName}`, `${item.productName} को मात्रा`)}
                      className="w-full text-right sm:w-24"
                    />
                    {itemQuantityError(item) && <p id={`d-qty-error-${item.productId}`} className="mt-1 text-left text-xs text-status-danger-text">{itemQuantityError(item)}</p>}
                  </td>
                  <td className="min-w-0 text-right text-xs text-ink-muted sm:px-3 sm:py-2">
                    <NativeSelect aria-label={`Selling unit for ${item.productName}`} value={item.unit} className="mb-1 min-h-10 w-full max-w-40 rounded-xl border border-control-border bg-surface px-2 text-sm"
                      onChange={(event) => {
                        const product = products.find((product) => product.id === item.productId);
                        const unit = product && sellingUnits(product).find((unit) => unit.name === event.target.value);
                        if (!product || !unit) return;
                        draft.set("selectedItems", (current) => current.map((line, index) => index === idx
                          ? { ...line, unit: unit.name, price: catalogSellingRate(product, unit.name), wholePack: requiresWholeQuantity(unit.name) } : line));
                        setErrors((current) => ({ ...current, items: "" }));
                      }}>
                      {(() => { const product = products.find((product) => product.id === item.productId); return product ? sellingUnits(product).map((unit) => <option key={unit.name} value={unit.name}>{unit.name}</option>) : []; })()}
                    </NativeSelect>
                    <p>{formatNPR(item.price)} / {item.unit}</p>
                  </td>
                  <td className="col-span-2 flex justify-end sm:table-cell sm:px-2 sm:py-2 sm:text-center">
                    <button
                      type="button"
                      aria-label={t(`Remove line ${idx + 1}`, `पङ्क्ति ${idx + 1} हटाउनुहोस्`)}
                      className="grid size-10 place-items-center rounded-full text-status-danger-text hover:bg-status-danger-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => removeItem(idx)}
                    >
                      <XCircle size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-between border-t border-border bg-surface-muted px-3 py-2 text-xs font-bold text-ink">
            <span>{t("Total", "जम्मा")}</span>
            <NprFlow value={computeTotal()} className="text-xs font-bold text-brand-ink" willChange />
          </div>
        </div>
      )}

      {/* Items summary */}
      <FormField
        label={selectedItems.length ? t("Additional items or notes (optional)", "थप सामान वा टिप्पणी (ऐच्छिक)") : t("Items summary *", "सामानको विवरण *")}
        htmlFor="d-items"
        error={selectedItems.length ? undefined : errors.items}
      >
        <Textarea
          id="d-items"
          value={itemsSummary}
          onChange={(e) => {
            draft.set("itemsSummary", e.target.value);
            setErrors((p) => ({ ...p, items: "" }));
          }}
          className="min-h-[70px] resize-y"
          placeholder={
            selectedItems.length > 0
              ? t("Auto-filled from products above", "माथिको सामानबाट स्वतः भरिएको")
              : "e.g., 5 sacks rice, 2 cartons oil"
          }
          aria-invalid={!selectedItems.length && Boolean(errors.items)}
        />
      </FormField>

      {/* Total value */}
      <FormField
        label={t("Total estimated value (Rs.)", "कुल अनुमानित मूल्य (रु.)")}
        htmlFor="d-value"
        error={errors.value}
        hint={
          selectedItems.length > 0
            ? `${t("Auto", "स्वतः")}: ${formatNPR(computeTotal())}`
            : t("Optional — used for reference", "ऐच्छिक")
        }
      >
        <Input
          id="d-value"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={totalValue}
          onChange={(e) => {
            draft.set("totalValue", e.target.value);
            setErrors((p) => ({ ...p, value: "" }));
          }}
          placeholder="0.00"
          disabled={selectedItems.length > 0}
          aria-invalid={!!errors.value}
        />
      </FormField>

      {saveError && <p ref={saveErrorRef} role="alert" tabIndex={-1} className="rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text outline-none focus-visible:ring-2 focus-visible:ring-ring">{saveError}</p>}
      </fieldset>
      <aside className="product-entry-summary" aria-label={t("Dispatch preview", "ढुवानीको पूर्वावलोकन")}>
        <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
          <div className="border-b border-border pb-3"><p className="text-xs font-semibold text-brand-ink">{t("DISPATCH PREVIEW", "ढुवानीको पूर्वावलोकन")}</p><h3 className="mt-2 break-words text-lg font-bold">{getDestination() || t("Choose a destination", "गन्तव्य छान्नुहोस्")}</h3></div>
          <div><p className="text-xs text-ink-muted">{t("Driver", "चालक")}</p><p className="mt-1 font-semibold">{driverName.trim() || "—"}</p></div>
          <div><p className="text-xs text-ink-muted">{t("Vehicle", "गाडी")}</p><p className="mt-1 font-semibold">{vehicleNumber.trim() || "—"}</p></div>
          <div><p className="text-xs text-ink-muted">{t("Products selected", "छानिएका सामान")}</p><p className="mt-1 font-semibold">{selectedItems.length}</p></div>
          <div className="rounded-xl bg-surface p-3"><p className="text-xs text-ink-muted">{t("Estimated value", "अनुमानित मूल्य")}</p><p className="mt-1 text-xl font-bold tabular-nums text-brand-ink">{formatNPR(selectedItems.length ? computeTotal() : num(totalValue))}</p></div>
        </div>
      </aside>
      </div>
      <DialogFooter className="bulk-entry-footer">
        <Button
          type="button"
          variant="secondary"
          disabled={submitting}
          onClick={(e) => void handleSubmit(e, true)}
          className="flex-1 shadow-xs cursor-pointer"
        >
          <Plus size={14} className="stroke-[3]" />
          <span>{t("Log & Add Another", "दर्ता गरि अर्को थप्नुहोस्")}</span>
        </Button>
        <Button
          type="submit"
          disabled={submitting}
          className="flex-1 shadow-xs cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Plus size={14} className="stroke-[3]" />
          )}
          <span>{t("Log Dispatch", "ढुवानी दर्ता गर्नुहोस्")}</span>
        </Button>
      </DialogFooter>
    </form>
  );
}

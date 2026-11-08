"use client";

import { catalogSellingRate, preferredSellingUnit } from "@/lib/selling-units";
import { newOperationId } from "@/lib/operation-id";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useState, useMemo, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatNPR, round2 } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import { createDeliveryLog } from "@/actions/shop-actions";
import type { CustomerOption, ProductCardData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState("");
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
      .filter((p) => p.sellAs !== "RETAIL" && catalogSellingRate(p, preferredSellingUnit(p, "wholesale"), "wholesale") > 0)
      .filter((p) => !selectedItems.some((s) => s.productId === p.id))
      .slice(0, 5);
  }, [products, productSearch, selectedItems]);

  function addItem(product: ProductCardData) {
    const unit = preferredSellingUnit(product, "wholesale");
    draft.set("selectedItems", (prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        quantity: "1",
        unit,
        price: catalogSellingRate(product, unit, "wholesale"),
        wholePack: unit !== product.baseUnit,
      },
    ]);
    setProductSearch("");
  }

  function removeItem(idx: number) {
    draft.set("selectedItems", (prev) => prev.filter((_, i) => i !== idx));
  }

  function updateItemQty(idx: number, qty: string) {
    draft.set("selectedItems", (prev) =>
      prev.map((item, i) => (i === idx ? { ...item, quantity: qty } : item))
    );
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
      for (const item of selectedItems) {
        const q = parseInputNumber(item.quantity);
        if ("error" in q) {
          errs.items = t("Every item needs a valid quantity.", "सबै सामानको परिमाण ठीक हुनुपर्छ।");
          break;
        }
        if (item.wholePack && !Number.isSafeInteger(q.value)) {
          errs.items = t("Enter a whole number of boxes or packs.", "बक्स वा प्याकको पूरा सङ्ख्या लेख्नुहोस्।");
          break;
        }
        if (q.value <= 0) {
          errs.items = t("Quantities must be greater than zero.", "परिमाण शून्यभन्दा बढी हुनुपर्छ।");
          break;
        }
      }
    }
    if (selectedItems.length === 0 && totalValue.trim() !== "") {
      const parsed = parseInputNumber(totalValue);
      if ("error" in parsed) errs.value = parsed.error;
      else if (parsed.value < 0) errs.value = t("Value cannot be negative.", "मूल्य ऋणात्मक हुनुहुँदैन।");
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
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
    <form onSubmit={handleSubmit} className="space-y-4">
      {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}
      {/* Driver */}
      <FormField label={t("Driver name *", "चालकको नाम *")} htmlFor="d-driver" error={errors.driver}>
        <Input
          id="d-driver"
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

      {/* Driver phone & vehicle */}
      <div className="grid grid-cols-2 gap-2">
        <FormField label={t("Driver phone", "चालकको फोन")} htmlFor="d-phone">
          <Input
            id="d-phone"
            value={driverPhone}
            onChange={(e) => draft.set("driverPhone", e.target.value)}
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

      {/* Destination */}
      <FormField label={t("Destination *", "गन्तव्य *")} error={errors.destination}>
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
      <FormField label={t("Add wholesale products", "सामान थप्नुहोस्")}>
        <Input
          value={productSearch}
          onChange={(e) => setProductSearch(e.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            const term = productSearch.trim().toLowerCase();
            const exact = filteredProducts.find((product) => product.barcode?.toLowerCase() === term);
            const product = exact ?? (filteredProducts.length === 1 ? filteredProducts[0] : undefined);
            if (product) addItem(product);
          }}
          placeholder={t("Search by name or barcode", "नाम वा बारकोड खोज्नुहोस्")}
          aria-label={t("Search products to add", "थप्ने सामान खोज्नुहोस्")}
        />
        {productSearch.trim() && filteredProducts.length === 0 && (
          <p role="status" className="mt-1 text-xs text-ink-muted">{t("No matching wholesale products to add.", "थप्न मिल्ने थोक सामान भेटिएन।")}</p>
        )}
        {filteredProducts.length > 0 && (
          <div className="mt-1.5 rounded-xl border border-border bg-surface shadow-md max-h-40 overflow-y-auto">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-surface-muted transition-colors border-b border-border/40 last:border-0"
                onClick={() => addItem(p)}
              >
                <span className="font-semibold text-ink">{p.name}</span>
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
        <div className="rounded-xl border border-border overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-muted text-left text-ink-muted">
                <th className="px-3 py-2 font-medium">{t("Product", "सामान")}</th>
                <th className="px-3 py-2 w-20 text-right font-medium">{t("Qty", "परिमाण")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("Price", "मूल्य")}</th>
                <th className="px-2 py-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {selectedItems.map((item, idx) => (
                <tr key={item.productId} className="bg-surface hover:bg-surface-muted/30">
                  <td className="px-3 py-2 font-medium text-ink">{item.productName}</td>
                  <td className="px-3 py-2 text-right">
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={item.wholePack ? 1 : 0.01}
                      step={item.wholePack ? 1 : "any"}
                      value={item.quantity}
                      onChange={(e) => updateItemQty(idx, e.target.value)}
                      aria-label={`Quantity of ${item.productName}`}
                      className="h-7 w-18 rounded-lg border border-border text-right text-xs"
                    />
                  </td>
                  <td className="px-3 py-2 text-right text-ink-muted">{formatNPR(item.price)} / {item.unit}</td>
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      aria-label={`Remove line ${idx + 1}`}
                      className="text-danger hover:opacity-80 p-1"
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
            <NprFlow value={computeTotal()} className="text-xs font-bold text-brand" willChange />
          </div>
        </div>
      )}

      {/* Items summary */}
      <FormField
        label={selectedItems.length ? t("Additional items or notes (optional)", "थप सामान वा टिप्पणी (ऐच्छिक)") : t("Items summary *", "सामानको विवरण *")}
        htmlFor="d-items"
        error={errors.items}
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
          aria-invalid={!!errors.items}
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

      {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
      <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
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
      </div>
    </form>
  );
}

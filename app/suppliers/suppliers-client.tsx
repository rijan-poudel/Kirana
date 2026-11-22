"use client";

import Link from "next/link";

import { useBooksAction } from "@/components/use-books-action";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, History, Plus, Truck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListSearch } from "@/components/list-search";
import { CollectionSummary } from "@/components/collection-summary";
import { Chip } from "@/components/ui/chip";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { useLanguage } from "@/components/language";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatNPR } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import type { SupplierData } from "@/lib/types";
import dynamic from "next/dynamic";
import { BalanceBadge } from "./supplier-balance";

const SupplierFormDialog = dynamic(() => import("./supplier-dialogs").then((module) => module.SupplierFormDialog));
const PaymentDialog = dynamic(() => import("./supplier-dialogs").then((module) => module.PaymentDialog));
const SupplierDetailDialog = dynamic(() => import("./supplier-dialogs").then((module) => module.SupplierDetailDialog));

export default function SuppliersClient({
  suppliers,
  totalOwed,
}: {
  suppliers: SupplierData[];
  totalOwed: number;
}) {
  const books = useBooksAction();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [displayLimit, setDisplayLimit] = useState(60);
  const [filter, setFilter] = useState<"all" | "owed" | "settled" | "advance">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payId, setPayId] = useState<string | null>(null);

  useEffect(() => { setDisplayLimit(60); }, [query, filter]);

  const { owedCount, settledCount, advanceCount, totalAdvance } = useMemo(() => {
    let owedCount = 0, settledCount = 0, advanceCount = 0, totalAdvance = 0;
    for (const supplier of suppliers) {
      if (supplier.balance > 0.01) owedCount++;
      else if (supplier.balance < -0.01) { advanceCount++; totalAdvance -= supplier.balance; }
      else settledCount++;
    }
    return { owedCount, settledCount, advanceCount, totalAdvance };
  }, [suppliers]);
  const supplierSearch = useMemo(() => new Map(suppliers.map((supplier) => [supplier.id, [supplier.name, supplier.phone, supplier.address].join("\n").toLowerCase()])), [suppliers]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (term && !supplierSearch.get(s.id)?.includes(term)) return false;
      if (filter === "owed" && s.balance <= 0.01) return false;
      if (filter === "settled" && Math.abs(s.balance) > 0.01) return false;
      if (filter === "advance" && s.balance >= -0.01) return false;
      return true;
    });
  }, [suppliers, query, filter, supplierSearch]);

  const visibleSuppliers = useMemo(() => filtered.slice(0, displayLimit), [filtered, displayLimit]);
  function clearFilters() { setQuery(""); setFilter("all"); searchRef.current?.focus({ preventScroll: true }); }

  const detailSupplier = detailId ? suppliers.find((s) => s.id === detailId) : null;
  const paySupplier = payId ? suppliers.find((s) => s.id === payId) : null;
  const { t } = useLanguage();

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("Suppliers", "सप्लायरहरू")}
        subtitle={
          suppliers.length === 0
            ? t("Add the vendors the shop buys from, then pick one when receiving stock.", "पसलले सामान किन्ने बिक्रेताहरू थप्नुहोस् — स्टक भर्दा छान्न सकिन्छ।")
            : t(`${suppliers.length} supplier${suppliers.length === 1 ? "" : "s"} • ${formatNPR(totalOwed)} owed in total.`, `${suppliers.length} सप्लायर • कुल तिर्न बाँकी ${formatNPR(totalOwed)}`)
        }
        icon={<Truck size={22} />}
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-brand-ink font-bold">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span>{t("Add supplier", "सप्लायर थप्नुहोस्")}</span>
          </Button>
        }
      />

      <SummaryDisclosure floating closeLabel={t("Close supplier summary", "सप्लायर सारांश बन्द गर्नुहोस्")} label={t("Supplier balance summary", "सप्लायर हिसाब सारांश")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label={t("Total Payables", "कुल तिर्न बाँकी")}
            value={<Amount value={totalOwed} size="xl" color="warning" weight="bold" />}
            subtitle={`${owedCount} ${t("vendors with dues", "सप्लायरलाई तिर्न बाँकी")}`}
            icon={Wallet}
            variant="warning"
          />
          <StatCard
            label={t("Registered suppliers", "दर्ता भएका सप्लायरहरू")}
            value={suppliers.length}
            subtitle={t("Registered purchase partners", "दर्ता भएका बिक्रेता")}
            icon={Truck}
            variant="brand"
          />
          <StatCard
            label={t("Settled Accounts", "चुक्ता हिसाब")}
            value={settledCount}
            subtitle={t("Zero balance accounts", "कुनै रकम बाँकी नभएको")}
            icon={Banknote}
            variant="success"
          />
        </div>
      </SummaryDisclosure>

      {suppliers.length > 0 && <>
        <CollectionSummary label={t("Supplier balance overview", "सप्लायर हिसाब सारांश")} items={[
          { label: t("You owe suppliers", "सप्लायरलाई तिर्न बाँकी"), value: formatNPR(totalOwed), tone: owedCount > 0 ? "warning" : "default", active: filter === "owed", onClick: () => { setQuery(""); setFilter("owed"); } },
          { label: t("Paid in advance", "तिरेको अग्रिम"), value: formatNPR(totalAdvance), active: filter === "advance", onClick: () => { setQuery(""); setFilter("advance"); } },
          { label: t("Settled accounts", "चुक्ता खाताहरू"), value: settledCount, active: filter === "settled", onClick: () => { setQuery(""); setFilter("settled"); } },
        ]} />
        <div className="surface-card space-y-3 p-3 sm:p-4">
          <ListSearch inputRef={searchRef} value={query} onValueChange={setQuery} label={t("Search suppliers", "सप्लायर खोज्नुहोस्")} placeholder={t("Search name, phone or address", "नाम, फोन वा ठेगाना खोज्नुहोस्")} />
          <div className="flex flex-wrap gap-1.5">
            <Chip pressed={filter === "all"} onClick={() => setFilter("all")}>{t("All", "सबै")} ({suppliers.length})</Chip>
            <Chip pressed={filter === "owed"} onClick={() => setFilter("owed")}>{t("Owed", "बाँकी")} ({owedCount})</Chip>
            <Chip pressed={filter === "advance"} onClick={() => setFilter("advance")}>{t("Advance", "अग्रिम")} ({advanceCount})</Chip>
            <Chip pressed={filter === "settled"} onClick={() => setFilter("settled")}>{t("Settled", "चुक्ता")} ({settledCount})</Chip>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-ink-muted">{t(`Showing ${visibleSuppliers.length} of ${filtered.length} suppliers`, `${filtered.length} मध्ये ${visibleSuppliers.length} सप्लायर`)}</p>
          {filtered.length > 0 && (query || filter !== "all") && <Button variant="ghost" size="sm" onClick={clearFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button>}
        </div>
      </>}

      {suppliers.length === 0 ? (
        <EmptyState
          icon={<Truck size={26} />}
          title={t("No suppliers yet", "कुनै सप्लायर छैन")}
          description={t("Add the vendors you buy from. When you then receive stock, picking one keeps a running total of what the shop owes them.", "पसलले सामान किन्ने बिक्रेताहरू थप्नुहोस्। सामान भर्दा सप्लायर छान्दा तिर्न बाँकी रकम हिसाब हुन्छ।")}
        >
          <Button onClick={() => setFormOpen(true)}>
            <Plus /> {t("Add your first supplier", "पहिलो सप्लायर थप्नुहोस्")}
          </Button>
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Truck size={26} />}
          title={query ? t("No supplier matches your search", "कुनै सप्लायर भेटिएन") : filter === "owed" ? t("No outstanding supplier balances", "सप्लायरलाई तिर्न बाँकी छैन") : filter === "advance" ? t("No supplier advances", "सप्लायरलाई अग्रिम छैन") : t("No settled supplier accounts", "चुक्ता सप्लायर खाता छैन")}
          description={t("Try another name, phone or address, or clear the filters.", "अर्को नाम, फोन वा ठेगाना खोज्नुहोस् वा फिल्टर हटाउनुहोस्।")}
          className="py-10"
        ><Button variant="outline" onClick={clearFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button></EmptyState>
      ) : (
        <ul aria-label={t("Supplier accounts", "सप्लायर खाताहरू")} className="surface-card divide-y divide-border-subtle px-4">
          {visibleSuppliers.map((supplier) => (
            <li key={supplier.id}>
              <div className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
                  <Truck size={18} />
                </span>

                <button
                  type="button"
                  onClick={() => setDetailId(supplier.id)}
                  className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="block truncate font-semibold text-foreground">{supplier.name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {supplier.phone && <span>{supplier.phone}</span>}
                    {supplier.address && <span className="truncate">{supplier.address}</span>}
                    {supplier.lastPurchaseAt && (
                      <span className="flex items-center gap-1">
                        <History size={11} aria-hidden="true" /> {t("Last purchase", "पछिल्लो खरिद")} {formatDate(supplier.lastPurchaseAt)}
                      </span>
                    )}
                  </span>
                </button>

                <div className="flex w-full flex-wrap items-center justify-between gap-2 pt-2 sm:w-auto sm:pt-0">
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-muted-foreground">{t("Purchased", "खरिद")} {formatNPR(supplier.totalBought)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href={`/inventory?supplier=${encodeURIComponent(supplier.id)}`} className="inline-flex min-h-11 items-center rounded-xl border border-border px-3 text-xs font-medium hover:bg-brand-soft">{t("Products", "सामान")}</Link>
                    <BalanceBadge balance={supplier.balance} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPayId(supplier.id)}
                      disabled={supplier.balance <= 0.01}
                      title={supplier.balance <= 0.01 ? t("Nothing owed to this supplier", "यो सप्लायरलाई तिर्न बाँकी छैन") : undefined}
                    >
                      <Banknote /> {t("Pay", "भुक्तानी")}
                    </Button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {visibleSuppliers.length < filtered.length && <div className="flex justify-center">
        <Button variant="outline" onClick={() => setDisplayLimit((limit) => limit + 60)}>{t(`Show more suppliers (${filtered.length - visibleSuppliers.length} remaining)`, `थप सप्लायर देखाउनुहोस् (${filtered.length - visibleSuppliers.length} बाँकी)`)}</Button>
      </div>}
      {books.prompt}
      {formOpen && <SupplierFormDialog supplier={null} onClose={() => setFormOpen(false)} />}
      {detailSupplier && <SupplierDetailDialog run={books.run} supplier={detailSupplier} onClose={() => setDetailId(null)} />}
      {paySupplier && <PaymentDialog run={books.run} supplier={paySupplier} onClose={() => setPayId(null)} />}
    </div>
  );
}

"use client";

import Link from "next/link";

import { useBooksAction } from "@/components/use-books-action";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, History, Plus, Search, Truck, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  const [filter, setFilter] = useState<"all" | "owed" | "settled">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payId, setPayId] = useState<string | null>(null);

  useEffect(() => { setDisplayLimit(60); }, [query, filter]);

  const owedCount = suppliers.filter((s) => s.balance > 0.01).length;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (term && !s.name.toLowerCase().includes(term) && !(s.phone ?? "").toLowerCase().includes(term) && !(s.address ?? "").toLowerCase().includes(term)) {
        return false;
      }
      if (filter === "owed" && s.balance <= 0.01) return false;
      if (filter === "settled" && s.balance > 0.01) return false;
      return true;
    });
  }, [suppliers, query, filter]);

  const visibleSuppliers = useMemo(() => filtered.slice(0, displayLimit), [filtered, displayLimit]);
  function clearFilters() { setQuery(""); setFilter("all"); searchRef.current?.focus({ preventScroll: true }); }

  const detailSupplier = detailId ? suppliers.find((s) => s.id === detailId) : null;
  const paySupplier = payId ? suppliers.find((s) => s.id === payId) : null;
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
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
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span>{t("Add supplier", "सप्लायर थप्नुहोस्")}</span>
          </Button>
        }
      />

      <SummaryDisclosure label={t("Supplier balance summary", "सप्लायर हिसाब सारांश")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label={t("Total Payables", "कुल तिर्न बाँकी")}
            value={<Amount value={totalOwed} size="xl" color="warning" weight="bold" />}
            subtitle={`${owedCount} ${t("vendors with dues", "सप्लायरलाई तिर्न बाँकी")}`}
            icon={Wallet}
            variant="warning"
          />
          <StatCard
            label={t("Active Suppliers", "सक्रिय सप्लायरहरू")}
            value={`${suppliers.length} Vendors`}
            subtitle={t("Registered purchase partners", "दर्ता भएका बिक्रेता")}
            icon={Truck}
            variant="brand"
          />
          <StatCard
            label={t("Settled Accounts", "चुक्ता हिसाब")}
            value={`${suppliers.length - owedCount} Vendors`}
            subtitle={t("Zero balance accounts", "कुनै रकम बाँकी नभएको")}
            icon={Banknote}
            variant="success"
          />
        </div>
      </SummaryDisclosure>

      {suppliers.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search name, phone or address…", "नाम, फोन वा ठेगाना खोज्नुहोस्…")}
              aria-label={t("Search suppliers", "सप्लायर खोज्नुहोस्")}
              className="pr-9 pl-10"
            />
            {query && (
              <button
                type="button"
                aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
                onClick={() => { setQuery(""); searchRef.current?.focus(); }}
                className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <Button
            variant={filter === "owed" ? "secondary" : "outline"}
            onClick={() => setFilter((f) => (f === "owed" ? "all" : "owed"))}
            aria-pressed={filter === "owed"}
          >
            {t("Owed", "बाँकी")} ({owedCount})
          </Button>
          <Button
            variant={filter === "settled" ? "secondary" : "outline"}
            onClick={() => setFilter((f) => (f === "settled" ? "all" : "settled"))}
            aria-pressed={filter === "settled"}
          >
            {t("Settled", "चुक्ता")}
          </Button>
        </div>
      )}

      {suppliers.length > 0 && <p role="status" className="text-sm text-ink-muted">
        {t(`Showing ${visibleSuppliers.length} of ${filtered.length} suppliers`, `${filtered.length} मध्ये ${visibleSuppliers.length} सप्लायर`)}
      </p>}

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
          title={t("No supplier matches your search", "कुनै सप्लायर भेटिएन")}
          description={t("Try another name, phone or address, or clear the filters.", "अर्को नाम, फोन वा ठेगाना खोज्नुहोस् वा फिल्टर हटाउनुहोस्।")}
          className="py-10"
        ><Button variant="outline" onClick={clearFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button></EmptyState>
      ) : (
        <ul aria-label={t("Supplier accounts", "सप्लायर खाताहरू")} className="space-y-2">
          {visibleSuppliers.map((supplier) => (
            <li key={supplier.id}>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink ring-1 ring-brand/15">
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
                        <History size={11} /> last lot {formatDate(supplier.lastPurchaseAt)}
                      </span>
                    )}
                  </span>
                </button>

                <div className="flex w-full items-center justify-between gap-2 border-t border-border/40 pt-2 sm:w-auto sm:border-0 sm:pt-0">
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-muted-foreground">{t("Purchased", "खरिद")} {formatNPR(supplier.totalBought)}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Link href={`/inventory?supplier=${encodeURIComponent(supplier.id)}`} className="inline-flex min-h-9 items-center rounded-xl border border-border px-3 text-xs font-medium hover:bg-surface-muted">{t("Products", "सामान")}</Link>
                    <BalanceBadge balance={supplier.balance} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPayId(supplier.id)}
                      disabled={supplier.balance <= 0.01}
                      title={supplier.balance <= 0.01 ? "Nothing owed to this supplier" : undefined}
                    >
                      <Banknote /> Pay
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

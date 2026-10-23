"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  Bike,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Loader2,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Truck,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import type { CustomerOption, DeliveryLogData, DeliveryItemData, ProductCardData } from "@/lib/types";
import { formatDateTime, formatDate, formatNPR, formatTime } from "@/lib/format";
import { NprFlow } from "@/components/number-flow";
import {
  createDeliveryLog,
  deleteDeliveryLog,
  updateDeliveryStatus,
  setDeliveryProof,
  settleDelivery,
  returnDelivery,
  cancelDelivery,
} from "@/actions/shop-actions";
import { PageHeader } from "@/components/page-header";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";

/* ── Status helpers ──────────────────────────────────────────────── */

/** Safe numeric coercion using the parse helper — returns 0 for invalid/empty input. */
function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

function phoneToWa(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `977${digits}`;
  return digits;
}

type StatusFilter = "ALL" | "TODAY" | "OVERDUE" | "UPCOMING" | DeliveryLogData["status"];

const STATUS_VARIANT: Record<string, "warning" | "info" | "success" | "destructive" | "muted"> = {
  PENDING: "muted",
  ASSIGNED: "info",
  LOADED: "info",
  IN_TRANSIT: "warning",
  DELIVERED: "info",
  SETTLED: "success",
  RETURNED: "destructive",
  CANCELLED: "destructive",
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending",
  ASSIGNED: "Assigned",
  LOADED: "Loaded",
  IN_TRANSIT: "In Transit",
  DELIVERED: "Delivered",
  SETTLED: "Settled",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
};

const NEXT_ACTION: Record<string, { status: string; label: string } | undefined> = {
  PENDING: { status: "ASSIGNED", label: "Assign Driver" },
  ASSIGNED: { status: "LOADED", label: "Mark Loaded" },
  LOADED: { status: "IN_TRANSIT", label: "Start Delivery" },
  IN_TRANSIT: { status: "DELIVERED", label: "Mark Delivered" },
};

const STATUS_COLORS: Record<string, string> = {
  PENDING: "border-l-gray-400",
  ASSIGNED: "border-l-blue-400",
  LOADED: "border-l-indigo-400",
  IN_TRANSIT: "border-l-amber-400",
  DELIVERED: "border-l-green-400",
  SETTLED: "border-l-green-600",
  RETURNED: "border-l-red-400",
  CANCELLED: "border-l-gray-500",
};

function isOverdue(log: DeliveryLogData): boolean {
  if (!log.scheduledAt) return false;
  if (["SETTLED", "RETURNED", "CANCELLED"].includes(log.status)) return false;
  return new Date(log.scheduledAt) < new Date();
}

function isToday(log: DeliveryLogData): boolean {
  const d = log.scheduledAt ? new Date(log.scheduledAt) : new Date(log.createdAt);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function isUpcoming(log: DeliveryLogData): boolean {
  if (!log.scheduledAt) return false;
  if (["SETTLED", "RETURNED", "CANCELLED"].includes(log.status)) return false;
  const d = new Date(log.scheduledAt);
  const now = new Date();
  return d > now && d <= new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
}

/* ── Main component ──────────────────────────────────────────────── */

export default function DeliveryClient({
  logs,
  customers,
  products,
}: {
  logs: DeliveryLogData[];
  customers: CustomerOption[];
  products: ProductCardData[];
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeliveryLogData | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [proofTarget, setProofTarget] = useState<DeliveryLogData | null>(null);
  const [settleTarget, setSettleTarget] = useState<DeliveryLogData | null>(null);
  const [returnTarget, setReturnTarget] = useState<DeliveryLogData | null>(null);
  // Per-card item-table override; unset cards default to expanded for short lists.
  const [itemsExpanded, setItemsExpanded] = useState<Record<string, boolean>>({});

  function getStatusLabel(s: string): string {
    switch (s) {
      case "ALL":
        return t("All", "सबै");
      case "TODAY":
        return t("Today", "आज");
      case "OVERDUE":
        return t("Overdue", "ढिला");
      case "UPCOMING":
        return t("Upcoming", "आगामी");
      case "PENDING":
        return t("Pending", "बाँकी");
      case "ASSIGNED":
        return t("Assigned", "खटाइएको");
      case "LOADED":
        return t("Loaded", "लोड भएको");
      case "IN_TRANSIT":
        return t("In Transit", "बाटोमा");
      case "DELIVERED":
        return t("Delivered", "डेलिभर");
      case "SETTLED":
        return t("Settled", "हिसाब मिल्यो");
      case "RETURNED":
        return t("Returned", "फिर्ता");
      case "CANCELLED":
        return t("Cancelled", "रद्द");
      default:
        return STATUS_LABEL[s] ?? s;
    }
  }

  function getNextActionLabel(status: string): string {
    switch (status) {
      case "ASSIGNED":
        return t("Assign Driver", "चालक खटाउनुहोस्");
      case "LOADED":
        return t("Mark Loaded", "लोड भयो");
      case "IN_TRANSIT":
        return t("Start Delivery", "डेलिभरी सुरु");
      case "DELIVERED":
        return t("Mark Delivered", "डेलिभर भयो");
      default:
        return status;
    }
  }

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = {
      ALL: logs.length,
      TODAY: 0,
      OVERDUE: 0,
      UPCOMING: 0,
      PENDING: 0,
      ASSIGNED: 0,
      LOADED: 0,
      IN_TRANSIT: 0,
      DELIVERED: 0,
      SETTLED: 0,
      RETURNED: 0,
      CANCELLED: 0,
    };
    for (const l of logs) {
      if (l.status in c) c[l.status as StatusFilter]++;
      if (isToday(l)) c.TODAY++;
      if (isOverdue(l)) c.OVERDUE++;
      if (isUpcoming(l)) c.UPCOMING++;
    }
    return c;
  }, [logs]);

  const visible = useMemo(() => {
    let list: DeliveryLogData[];
    switch (filter) {
      case "ALL":
        list = logs;
        break;
      case "TODAY":
        list = logs.filter(isToday);
        break;
      case "OVERDUE":
        list = logs.filter(isOverdue);
        break;
      case "UPCOMING":
        list = logs.filter(isUpcoming);
        break;
      default:
        list = logs.filter((l) => l.status === filter);
        break;
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        l.destinationClient.toLowerCase().includes(q) ||
        (l.customerName ?? "").toLowerCase().includes(q) ||
        (l.driverName ?? "").toLowerCase().includes(q) ||
        (l.driverPhone ?? "").toLowerCase().includes(q) ||
        (l.vehicleNumber ?? "").toLowerCase().includes(q) ||
        (l.customerAddress ?? "").toLowerCase().includes(q) ||
        l.itemsSummary.toLowerCase().includes(q),
    );
  }, [logs, filter, search]);

  const advanceBusyRef = useRef<string | null>(null);

  async function advance(log: DeliveryLogData, status: string) {
    // Touch buttons fire two taps before the first response lands — gate so a
    // double-tap can't push the same status twice (two "started" timestamps).
    if (advanceBusyRef.current) return;
    advanceBusyRef.current = log.id;
    try {
      const response = await updateDeliveryStatus(log.id, status);
      if (response.ok) toast.success(`${log.destinationClient} → ${STATUS_LABEL[status] ?? status}`);
      else toast.error(response.error);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      advanceBusyRef.current = null;
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    let response: Awaited<ReturnType<typeof deleteDeliveryLog>>;
    try {
      response = await deleteDeliveryLog(deleteTarget.id);
    } catch (error) {
      toast.error(errorMessage(error));
      setDeleteBusy(false);
      return;
    }
    setDeleteBusy(false);
    if (response.ok) {
      toast.success(t(`Delivery to ${deleteTarget.destinationClient} deleted.`, `${deleteTarget.destinationClient} को डेलिभरी मेटियो.`));
      setDeleteTarget(null);
    } else {
      toast.error(response.error);
    }
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title={t("Deliveries", "डेलिभरी")}
        subtitle={t("Track every wholesale dispatch from the shop until the money is settled.", "थोक ढुवानी सेटल नहुँदासम्म ट्र्याक गर्नुहोस्.")}
        icon={<Truck size={22} />}
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* ── List ──────────────────────────────────────── */}
        <section className="min-w-0 lg:col-start-2 lg:row-start-1">
          {/* Quick search input */}
          <div className="relative mb-3">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Search by client, driver, phone, address, vehicle…", "ग्राहक, चालक, फोन, ठेगाना वा गाडीले खोज्नुहोस्…")}
              className="h-9 pl-9 pr-8 text-sm"
              aria-label={t("Search deliveries", "डेलिभरी खोज्नुहोस्")}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-muted"
                title={t("Clear delivery search", "खोजी खाली गर्नुहोस्")}
                aria-label={t("Clear delivery search", "खोजी खाली गर्नुहोस्")}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Filter chips — status chips with nothing to show stay hidden until active */}
          <div className="flex gap-1.5 overflow-x-auto pb-1.5 touch-pan-x scrollbar-none">
            {(["ALL", "TODAY", "OVERDUE", "UPCOMING", "PENDING", "ASSIGNED", "LOADED", "IN_TRANSIT", "DELIVERED", "SETTLED", "RETURNED", "CANCELLED"] as StatusFilter[])
              .filter((s) => s === "ALL" || counts[s] > 0 || filter === s)
              .map((s) => (
              <Chip
                key={s}
                type="button"
                pressed={filter === s}
                tone={s === "OVERDUE" && counts.OVERDUE > 0 ? "danger" : "brand"}
                onClick={() => setFilter(s)}
                className="shrink-0 coarse:min-h-9"
              >
                {getStatusLabel(s)} ({counts[s]})
              </Chip>
            ))}
          </div>

          {/* Delivery cards */}
          <div className="mt-4 space-y-3">
            {visible.length === 0 ? (
              <EmptyState
                icon={<Bike size={26} />}
                title={
                  search
                    ? `No deliveries matching "${search}"`
                    : filter === "OVERDUE"
                      ? "No overdue deliveries"
                      : filter === "TODAY"
                        ? "Nothing scheduled for today"
                        : filter === "UPCOMING"
                          ? "No upcoming deliveries this week"
                          : filter === "ALL"
                            ? "No dispatches recorded yet"
                            : `No deliveries with status "${getStatusLabel(filter)}"`
                }
                description={
                  filter === "ALL" && !search
                    ? "Log a dispatch with the New Delivery form — track it from the shop door to settled cash."
                    : undefined
                }
              >
                {search && (
                  <Button variant="outline" size="sm" onClick={() => setSearch("")} className="coarse:min-h-10">
                    Clear search
                  </Button>
                )}
              </EmptyState>
            ) : (
              visible.map((log) => {
                const next = NEXT_ACTION[log.status];
                const expanded = itemsExpanded[log.id] ?? log.items.length <= 3;
                const overdue = isOverdue(log);
                return (
                  <div
                    key={log.id}
                    className={cn(
                      "card border-l-4 p-4 transition-shadow hover:shadow-md",
                      STATUS_COLORS[log.status],
                      overdue && "ring-1 ring-red-300",
                    )}
                  >
                    {/* Header row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-base font-bold text-foreground">{log.destinationClient}</p>
                          {log.customerName && (
                            <Badge variant="info" className="text-xs">
                              <UserRound size={10} className="mr-0.5" />
                              Khata
                            </Badge>
                          )}
                          {overdue && (
                            <Badge variant="destructive" className="text-xs">
                              OVERDUE
                            </Badge>
                          )}
                        </div>

                        {/* Driver info row */}
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1 font-medium text-foreground/90">
                            <Truck size={12} className="text-muted-foreground shrink-0" />
                            {log.driverName}
                            {log.vehicleNumber && <span className="font-mono text-muted-foreground">({log.vehicleNumber})</span>}
                          </span>
                          {log.driverPhone && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <a
                                href={`tel:${log.driverPhone}`}
                                className="inline-flex items-center gap-0.5 text-primary hover:underline coarse:min-h-8"
                                title={t("Call driver", "चालकलाई फोन गर्नुहोस्")}
                              >
                                <Phone size={10} />
                                {log.driverPhone}
                              </a>
                              <a
                                href={`https://wa.me/${phoneToWa(log.driverPhone)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-600 hover:text-emerald-700 coarse:p-1"
                                title={t("WhatsApp driver", "चालकलाई WhatsApp गर्नुहोस्")}
                                aria-label={t("WhatsApp driver", "चालकलाई WhatsApp गर्नुहोस्")}
                              >
                                <MessageCircle size={11} />
                              </a>
                            </span>
                          )}
                          {log.scheduledAt && (
                            <span className="whitespace-nowrap">
                              · Due {formatDate(log.scheduledAt)}
                            </span>
                          )}
                          <span>· Logged {formatTime(log.createdAt)}</span>
                        </div>

                        {/* Customer info if linked */}
                        {(log.customerName || log.customerPhone || log.customerAddress) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                            {log.customerName && <span className="font-medium text-foreground/80">{log.customerName}</span>}
                            {log.customerPhone && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <a
                                  href={`tel:${log.customerPhone}`}
                                  className="inline-flex items-center gap-0.5 text-primary hover:underline coarse:min-h-8"
                                  title={t("Call customer", "ग्राहकलाई फोन गर्नुहोस्")}
                                >
                                  <Phone size={10} />
                                  {log.customerPhone}
                                </a>
                                <a
                                  href={`https://wa.me/${phoneToWa(log.customerPhone)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-emerald-600 hover:text-emerald-700 coarse:p-1"
                                  title={t("WhatsApp customer", "ग्राहकलाई WhatsApp गर्नुहोस्")}
                                  aria-label={t("WhatsApp customer", "ग्राहकलाई WhatsApp गर्नुहोस्")}
                                >
                                  <MessageCircle size={11} />
                                </a>
                              </span>
                            )}
                            {log.customerAddress && <span>· {log.customerAddress}</span>}
                            {log.customerBalance > 0 && (
                              <span className="font-semibold text-rose-600">
                                · Khata: {formatNPR(log.customerBalance)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-foreground">{formatNPR(log.totalValue)}</span>
                        <Badge variant={STATUS_VARIANT[log.status] ?? "muted"}>{getStatusLabel(log.status)}</Badge>
                      </div>
                    </div>

                    {/* Items summary */}
                    <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm text-foreground/90">{log.itemsSummary}</p>

                    {/* Expandable line items */}
                    {log.items.length > 0 && (
                      <button
                        type="button"
                        className="mt-2 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                        onClick={() => setItemsExpanded((prev) => ({ ...prev, [log.id]: !expanded }))}
                      >
                        {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        {expanded ? "Hide" : "Show"} {log.items.length} item{log.items.length !== 1 ? "s" : ""}
                      </button>
                    )}
                    {expanded && log.items.length > 0 && (
                      <div className="mt-2 rounded-lg border border-border">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-border bg-muted/50 text-left text-muted-foreground">
                              <th className="px-2 py-1.5 font-semibold">Product</th>
                              <th className="px-2 py-1.5 text-right font-semibold">Qty</th>
                              <th className="px-2 py-1.5 text-right font-semibold">Price</th>
                              <th className="px-2 py-1.5 text-right font-semibold">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {log.items.map((item) => (
                              <tr key={item.id} className="border-b border-border/50 last:border-0">
                                <td className="px-2 py-1.5 font-medium">{item.productName}</td>
                                <td className="px-2 py-1.5 text-right">
                                  {item.quantity} {item.unitName || item.productBaseUnit}
                                </td>
                                <td className="px-2 py-1.5 text-right">{formatNPR(item.unitPrice)}</td>
                                <td className="px-2 py-1.5 text-right font-semibold">{formatNPR(item.subtotal)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Timestamps */}
                    {(log.startedAt || log.deliveredAt) && (
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                        {log.startedAt && (
                          <span className="flex items-center gap-1">
                            <Clock size={11} /> Departed: {formatDateTime(log.startedAt)}
                          </span>
                        )}
                        {log.deliveredAt && (
                          <span className="flex items-center gap-1">
                            <CheckCircle2 size={11} /> Delivered: {formatDateTime(log.deliveredAt)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Settlement notes */}
                    {log.settlementNotes && (
                      <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800 dark:bg-green-950 dark:text-green-200">
                        <Banknote size={12} className="mr-1 inline align-[-2px]" />
                        {log.settlementNotes}
                      </p>
                    )}

                    {/* Delivery notes */}
                    {log.deliveryNotes && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                        <FileText size={12} className="mr-1 inline" />
                        {log.deliveryNotes}
                      </p>
                    )}

                    {/* Proof of delivery indicator */}
                    {log.proofOfDelivery && (
                      <p className="mt-2 flex items-center gap-1 text-xs font-medium text-green-600">
                        <CheckCircle2 size={12} /> {t("Proof recorded", "प्रमाण दर्ता भयो")}
                      </p>
                    )}

                    {/* Actions */}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {next && log.status !== "IN_TRANSIT" && (
                        <Button
                          variant={log.status === "PENDING" || log.status === "ASSIGNED" ? "outline" : "default"}
                          className="h-9 text-xs coarse:min-h-10"
                          onClick={() => advance(log, next.status)}
                        >
                          <PackageCheck size={14} />
                          {getNextActionLabel(next.status)}
                        </Button>
                      )}
                      {log.status === "IN_TRANSIT" && (
                        <>
                          <Button
                            variant="default"
                            className="h-9 text-xs coarse:min-h-10"
                            onClick={() => setProofTarget(log)}
                          >
                            <CheckCircle2 size={14} /> {t("Deliver with Proof", "प्रमाणसहित डेलिभर")}
                          </Button>
                          <Button
                            variant="outline"
                            className="h-9 text-xs coarse:min-h-10"
                            onClick={() => advance(log, "DELIVERED")}
                          >
                            <PackageCheck size={14} /> {t("Quick Deliver", "छिटो डेलिभर")}
                          </Button>
                        </>
                      )}
                      {log.status === "DELIVERED" && (
                        <Button variant="default" className="h-9 text-xs coarse:min-h-10" onClick={() => setSettleTarget(log)}>
                          <Banknote size={14} /> {t("Settle Payment", "भुक्तानी मिलाउनुहोस्")}
                        </Button>
                      )}
                      {!["SETTLED", "RETURNED", "CANCELLED"].includes(log.status) && (
                        <Button
                          variant="ghost"
                          className="h-9 text-xs text-amber-600 hover:bg-amber-50 hover:text-amber-700 coarse:min-h-10"
                          onClick={() => setReturnTarget(log)}
                        >
                          <RotateCcw size={14} /> {t("Return", "फिर्ता")}
                        </Button>
                      )}
                      {!["SETTLED", "RETURNED", "CANCELLED"].includes(log.status) && (
                        <Button
                          variant="ghost"
                          className="h-9 text-xs text-red-600 hover:bg-red-50 hover:text-red-700 coarse:min-h-10"
                          onClick={() => setDeleteTarget(log)}
                        >
                          <Trash2 size={14} /> {t("Delete", "मेटाउनुहोस्")}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* ── Form ──────────────────────────────────────── */}
        <section className="card h-fit self-start p-5 lg:col-start-1 lg:row-start-1">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <Truck size={18} /> {t("New Dispatch", "नयाँ ढुवानी")}
          </h2>
          <DispatchForm customers={customers} products={products} />
        </section>
      </div>

      {/* ── Delete dialog ────────────────────────────────────── */}
      <Dialog open={!!deleteTarget} onOpenChange={(next) => !next && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("Delete delivery to", "डेलिभरी मेटाउनुहोस्")} {deleteTarget?.destinationClient}?</DialogTitle>
            <DialogDescription>
              {t("Stock will be returned to inventory. If the goods were already delivered, use Return or Settle instead.", "सामान स्टकमा फर्किन्छ। पहिले नै डेलिभर भएको भए फिर्ता वा सेटल प्रयोग गर्नुहोस्.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>{t("Cancel", "रद्द")}</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteBusy}>
              {deleteBusy ? <Loader2 className="animate-spin" /> : <Trash2 />} {t("Delete", "मेटाउनुहोस्")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Proof of delivery dialog ─────────────────────────── */}
      {proofTarget && (
        <ProofDialog
          log={proofTarget}
          onClose={() => setProofTarget(null)}
          onComplete={() => {
            setProofTarget(null);
            router.refresh();
          }}
        />
      )}

      {/* ── Settlement dialog ────────────────────────────────── */}
      {settleTarget && (
        <SettleDialog
          log={settleTarget}
          onClose={() => setSettleTarget(null)}
          onComplete={() => {
            setSettleTarget(null);
            router.refresh();
          }}
        />
      )}

      {/* ── Return dialog ────────────────────────────────────── */}
      {returnTarget && (
        <ReturnDialog
          log={returnTarget}
          onClose={() => setReturnTarget(null)}
          onComplete={() => {
            setReturnTarget(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/* ── Dispatch Form ──────────────────────────────────────────────── */

function DispatchForm({
  customers,
  products,
}: {
  customers: CustomerOption[];
  products: ProductCardData[];
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [manualDestination, setManualDestination] = useState("");
  const [useManual, setUseManual] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [itemsSummary, setItemsSummary] = useState("");
  const [totalValue, setTotalValue] = useState("");
  const [selectedItems, setSelectedItems] = useState<
    { productId: string; productName: string; quantity: string; unit: string; price: number }[]
  >([]);
  const [productSearch, setProductSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;

  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return [];
    const q = productSearch.toLowerCase();
    return products
      .filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
      .filter((p) => p.wholesalePrice > 0)
      .filter((p) => !selectedItems.some((s) => s.productId === p.id))
      .slice(0, 5);
  }, [products, productSearch, selectedItems]);

  function addItem(product: ProductCardData) {
    setSelectedItems((prev) => [
      ...prev,
      { productId: product.id, productName: product.name, quantity: "1", unit: product.baseUnit, price: product.wholesalePrice },
    ]);
    setProductSearch("");
  }

  function removeItem(idx: number) {
    setSelectedItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateItemQty(idx: number, qty: string) {
    setSelectedItems((prev) => prev.map((item, i) => (i === idx ? { ...item, quantity: qty } : item)));
  }

  function computeTotal(): number {
    let total = 0;
    for (const item of selectedItems) {
      const qty = parseFloat(item.quantity);
      if (!isNaN(qty) && qty > 0) total += qty * item.price;
    }
    return total;
  }

  function getDestination(): string {
    if (selectedCustomer) return selectedCustomer.name;
    if (useManual && manualDestination.trim()) return manualDestination.trim();
    return "";
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!driverName.trim()) errs.driver = "Driver name is required.";
    if (!getDestination()) errs.destination = "Select a customer or type a destination name.";
    if (selectedItems.length === 0 && !itemsSummary.trim()) errs.items = "Add products or enter an items summary.";
    if (selectedItems.length > 0) {
      for (const item of selectedItems) {
        const q = parseInputNumber(item.quantity);
        if ("error" in q) {
          errs.items = "Every item needs a valid quantity.";
          break;
        }
        if (q.value <= 0) {
          errs.items = "Quantities must be greater than zero.";
          break;
        }
      }
    }
    if (totalValue.trim() !== "") {
      const parsed = parseInputNumber(totalValue);
      if ("error" in parsed) errs.value = parsed.error;
      else if (parsed.value < 0) errs.value = "Value cannot be negative.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    setSubmitting(true);

    const computedTotal = selectedItems.length > 0 ? computeTotal() : num(totalValue);
    // The typed summary is the driver's own note — keep it and append the
    // product list, never silently replace what they wrote.
    const typedSummary = itemsSummary.trim();
    const autoSummary = selectedItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ");
    const summary =
      selectedItems.length > 0
        ? typedSummary && typedSummary !== autoSummary
          ? `${typedSummary}; ${autoSummary}`
          : autoSummary
        : typedSummary;

    const destination = getDestination();

    let response: Awaited<ReturnType<typeof createDeliveryLog>>;
    try {
      response = await createDeliveryLog({
        driverName,
        driverPhone: driverPhone || null,
        vehicleNumber: vehicleNumber || null,
        destinationClient: destination,
        customerId: customerId || null,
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
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (response.ok) {
      toast.success(t(`Dispatch to ${destination} logged — status PENDING.`, `${destination} को ढुवानी दर्ता भयो — स्थिति PENDING.`));
      setDriverName("");
      setDriverPhone("");
      setVehicleNumber("");
      setCustomerId(null);
      setManualDestination("");
      setUseManual(false);
      setScheduledAt("");
      setItemsSummary("");
      setTotalValue("");
      setSelectedItems([]);
      setErrors({});
    } else {
      toast.error(response.error);
    }
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3">
      {/* Driver */}
      <FormField label={t("Driver name *", "चालकको नाम *")} htmlFor="d-driver" error={errors.driver}>
        <Input
          id="d-driver"
          value={driverName}
          onChange={(e) => { setDriverName(e.target.value); setErrors((p) => ({ ...p, driver: "" })); }}
          placeholder={t("e.g., Father", "जस्तै, बुवा")}
          aria-invalid={!!errors.driver}
          required
        />
      </FormField>

      {/* Driver phone & vehicle */}
      <div className="grid grid-cols-2 gap-2">
        <FormField label={t("Driver phone", "चालकको फोन")} htmlFor="d-phone">
          <Input id="d-phone" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} inputMode="tel" placeholder={t("Optional", "ऐच्छिक")} />
        </FormField>
        <FormField label={t("Vehicle #", "गाडी नं.")} htmlFor="d-vehicle">
          <Input id="d-vehicle" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="e.g., Ba 12 Pa 3456" />
        </FormField>
      </div>

      {/* Destination */}
      <FormField label={t("Destination *", "गन्तव्य *")} error={errors.destination}>
        {customers.length > 0 && (
          <div className="mb-2 flex items-center gap-2">
            <Button
              type="button"
              variant={!useManual ? "default" : "outline"}
              onClick={() => { setUseManual(false); setManualDestination(""); setErrors((p) => ({ ...p, destination: "" })); }}
            >
              <UserRound size={16} /> From Khata
            </Button>
            <Button
              type="button"
              variant={useManual ? "default" : "outline"}
              onClick={() => { setUseManual(true); setCustomerId(null); setErrors((p) => ({ ...p, destination: "" })); }}
            >
              <MapPin size={16} /> Manual
            </Button>
          </div>
        )}

        {!useManual && customers.length > 0 ? (
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1">
              {customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    customerId === c.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-muted/50 text-muted-foreground hover:bg-muted",
                  )}
                  onClick={() => {
                    setCustomerId(c.id);
                    setManualDestination("");
                    setErrors((p) => ({ ...p, destination: "" }));
                  }}
                >
                  {c.name}
                  {c.currentBalance > 0 && (
                    <span className="ml-1 opacity-60">{formatNPR(c.currentBalance)}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Input
            id="d-destination"
            value={manualDestination}
            onChange={(e) => {
              setManualDestination(e.target.value);
              setErrors((p) => ({ ...p, destination: "" }));
            }}
            placeholder={t("e.g., Bishal Store, Dumkibas", "जस्तै, विशाल स्टोर, डुम्किबास")}
            aria-invalid={!!errors.destination}
          />
        )}

        {selectedCustomer && (
          <div className="mt-1.5 rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
            {selectedCustomer.address && <span>{selectedCustomer.address}</span>}
            {selectedCustomer.phone && <span> · {selectedCustomer.phone}</span>}
            {selectedCustomer.currentBalance > 0 && (
              <span className="ml-1 font-semibold text-amber-700">
                · Outstanding: {formatNPR(selectedCustomer.currentBalance)}
              </span>
            )}
          </div>
        )}
      </FormField>

      {/* Scheduled date */}
      <FormField label={t("Scheduled delivery date", "तोकिएको मिति")} htmlFor="d-scheduled" hint={t("Optional — for planning", "ऐच्छिक — योजनाका लागि")}>
        <Input
          id="d-scheduled"
          type="date"
          value={scheduledAt}
          onChange={(e) => setScheduledAt(e.target.value)}
          min={new Date().toISOString().split("T")[0]}
        />
      </FormField>

      {/* Products */}
      <FormField label={t("Add products", "सामान थप्नुहोस्")} hint={t("Search by name", "नामले खोज्नुहोस्")}>
        <Input
          value={productSearch}
          onChange={(e) => setProductSearch(e.target.value)}
          placeholder={t("Search products...", "सामान खोज्नुहोस्...")}
                        aria-label={t("Search products to add", "थप्ने सामान खोज्नुहोस्")}
        />
        {filteredProducts.length > 0 && (
          <div className="mt-1 rounded-lg border border-border bg-popover max-h-40 overflow-y-auto">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent"
                onClick={() => addItem(p)}
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-muted-foreground">
                  {formatNPR(p.wholesalePrice)} / {p.baseUnit} · Stock: {p.stockQuantity}
                </span>
              </button>
            ))}
          </div>
        )}
      </FormField>

      {/* Selected items */}
      {selectedItems.length > 0 && (
        <div className="rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-muted-foreground">
                <th className="px-2 py-1.5">Product</th>
                <th className="px-2 py-1.5 w-20 text-right">Qty</th>
                <th className="px-2 py-1.5 text-right">Price</th>
                <th className="px-2 py-1.5 w-8"></th>
              </tr>
            </thead>
            <tbody>
              {selectedItems.map((item, idx) => (
                <tr key={item.productId} className="border-b border-border/50 last:border-0">
                  <td className="px-2 py-1.5 font-medium">{item.productName}</td>
                  <td className="px-2 py-1.5 text-right">
                    <Input
                      type="number"
                      inputMode="decimal"
                      min="0.01"
                      step="any"
                      value={item.quantity}
                      onChange={(e) => updateItemQty(idx, e.target.value)}
                      aria-label={`Quantity of ${item.productName}`}
                      aria-invalid={!!errors.items}
                      className="h-8 w-20 rounded border border-border bg-background px-1.5 py-0.5 text-right text-xs"
                    />
                  </td>
                  <td className="px-2 py-1.5 text-right">{formatNPR(item.price)}</td>
                  <td className="px-2 py-1.5 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove line ${idx + 1}`}
                      className="text-destructive hover:text-destructive"
                      onClick={() => removeItem(idx)}
                    >
                      <XCircle size={14} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-between border-t border-border bg-muted/30 px-3 py-1.5 text-xs font-bold">
            <span>Total</span>
            <NprFlow value={computeTotal()} className="text-xs font-bold" willChange />
          </div>
          {errors.items && selectedItems.length > 0 && (
            <p role="alert" className="border-t border-border px-3 py-1.5 text-xs text-destructive">
              {errors.items}
            </p>
          )}
        </div>
      )}

      {/* Items summary (free text fallback) */}
      <FormField label={t("Items summary *", "सामानको विवरण *")} htmlFor="d-items" error={errors.items}>
        <Textarea
          id="d-items"
          value={itemsSummary}
          onChange={(e) => { setItemsSummary(e.target.value); setErrors((p) => ({ ...p, items: "" })); }}
          className="min-h-[80px] resize-y"
          placeholder={selectedItems.length > 0 ? "Auto-filled from products above" : "e.g., 5 sacks rice, 2 cartons oil"}
          aria-invalid={!!errors.items}
        />
      </FormField>

      {/* Total value */}
      <FormField
        label={t("Total estimated value (Rs.)", "कुल अनुमानित मूल्य (रु.)")}
        htmlFor="d-value"
        error={errors.value}
        hint={selectedItems.length > 0 ? `Auto: ${formatNPR(computeTotal())}` : "Optional — used for reference"}
      >
        <Input
          id="d-value"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={totalValue}
          onChange={(e) => { setTotalValue(e.target.value); setErrors((p) => ({ ...p, value: "" })); }}
          placeholder="0.00"
          disabled={selectedItems.length > 0}
          aria-invalid={!!errors.value}
        />
      </FormField>

      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? <Loader2 className="animate-spin" /> : <Plus />} Log Dispatch
      </Button>
    </form>
  );
}

/* ── Proof of Delivery Dialog ────────────────────────────────────── */

function ProofDialog({
  log,
  onClose,
  onComplete,
}: {
  log: DeliveryLogData;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { t } = useLanguage();
  const [proof, setProof] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!proof.trim()) {
      toast.error(t("Enter proof of delivery (signature, OTP, or notes).", "डेलिभरीको प्रमाण लेख्नुहोस् (OTP, सही वा कैफियत)."));
      return;
    }
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof setDeliveryProof>>;
    try {
      response = await setDeliveryProof(log.id, proof.trim(), notes);
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (response.ok) {
      toast.success(t(`Delivery to ${log.destinationClient} confirmed.`, `${log.destinationClient} को डेलिभरी पुष्टि भयो.`));
      onComplete();
    } else {
      toast.error(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 size={18} /> Confirm Delivery
          </DialogTitle>
          <DialogDescription>
            Record proof of delivery for {log.destinationClient}. This marks the delivery as DELIVERED.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <FormField label={t("Proof of delivery *", "डेलिभरीको प्रमाण *")} hint={t("OTP, signature description, or recipient name", "OTP, सहीको विवरण वा लिनेको नाम")}>
            <Input
              value={proof}
              onChange={(e) => setProof(e.target.value)}
              placeholder={t("e.g., OTP 1234, Received by Ram", "जस्तै, OTP 1234, रामले लिनुभयो")}
              autoFocus
            />
          </FormField>
          <FormField label={t("Delivery notes", "डेलिभरी कैफियत")} hint={t("Optional — damages, short items, etc.", "ऐच्छिक — बिग्रेका/कम सामान आदि.")}>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("e.g., 2 items damaged, partial delivery", "जस्तै, २ सामान बिग्रेको, आंशिक डेलिभरी")}
              className="min-h-[60px] resize-y"
            />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>{t("Cancel", "रद्द")}</Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {t("Confirm Delivered", "डेलिभर भयो")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Settle Dialog ──────────────────────────────────────────────── */

function SettleDialog({
  log,
  onClose,
  onComplete,
}: {
  log: DeliveryLogData;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { t } = useLanguage();
  const [paymentType, setPaymentType] = useState<"CASH" | "KHATA" | "ONLINE">("CASH");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    // The server refuses a KHATA settle with no linked customer, but the
    // button said so too — never offer a click the dialog itself calls invalid.
    if (paymentType === "KHATA" && !log.customerName) return;
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof settleDelivery>>;
    try {
      response = await settleDelivery(log.id, notes, paymentType);
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (response.ok) {
      toast.success(t(`Delivery to ${log.destinationClient} settled (${paymentType}).`, `${log.destinationClient} को भुक्तानी मिल्यो (${paymentType}).`));
      onComplete();
    } else {
      toast.error(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Settle Payment", "भुक्तानी मिलाउनुहोस्")} — {log.destinationClient}</DialogTitle>
          <DialogDescription>
            Total: {formatNPR(log.totalValue)}
            {log.customerName && ` · ${log.customerName}'s khata balance: ${formatNPR(log.customerBalance)}`}
          </DialogDescription>
        </DialogHeader>
        {log.items.length === 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            This order was logged as a text summary only — settling it raises a bill with no item lines, which shows in
            Reports as revenue with no cost of goods. Itemised deliveries keep the profit figures honest.
          </p>
        )}
        <div className="space-y-3">
          <FormField label="Payment type">
            <div className="flex gap-2">
              {(["CASH", "KHATA", "ONLINE"] as const).map((t) => (
                <Button
                  key={t}
                  type="button"
                  variant={paymentType === t ? "default" : "outline"}
                  onClick={() => setPaymentType(t)}
                  className="flex-1"
                >
                  {t === "CASH" ? <Banknote size={15} /> : t === "KHATA" ? <BookOpen size={15} /> : <Smartphone size={15} />}
                  {t === "CASH" ? "Cash" : t === "KHATA" ? "Khata (Credit)" : "Online"}
                </Button>
              ))}
            </div>
          </FormField>
          {paymentType === "KHATA" ? (
            log.customerName ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                This will add {formatNPR(log.totalValue)} to {log.customerName}&apos;s khata balance, and raise a
                numbered sales bill.
              </p>
            ) : (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-200">
                {t("This delivery isn't linked to a customer, so there's no khata to add to. Pick Cash or Online, or link the customer to this order.", "यो डेलिभरी ग्राहकसँग जोडिएको छैन — खातामा थप्न मिल्दैन। नगद वा अनलाइन रोज्नुहोस् वा ग्राहक जोड्नुहोस्.")}
              </p>
            )
          ) : (
            <p className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800 dark:bg-green-950 dark:text-green-200">
              {t("Paid in full on delivery — raised as a numbered sales bill, with no change to", "डेलिभरीमै पूरा भुक्तानी — नम्बर सहितको बिल बन्छ,")}{" "}
              {log.customerName ?? t("the customer", "ग्राहक")}{t("'s khata", "को खातामा कुनै परिवर्तन छैन.")}
            </p>
          )}
          <FormField label={t("Notes", "कैफियत")} hint={t("Optional", "ऐच्छिक")}>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("e.g., Paid in full, half paid...", "जस्तै, पूरा तिरियो, आधा तिरियो...")}
            />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>{t("Cancel", "रद्द")}</Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || (paymentType === "KHATA" && !log.customerName)}
          >
            {submitting ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {t("Settle", "मिलाउनुहोस्")} {formatNPR(log.totalValue)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Return Dialog ──────────────────────────────────────────────── */

function ReturnDialog({
  log,
  onClose,
  onComplete,
}: {
  log: DeliveryLogData;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { t } = useLanguage();
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!notes.trim()) {
      toast.error(t("Enter a reason for the return.", "फिर्ताको कारण लेख्नुहोस्."));
      return;
    }
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof returnDelivery>>;
    try {
      response = await returnDelivery(log.id, notes.trim());
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (response.ok) {
      toast.success(t(`Delivery to ${log.destinationClient} returned — stock restored.`, `${log.destinationClient} को डेलिभरी फिर्ता — स्टक फर्कियो.`));
      onComplete();
    } else {
      toast.error(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-600">
            <RotateCcw size={18} /> {t("Return Delivery?", "डेलिभरी फिर्ता?")}
          </DialogTitle>
          <DialogDescription>
            {t("All", "सबै")} {log.items.length} {t("items will be restored to inventory. This action cannot be undone.", "सामान स्टकमा फर्किन्छ। यो काम फिर्ता गर्न मिल्दैन.")}
          </DialogDescription>
        </DialogHeader>
        <FormField label={t("Return reason *", "फिर्ताको कारण *")} hint={t("Why is this being returned?", "किन फिर्ता गरिँदैछ?")}>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Customer refused delivery, wrong items sent"
            className="min-h-[80px] resize-y"
          />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button variant="destructive" onClick={handleSubmit} disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Return &amp; Restore Stock
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

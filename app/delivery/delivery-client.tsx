"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { useBooksAction } from "@/components/use-books-action";
import { useEffect, useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { formatNPR, formatDateTime } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { useShopProfile } from "@/components/shop-profile";
import {
  updateDeliveryStatus,
  deleteDeliveryLog,
} from "@/actions/shop-actions";
import type { CustomerOption, DeliveryLogData, DeliveryItemData, ProductCardData } from "@/lib/types";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { StatusPill } from "@/components/status-pill";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Loader2,
  Truck,
  Bike,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  PackageCheck,
  Banknote,
  RotateCcw,
  Trash2,
  Share2,
  Copy,
  MapPin,
  MessageCircle,
  FileText,
  AlertTriangle,
  Plus,
} from "lucide-react";
import { buildDeliveryDispatchText, buildDeliveryCustomerNoticeText, whatsappLink } from "@/lib/statement";
import { toast } from "sonner";

const DispatchForm = dynamic(() => import("./dispatch-form").then((module) => module.DispatchForm));
const ProofDialog = dynamic(() => import("./delivery-dialogs").then((module) => module.ProofDialog));
const SettleDialog = dynamic(() => import("./delivery-dialogs").then((module) => module.SettleDialog));
const ReturnDialog = dynamic(() => import("./delivery-dialogs").then((module) => module.ReturnDialog));
const DeleteDeliveryDialog = dynamic(() => import("./delivery-dialogs").then((module) => module.DeleteDeliveryDialog));

type StatusFilter =
  | "ACTIVE"
  | "HISTORY"
  | "ALL"
  | "TODAY"
  | "OVERDUE"
  | "UPCOMING"
  | "PENDING"
  | "ASSIGNED"
  | "LOADED"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "SETTLED"
  | "RETURNED"
  | "CANCELLED";

const NEXT_ACTION: Record<string, { status: string; label: string } | undefined> = {
  PENDING: { status: "ASSIGNED", label: "Assign Driver" },
  ASSIGNED: { status: "LOADED", label: "Mark Loaded" },
  LOADED: { status: "IN_TRANSIT", label: "Start Delivery" },
  IN_TRANSIT: { status: "DELIVERED", label: "Mark Delivered" },
};

const ACTIVE_STATUSES = new Set(["PENDING", "ASSIGNED", "LOADED", "IN_TRANSIT"]);
const HISTORY_STATUSES = new Set(["SETTLED", "RETURNED", "CANCELLED"]);
const DELIVERY_VIEWS = ["ACTIVE", "DELIVERED", "HISTORY"] as const;
const DELIVERY_STAGE_FILTERS = ["ALL", "TODAY", "OVERDUE", "UPCOMING", "PENDING", "ASSIGNED", "LOADED", "IN_TRANSIT", "SETTLED", "RETURNED", "CANCELLED"] as const;

function isOverdue(log: DeliveryLogData): boolean {
  if (!ACTIVE_STATUSES.has(log.status)) return false;
  if (!log.scheduledAt) return false;
  const now = new Date();
  const scheduled = new Date(log.scheduledAt);
  return scheduled.setHours(23, 59, 59, 999) < now.getTime();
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
  if (!ACTIVE_STATUSES.has(log.status)) return false;
  if (!log.scheduledAt) return false;
  const d = new Date(log.scheduledAt);
  const now = new Date();
  const sevenDays = new Date();
  sevenDays.setDate(sevenDays.getDate() + 7);
  return d > now && d <= sevenDays;
}

export default function DeliveryClient({
  logs,
  customers,
  products,
}: {
  logs: DeliveryLogData[];
  customers: CustomerOption[];
  products: ProductCardData[];
}) {
  const shop = useShopProfile();
  const { t } = useLanguage();
  const router = useRouter();
  const books = useBooksAction();
  const [filter, setFilter] = useState<StatusFilter>("ACTIVE");
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [displayLimit, setDisplayLimit] = useState(60);
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  useEffect(() => { setDisplayLimit(60); }, [filter, search]);
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);
  const [dispatchBusy, setDispatchBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DeliveryLogData | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [proofTarget, setProofTarget] = useState<DeliveryLogData | null>(null);
  const [settleTarget, setSettleTarget] = useState<DeliveryLogData | null>(null);
  const [returnTarget, setReturnTarget] = useState<DeliveryLogData | null>(null);
  const [itemsExpanded, setItemsExpanded] = useState<Record<string, boolean>>({});

  function getStatusLabel(s: string): string {
    switch (s) {
      case "ACTIVE":
        return t("In progress", "चालु ढुवानी");
      case "HISTORY":
        return t("History", "पुराना ढुवानी");
      case "DELIVERED":
        return t("Delivered", "डेलिभर");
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
      case "SETTLED":
        return t("Settled", "हिसाब मिल्यो");
      case "RETURNED":
        return t("Returned", "फिर्ता");
      case "CANCELLED":
        return t("Cancelled", "रद्द");
      default:
        return s;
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
      ACTIVE: 0,
      HISTORY: 0,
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
      if (ACTIVE_STATUSES.has(l.status)) c.ACTIVE++;
      if (HISTORY_STATUSES.has(l.status)) c.HISTORY++;
      if (l.status in c) c[l.status as StatusFilter]++;
      if (isToday(l)) c.TODAY++;
      if (isOverdue(l)) c.OVERDUE++;
      if (isUpcoming(l)) c.UPCOMING++;
    }
    return c;
  }, [logs]);

  const activeCount = counts.ACTIVE;
  const unsettledValue = useMemo(() => {
    return logs
      .filter((l) => !["SETTLED", "RETURNED", "CANCELLED"].includes(l.status))
      .reduce((sum, l) => sum + (l.totalValue || 0), 0);
  }, [logs]);

  const visible = useMemo(() => {
    let list: DeliveryLogData[];
    switch (filter) {
      case "ACTIVE":
        list = logs.filter((log) => ACTIVE_STATUSES.has(log.status));
        break;
      case "HISTORY":
        list = logs.filter((log) => HISTORY_STATUSES.has(log.status));
        break;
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
        l.itemsSummary.toLowerCase().includes(q)
    );
  }, [logs, filter, search]);

  const displayed = useMemo(() => visible.slice(0, displayLimit), [visible, displayLimit]);

  const advanceBusyRef = useRef<string | null>(null);

  async function advance(log: DeliveryLogData, status: string) {
    if (advanceBusyRef.current) return;
    advanceBusyRef.current = log.id;
    setAdvancingId(log.id);
    try {
      const response = await updateDeliveryStatus(log.id, status);
      if (response.ok) toast.success(`${log.destinationClient} → ${getStatusLabel(status)}`);
      else toast.error(response.error);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      advanceBusyRef.current = null;
      setAdvancingId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const response = await deleteDeliveryLog(deleteTarget.id);
      if (response.ok) {
        toast.success(
          t(
            `Delivery to ${deleteTarget.destinationClient} deleted.`,
            `${deleteTarget.destinationClient} को डेलिभरी मेटियो.`
          )
        );
        setDeleteTarget(null);
        router.refresh();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={t("Deliveries", "डेलिभरी")}
        subtitle={t(
          "Send stock out, track its progress, and record payment when it arrives.",
          "थोक ढुवानी सेटल नहुँदासम्म ट्र्याक गर्नुहोस्।"
        )}
        icon={<Truck size={22} />}
        actions={
          <Button
            onClick={() => setIsNewDialogOpen(true)}
            className="shadow-sm"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground mr-1.5">
              <Plus size={14} className="stroke-[3]" />
            </span>
            {t("Create delivery", "नयाँ ढुवानी")}
          </Button>
        }
      />

      <SummaryDisclosure label={t("Delivery summary", "ढुवानी सारांश")}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard
            label={t("Active Dispatches", "सक्रिय ढुवानी")}
            value={activeCount}
            subtitle={`${counts.IN_TRANSIT} ${t("in transit", "बाटोमा")}`}
            variant="brand"
            icon={Truck}
          />
          <StatCard
            label={t("Today's Dispatches", "आजको ढुवानी")}
            value={counts.TODAY}
            subtitle={`${counts.DELIVERED} ${t("delivered", "डेलिभर")}`}
            variant="info"
            icon={Clock}
          />
          <StatCard
            label={t("Overdue Deliveries", "ढिला भएका")}
            value={counts.OVERDUE}
            subtitle={counts.OVERDUE > 0 ? t("Requires attention", "ध्यान दिनुहोस्") : t("All on time", "सबै समयमा")}
            variant={counts.OVERDUE > 0 ? "danger" : "default"}
            icon={AlertTriangle}
          />
          <StatCard
            label={t("Unsettled Value", "बाँकी हिसाब")}
            value={<Amount value={unsettledValue} size="xl" color="warning" weight="bold" />}
            subtitle={t("Pending cash collection", "उठाउन बाँकी नगद")}
            variant="warning"
            icon={Banknote}
          />
        </div>
      </SummaryDisclosure>

      <section aria-label={t("Delivery list", "ढुवानी सूची")}>
        <div className="min-w-0 space-y-4">
          {/* Controls: Search + Filter Pills */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <Input
                ref={searchRef}
                autoComplete="off"
                spellCheck={false}
                aria-label={t("Search deliveries", "ढुवानी खोज्नुहोस्")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(
                  "Search by client, driver, phone, vehicle…",
                  "ग्राहक, चालक, फोन वा गाडीले खोज्नुहोस्…"
                )}
                className="pl-9 pr-8"
              />
              {search && (
                <button
                  type="button"
                  aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
                  onClick={() => { setSearch(""); searchRef.current?.focus(); }}
                  className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DELIVERY_VIEWS.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={filter === status}
                onClick={() => setFilter(status)}
                className={cn(
                  "rounded-full px-3 py-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring",
                  filter === status ? "bg-brand text-brand-foreground" : "bg-surface-muted text-ink-muted hover:text-ink"
                )}
              >
                {status === "DELIVERED" ? t("Awaiting payment", "भुक्तानी बाँकी") : getStatusLabel(status)} ({counts[status]})
              </button>
            ))}
            <NativeSelect
              aria-label={t("Filter by delivery stage", "ढुवानी अवस्था छान्नुहोस्")}
              value={DELIVERY_STAGE_FILTERS.some((status) => status === filter) ? filter : ""}
              onChange={(event) => setFilter((event.target.value || "ACTIVE") as StatusFilter)}
              className="min-h-9 max-w-full rounded-xl border border-control-border bg-surface px-2 text-xs text-ink"
            >
              <option value="">{t("More stages", "थप अवस्था")}</option>
              {DELIVERY_STAGE_FILTERS.map((status) => (
                <option key={status} value={status}>{getStatusLabel(status)} ({counts[status]})</option>
              ))}
            </NativeSelect>
          </div>

          {logs.length > 0 && <p role="status" className="text-sm text-ink-muted">
            {t(`Showing ${displayed.length} of ${visible.length} deliveries`, `${visible.length} मध्ये ${displayed.length} ढुवानी`)}
          </p>}

          {/* List of Deliveries */}
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-12">
              <EmptyState
                icon={<Bike size={32} className="text-ink-muted" />}
                title={
                  search
                    ? `No deliveries matching "${search}"`
                    : filter === "OVERDUE"
                    ? "No overdue deliveries"
                    : filter === "TODAY"
                    ? "Nothing scheduled for today"
                    : filter !== "ALL"
                      ? t("No deliveries at this stage", "यो अवस्थामा कुनै ढुवानी छैन")
                      : t("No deliveries yet", "अहिलेसम्म ढुवानी छैन")
                }
                description={logs.length > 0
                  ? t("Try another search or look across all delivery stages.", "अर्को शब्द खोज्नुहोस् वा सबै अवस्थाका ढुवानी हेर्नुहोस्।")
                  : t("Create a delivery to start tracking stock and payment.", "सामान र भुक्तानी ट्र्याक गर्न ढुवानी दर्ता गर्नुहोस्।")}
              >
                {logs.length > 0 && filter !== "ALL" && <Button variant="outline" onClick={() => setFilter("ALL")}>
                  {search ? t("Search all stages", "सबै अवस्थामा खोज्नुहोस्") : t("View all deliveries", "सबै ढुवानी हेर्नुहोस्")}
                </Button>}
                {search && <Button variant="ghost" onClick={() => { setSearch(""); searchRef.current?.focus(); }}>
                  {t("Clear search", "खोजी खाली गर्नुहोस्")}
                </Button>}
              </EmptyState>
            </div>
          ) : (
            <div className="space-y-3">
              {displayed.map((log) => {
                const next = NEXT_ACTION[log.status];
                const expanded = itemsExpanded[log.id] ?? log.items.length <= 2;
                const overdue = isOverdue(log);

                return (
                  <article
                    aria-label={t(`Delivery to ${log.destinationClient}`, `${log.destinationClient} को ढुवानी`)}
                    key={log.id}
                    className={`rounded-2xl border bg-surface p-5 shadow-xs transition-shadow hover:shadow-sm ${
                      overdue ? "border-danger/40 bg-danger/5" : "border-border"
                    }`}
                  >
                    {/* Top Row: Client + Status + Kebab */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-ink text-base">
                            {log.destinationClient}
                          </h3>
                          <StatusPill status={log.status} />
                          {overdue && (
                            <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-bold text-danger">
                              {t("Overdue", "ढिला")}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted mt-1">
                          {log.driverName && (
                            <span>
                              {t("Driver", "चालक")}: <strong className="text-ink">{log.driverName}</strong>
                            </span>
                          )}
                          {log.vehicleNumber && <span> · {log.vehicleNumber}</span>}
                          {log.customerAddress && <span> · {log.customerAddress}</span>}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {log.totalValue > 0 && (
                          <div className="text-right">
                            <Amount value={log.totalValue} size="lg" color="brand" weight="bold" />
                          </div>
                        )}
                        <RowActionsMenu
                          label={t(`More actions for delivery to ${log.destinationClient}`, `${log.destinationClient} को ढुवानीका थप काम`)}
                          actions={[
                            ...(log.driverPhone
                              ? [
                                  {
                                    label: t("WhatsApp Driver Dispatch", "चालकलाई अर्डर WhatsApp"),
                                    icon: Share2,
                                    onClick: () => {
                                      const link = whatsappLink(log.driverPhone, buildDeliveryDispatchText(log, shop));
                                      if (link) {
                                        window.open(link, "_blank");
                                      } else {
                                        toast.error(t("Invalid driver phone number", "अमान्य चालक फोन नम्बर"));
                                      }
                                    },
                                  },
                                  {
                                    label: t("Copy Dispatch Note", "अर्डर विवरण कपी"),
                                    icon: Copy,
                                    onClick: async () => {
                                      try {
                                        await navigator.clipboard.writeText(buildDeliveryDispatchText(log, shop));
                                        toast.success(t("Dispatch note copied to clipboard", "अर्डर विवरण कपी भयो"));
                                      } catch {
                                        toast.error(t("Could not copy to clipboard", "कपी गर्न सकिएन"));
                                      }
                                    },
                                  },
                                ]
                              : []),
                            ...(log.customerPhone
                              ? [
                                  {
                                    label: t("WhatsApp Customer Notice", "ग्राहकलाई WhatsApp सूचना"),
                                    icon: MessageCircle,
                                    onClick: () => {
                                      const link = whatsappLink(log.customerPhone, buildDeliveryCustomerNoticeText(log, shop));
                                      if (link) {
                                        window.open(link, "_blank");
                                      } else {
                                        toast.error(t("Invalid customer phone number", "अमान्य ग्राहक फोन नम्बर"));
                                      }
                                    },
                                  },
                                ]
                              : []),
                            ...(log.destinationClient || log.customerAddress
                              ? [
                                  {
                                    label: t("Open in Google Maps", "Google नक्सामा हेर्नुहोस्"),
                                    icon: MapPin,
                                    onClick: () => {
                                      const query = log.destinationClient || log.customerAddress || shop.address;
                                      window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, "_blank");
                                    },
                                  },
                                ]
                              : []),
                            ...(!["SETTLED", "RETURNED", "CANCELLED"].includes(log.status)
                              ? [
                                  {
                                    label: t("Return Delivery", "डेलिभरी फिर्ता"),
                                    icon: RotateCcw,
                                    onClick: () => setReturnTarget(log),
                                  },
                                ]
                              : []),
                            {
                              label: t("Delete Dispatch", "ढुवानी मेटाउनुहोस्"),
                              icon: Trash2,
                              variant: "destructive" as const,
                              onClick: () => setDeleteTarget(log),
                            },
                          ]}
                        />
                      </div>
                    </div>

                    {/* Items Summary */}
                    {log.itemsSummary && (
                      <p className="mt-3 rounded-xl bg-surface-muted px-3 py-2 text-xs text-ink">
                        {log.itemsSummary}
                      </p>
                    )}

                    {/* Expandable item table */}
                    {log.items.length > 0 && (
                      <div className="mt-2">
                        <button
                          type="button"
                          className="flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink py-1"
                          aria-expanded={expanded}
                          aria-controls={expanded ? `delivery-items-${log.id}` : undefined}
                          onClick={() =>
                            setItemsExpanded((prev) => ({ ...prev, [log.id]: !expanded }))
                          }
                        >
                          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          {expanded ? t("Hide items", "सामान लुकाउनुहोस्") : t("Show items", "सामान हेर्नुहोस्")}{" "}
                          ({log.items.length})
                        </button>

                        {expanded && (
                          <div id={`delivery-items-${log.id}`} role="region" aria-label={t(`Items for ${log.destinationClient}`, `${log.destinationClient} का सामान`)} tabIndex={0} className="mt-2 max-w-full overflow-x-auto rounded-xl border border-border focus-visible:ring-2 focus-visible:ring-ring">
                            <table className="w-full min-w-[480px] text-xs">
                              <thead>
                                <tr className="border-b border-border bg-surface-muted text-left text-ink-muted">
                                  <th className="px-3 py-2 font-medium">{t("Product", "सामान")}</th>
                                  <th className="px-3 py-2 text-right font-medium">{t("Qty", "परिमाण")}</th>
                                  <th className="px-3 py-2 text-right font-medium">{t("Price", "मूल्य")}</th>
                                  <th className="px-3 py-2 text-right font-medium">{t("Subtotal", "जम्मा")}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {log.items.map((item: DeliveryItemData) => (
                                  <tr key={item.id} className="bg-surface hover:bg-surface-muted/30">
                                    <td className="px-3 py-2 font-medium text-ink">{item.productName}</td>
                                    <td className="px-3 py-2 text-right text-ink-muted">
                                      {item.quantity} {item.productBaseUnit}
                                    </td>
                                    <td className="px-3 py-2 text-right text-ink-muted">{formatNPR(item.unitPrice)} / {item.unitName || item.productBaseUnit}</td>
                                    <td className="px-3 py-2 text-right font-bold text-ink">{formatNPR(item.subtotal)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Timing notes */}
                    {(log.startedAt || log.deliveredAt || log.proofOfDelivery) && (
                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-ink-muted">
                        {log.startedAt && (
                          <span className="flex items-center gap-1">
                            <Clock size={12} /> {t("Departed", "हिँड्यो")}: {formatDateTime(log.startedAt)}
                          </span>
                        )}
                        {log.deliveredAt && (
                          <span className="flex items-center gap-1">
                            <CheckCircle2 size={12} className="text-brand-ink" /> {t("Delivered", "पुग्यो")}: {formatDateTime(log.deliveredAt)}
                          </span>
                        )}
                        {log.proofOfDelivery && (
                          <span className="flex items-center gap-1 font-semibold text-brand-ink">
                            <CheckCircle2 size={12} /> {t("Proof recorded", "प्रमाण सुरक्षित")}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Notes if any */}
                    {log.settlementNotes && (
                      <p className="mt-2 rounded-xl bg-success/10 px-3 py-2 text-xs text-success">
                        <Banknote size={13} className="mr-1 inline align-[-2px]" />
                        {log.settlementNotes}
                      </p>
                    )}
                    {log.deliveryNotes && (
                      <p className="mt-2 rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning-foreground">
                        <FileText size={13} className="mr-1 inline align-[-2px]" />
                        {log.deliveryNotes}
                      </p>
                    )}

                    {/* Action Bar */}
                    <div className="mt-4 flex flex-wrap gap-2 pt-2 border-t border-border/50">
                      {next && log.status !== "IN_TRANSIT" && (
                        <Button
                          variant="default"
                          size="sm"
                          className="text-xs"
                          disabled={advancingId !== null}
                          onClick={() => advance(log, next.status)}
                        >
                          {advancingId === log.id ? <Loader2 size={14} className="animate-spin" /> : <PackageCheck size={14} />}
                          {advancingId === log.id ? t("Updating…", "अद्यावधिक हुँदैछ…") : getNextActionLabel(next.status)}
                        </Button>
                      )}

                      {log.status === "IN_TRANSIT" && (
                        <>
                          <Button
                            variant="default"
                            size="sm"
                            className="text-xs"
                            disabled={advancingId !== null}
                            onClick={() => setProofTarget(log)}
                          >
                            <CheckCircle2 size={14} /> {t("Deliver with Proof", "प्रमाणसहित डेलिभर")}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs"
                            disabled={advancingId !== null}
                            onClick={() => advance(log, "DELIVERED")}
                          >
                            <PackageCheck size={14} /> {t("Quick Deliver", "छिटो डेलिभर")}
                          </Button>
                        </>
                      )}

                      {log.status === "DELIVERED" && (
                        <Button
                          variant="default"
                          size="sm"
                          className="text-xs"
                          disabled={advancingId !== null}
                            onClick={() => setSettleTarget(log)}
                        >
                          <Banknote size={14} /> {t("Settle Payment", "भुक्तानी मिलाउनुहोस्")}
                        </Button>
                      )}

                      {!["SETTLED", "RETURNED", "CANCELLED"].includes(log.status) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-xs text-danger hover:border-danger/40"
                          disabled={advancingId !== null}
                            onClick={() => setReturnTarget(log)}
                        >
                          <RotateCcw size={13} /> {t("Return", "फिर्ता")}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {displayed.length < visible.length && <div className="flex justify-center">
        <Button variant="outline" onClick={() => setDisplayLimit((limit) => limit + 60)}>
          {t(`Show more deliveries (${visible.length - displayed.length} remaining)`, `थप ढुवानी देखाउनुहोस् (${visible.length - displayed.length} बाँकी)`)}
        </Button>
      </div>}

      {/* Create Delivery Dialog */}
      {isNewDialogOpen && <Dialog open={isNewDialogOpen} onOpenChange={(next) => { if (!dispatchBusy) setIsNewDialogOpen(next); }}>
        <DialogContent glance="workspace">
          <DialogHeader className="bulk-entry-header">
            <DialogTitle className="flex items-center gap-2">
              <Truck size={20} className="text-brand-ink" /> {t("Log New Dispatch", "नयाँ ढुवानी दर्ता")}
            </DialogTitle>
            <DialogDescription>
              {t(
                "Dispatch wholesale stock to a customer or custom destination.",
                "थोक सामान ग्राहक वा अन्य गन्तव्यमा पठाउनुहोस्।"
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col">
            <DispatchForm
              onBusyChange={setDispatchBusy}
              customers={customers}
              products={products}
              onSuccess={() => {
                setFilter("ACTIVE");
                setSearch("");
                setIsNewDialogOpen(false);
              }}
            />
          </div>
        </DialogContent>
      </Dialog>}

      {/* Proof Dialog */}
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

      {books.prompt}

      {/* Settle Dialog */}
      {settleTarget && (
        <SettleDialog
          run={books.run}
          log={settleTarget}
          onClose={() => setSettleTarget(null)}
          onComplete={() => {
            setSettleTarget(null);
            router.refresh();
          }}
        />
      )}

      {/* Return Dialog */}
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

      {/* Delete Dialog */}
      {deleteTarget && <DeleteDeliveryDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={deleteBusy}
      />}
    </div>
  );
}

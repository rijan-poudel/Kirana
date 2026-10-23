"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Eraser,
  Loader2,
  Save,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { InventorySubNav } from "@/components/sub-nav";
import { countStock } from "@/actions/shop-actions";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";

type CountRow = {
  id: string;
  name: string;
  category: string;
  barcode: string | null;
  baseUnit: string;
  expected: number;
  retailPrice: number;
};

export default function CountClient({ products }: { products: CountRow[] }) {
  const { t } = useLanguage();
  const router = useRouter();
  // Keyed by product id, holding the raw text so a half-typed "1" is not
  // rewritten under the shopkeeper's cursor as they type "12".
  const [entries, setEntries] = useState<Record<string, string>>({});
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<"all" | "uncounted" | "diffs">("all");
  const [submitting, setSubmitting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const inputs = useRef<Map<string, HTMLInputElement>>(new Map());

  const counted = useMemo(() => {
    const rows: { row: CountRow; counted: number }[] = [];
    for (const p of products) {
      const raw = entries[p.id];
      if (raw === undefined || raw.trim() === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) continue;
      rows.push({ row: p, counted: round2(value) });
    }
    return rows;
  }, [products, entries]);

  const mismatches = counted.filter((c) => round2(c.counted - c.row.expected) !== 0);
  const mismatchIds = useMemo(() => new Set(mismatches.map((m) => m.row.id)), [mismatches]);
  const valueAtRisk = round2(
    mismatches.reduce((sum, m) => sum + (m.counted - m.row.expected) * m.row.retailPrice, 0),
  );

  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return products.filter((p) => {
      const isCounted = entries[p.id] !== undefined && entries[p.id].trim() !== "";
      if (filter === "uncounted" && isCounted) return false;
      if (filter === "diffs" && !mismatchIds.has(p.id)) return false;
      if (!needle) return true;
      return (
        p.name.toLowerCase().includes(needle) ||
        p.category.toLowerCase().includes(needle) ||
        (p.barcode ?? "").toLowerCase().includes(needle)
      );
    });
  }, [products, entries, term, filter, mismatchIds]);

  // A barcode scanner types fast and ends with Enter, so Enter means "next
  // uncounted product" — that is what makes the walk fast.
  const focusNext = useCallback(
    (fromId: string) => {
      const order = visible.map((p) => p.id);
      const at = order.indexOf(fromId);
      for (let i = at + 1; i < order.length; i += 1) {
        const id = order[i];
        if ((entries[id] ?? "").trim() === "") {
          inputs.current.get(id)?.focus();
          inputs.current.get(id)?.select();
          return;
        }
      }
      for (let i = 0; i <= at; i += 1) {
        const id = order[i];
        if ((entries[id] ?? "").trim() === "") {
          inputs.current.get(id)?.focus();
          inputs.current.get(id)?.select();
          return;
        }
      }
    },
    [visible, entries],
  );

  function setEntry(id: string, value: string) {
    setEntries((prev) => ({ ...prev, [id]: value }));
  }

  /** Fills the sheet with what the system believes, so only real variances
   *  need typing — the usual case on a shelf that has not moved. */
  function acceptAllExpected() {
    const next: Record<string, string> = { ...entries };
    for (const p of products) {
      if ((next[p.id] ?? "").trim() === "") next[p.id] = String(p.expected);
    }
    setEntries(next);
  }

  function clearAll() {
    // One tap used to erase a whole shelf walk with no way back — demand a
    // second confirming tap, like the two-step deletes elsewhere.
    if (Object.keys(entries).length === 0) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setEntries({});
    setConfirmClear(false);
  }

  async function save() {
    if (counted.length === 0) {
      toast.error(t("Enter at least one counted quantity first.", "पहिले कम्तीमा एक गणित मात्रा लेख्नुहोस्."));
      return;
    }
    const uncertain = products.filter((p) => {
      const raw = entries[p.id];
      return raw !== undefined && raw.trim() !== "" && (!Number.isFinite(Number(raw)) || Number(raw) < 0);
    });
    if (uncertain.length > 0) {
      toast.error(t(`${uncertain[0].name} needs a number of zero or more.`, `${uncertain[0].name} मा शून्य वा बढी संख्या चाहिन्छ.`));
      inputs.current.get(uncertain[0].id)?.focus();
      return;
    }
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof countStock>>;
    try {
      response = await countStock(
        counted.map((c) => ({ productId: c.row.id, counted: c.counted })),
        t(`Shop count — ${counted.length} product${counted.length === 1 ? "" : "s"}`, `पसल गणना — ${counted.length} सामान`),
      );
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (response.ok) {
      const changed = response.data.applied;
      toast.success(
        changed === 0
          ? t("Every count matched what was already recorded — nothing to change.", "सबै गणना दर्ता भएकै जस्तै मिले — केही फरक परेन.")
          : t(`Count saved — ${changed} product${changed === 1 ? "" : "s"} adjusted${
              response.data.unchanged > 0 ? `, ${response.data.unchanged} already correct` : ""
            }.`, `गणना सुरक्षित — ${changed} सामान मिलाइयो${response.data.unchanged > 0 ? `, ${response.data.unchanged} पहिले नै ठीक` : ""}.`),
      );
      setEntries({});
      router.refresh();
    } else {
      toast.error(response.error);
    }
  }

  // Ctrl/Cmd+S saves, the way a spreadsheet does — this screen is a sheet.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!submitting) void save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const uncounted = products.length - counted.length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <InventorySubNav countActive={counted.length > 0} />
      <PageHeader
        title={t("Stock Count", "स्टक गणना")}
        subtitle={t("Walk the shelves and type what is actually there. Only the differences are written to the ledger.", "सेल्फ हेरेर भएको मात्रा लेख्नुहोस्। फरक मात्र खातामा लेखिन्छ.")}
        icon={<ClipboardList size={22} />}
        actions={
          <>
            <Button variant="outline" onClick={acceptAllExpected} disabled={submitting}>
              <CheckCircle2 /> {t("Accept system figures", "सिस्टमको मात्रा राख्नुहोस्")}
            </Button>
            <Button variant="outline" onClick={clearAll} disabled={submitting || counted.length === 0}>
              <Eraser /> {confirmClear ? t("Really clear?", "पक्का खाली?") : t("Clear", "खाली")}
            </Button>
            <Button onClick={save} disabled={submitting || counted.length === 0}>
              {submitting ? <Loader2 className="animate-spin" /> : <Save />}
              {t("Save count", "गणना सुरक्षित")}
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label={t("Counted", "गनिएको")}
          value={`${counted.length}/${products.length}`}
          onClick={() => setFilter("all")}
          active={filter === "all"}
        />
        <Stat
          label={t("Still to walk", "अझै बाँकी")}
          value={String(uncounted)}
          muted={uncounted > 0}
          onClick={() => setFilter((prev) => (prev === "uncounted" ? "all" : "uncounted"))}
          active={filter === "uncounted"}
        />
        <Stat
          label={t("Differences", "फरक")}
          value={String(mismatches.length)}
          tone={mismatches.length > 0 ? "warn" : "ok"}
          onClick={() => setFilter((prev) => (prev === "diffs" ? "all" : "diffs"))}
          active={filter === "diffs"}
        />
        <Stat
          label={t("Shelf value change", "सेल्फ मूल्य फरक")}
          value={formatNPR(valueAtRisk)}
          tone={valueAtRisk === 0 ? "ok" : valueAtRisk < 0 ? "warn" : "info"}
        />
      </div>

      <div className="mb-3 space-y-2.5">
        <div className="relative w-full">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t("Find a product, category or barcode…", "सामान, वर्ग वा बारकोड खोज्नुहोस्…")}
            className="pl-9"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x">
          <Chip
            type="button"
            pressed={filter === "all"}
            onClick={() => setFilter("all")}
            className="shrink-0 font-bold"
          >
            {t("All items", "सबै सामान")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "all" ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600")}>
              {products.length}
            </span>
          </Chip>

          <Chip
            type="button"
            pressed={filter === "uncounted"}
            onClick={() => setFilter("uncounted")}
            className={cn("shrink-0 font-bold", filter !== "uncounted" && uncounted > 0 && "border-amber-200 bg-amber-50/50 text-amber-900 hover:bg-amber-100/70")}
          >
            {t("Uncounted", "नगनिएको")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "uncounted" ? "bg-white/25 text-white" : "bg-amber-200/70 text-amber-900")}>
              {uncounted}
            </span>
          </Chip>

          <Chip
            type="button"
            pressed={filter === "diffs"}
            onClick={() => setFilter("diffs")}
            className={cn("shrink-0 font-bold", filter !== "diffs" && mismatches.length > 0 && "border-rose-200 bg-rose-50/50 text-rose-900 hover:bg-rose-100/70")}
          >
            {t("Differences", "फरक परेको")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "diffs" ? "bg-white/25 text-white" : "bg-rose-200/70 text-rose-900")}>
              {mismatches.length}
            </span>
          </Chip>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={26} />}
          title={
            products.length === 0
              ? t("Nothing to count yet", "गणना गर्न केही छैन")
              : filter === "diffs"
                ? t("No differences found", "कुनै फरक फेला परेन")
                : filter === "uncounted"
                  ? t("All products have been counted!", "सबै सामान गनिसकियो!")
                  : t("Nothing matches that search", "खोजीमा केही मिलेन")
          }
          description={
            products.length === 0
              ? t("Receive stock first — the count sheet lists whatever is on the shelf.", "पहिले स्टक भर्नुहोस् — गणना सूचीमा सेल्फका सामान देखिन्छन्.")
              : filter !== "all" || term
                ? t("Clear your search or switch filters to view all products.", "सबै सामान हेर्न खोजी खाली गर्नुहोस् वा फिल्टर बदल्नुहोस्।")
                : t("Try a different product name or barcode.", "अर्को सामानको नाम वा बारकोड खोज्नुहोस्.")
          }
        >
          {filter !== "all" || term ? (
            <Button
              variant="outline"
              onClick={() => {
                setFilter("all");
                setTerm("");
              }}
            >
              {t("Show all products", "सबै सामान देखाउनुहोस्")}
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60 bg-card">
          {visible.map((p) => {
            const raw = entries[p.id] ?? "";
            const value = raw.trim() === "" ? null : Number(raw);
            const invalid = value !== null && (!Number.isFinite(value) || value < 0);
            const delta = value !== null && Number.isFinite(value) ? round2(value - p.expected) : 0;
            const touched = raw.trim() !== "";
            return (
              <li
                key={p.id}
                className={cn(
                  "flex flex-wrap items-center gap-3 px-3 py-2.5 sm:flex-nowrap sm:px-4",
                  touched && "bg-muted/30",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.category}
                    {p.barcode ? ` · ${p.barcode}` : ""}
                  </p>
                </div>

                <div className="w-24 shrink-0 text-right text-xs text-muted-foreground">
                  <div>{t("system", "सिस्टम")}</div>
                  <div className="font-mono text-sm font-semibold text-foreground">
                    {formatQuantity(p.expected)}
                  </div>
                </div>

                <Input
                  ref={(el) => {
                    if (el) inputs.current.set(p.id, el);
                    else inputs.current.delete(p.id);
                  }}
                  value={raw}
                  onChange={(e) => setEntry(p.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      focusNext(p.id);
                    }
                  }}
                  inputMode="decimal"
                  placeholder={t("counted", "गनिएको")}
                  aria-label={`Counted quantity for ${p.name}`}
                  className={cn(
                    "w-28 shrink-0 text-right font-mono",
                    invalid && "border-destructive focus-visible:ring-destructive",
                  )}
                />

                <div className="w-28 shrink-0 text-right">
                  {!touched ? (
                    <span className="text-xs text-muted-foreground/60">—</span>
                  ) : delta === 0 ? (
                    <Badge variant="default" className="text-xs">{t("matches", "मिल्छ")}</Badge>
                  ) : (
                    <Badge
                      variant={delta < 0 ? "warning" : "destructive"}
                      className="font-mono text-xs"
                    >
                      {delta > 0 ? "+" : ""}
                      {formatQuantity(delta)}
                    </Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {mismatches.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {t("products will change", "सामानको मात्रा बदलिन्छ")} ({mismatches.length})
            {valueAtRisk !== 0
              ? `, ${t("moving shelf value by", "सेल्फ मूल्य यति बदलिन्छ:")} ${formatNPR(valueAtRisk)}.`
              : "."}{" "}
            {t("Every difference is written to the stock ledger as a COUNT move so the change is traceable.", "हरेक फरक स्टक खातामा COUNT मुभको रूपमा लेखिन्छ — पछि हेर्न मिल्छ.")}
          </span>
        </p>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "plain",
  muted,
  onClick,
  active,
}: {
  label: string;
  value: string;
  tone?: "plain" | "ok" | "warn" | "info";
  muted?: boolean;
  onClick?: () => void;
  active?: boolean;
}) {
  const content = (
    <>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-0.5 font-heading text-lg font-bold tabular-nums",
          tone === "ok" && "text-green-600",
          tone === "warn" && "text-amber-600",
          tone === "info" && "text-foreground",
          tone === "plain" && muted && "text-amber-600",
          tone === "plain" && !muted && "text-foreground",
        )}
      >
        {value}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "rounded-2xl border text-left px-3 py-2.5 transition-all cursor-pointer shadow-2xs hover:shadow-xs",
          active
            ? "border-emerald-500 ring-2 ring-emerald-500/30 bg-emerald-50/20"
            : "border-border/60 bg-card hover:border-slate-300",
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-border/60 bg-card px-3 py-2.5 shadow-2xs">
      {content}
    </div>
  );
}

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
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { countStock } from "@/actions/shop-actions";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";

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
  const router = useRouter();
  // Keyed by product id, holding the raw text so a half-typed "1" is not
  // rewritten under the shopkeeper's cursor as they type "12".
  const [entries, setEntries] = useState<Record<string, string>>({});
  const [term, setTerm] = useState("");
  const [onlyUncounted, setOnlyUncounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const inputs = useRef<Map<string, HTMLInputElement>>(new Map());

  const visible = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyUncounted && entries[p.id] !== undefined && entries[p.id].trim() !== "") return false;
      if (!needle) return true;
      return (
        p.name.toLowerCase().includes(needle) ||
        p.category.toLowerCase().includes(needle) ||
        (p.barcode ?? "").toLowerCase().includes(needle)
      );
    });
  }, [products, entries, term, onlyUncounted]);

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
  const valueAtRisk = round2(
    mismatches.reduce((sum, m) => sum + (m.counted - m.row.expected) * m.row.retailPrice, 0),
  );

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
      toast.error("Enter at least one counted quantity first.");
      return;
    }
    const uncertain = products.filter((p) => {
      const raw = entries[p.id];
      return raw !== undefined && raw.trim() !== "" && (!Number.isFinite(Number(raw)) || Number(raw) < 0);
    });
    if (uncertain.length > 0) {
      toast.error(`${uncertain[0].name} needs a number of zero or more.`);
      inputs.current.get(uncertain[0].id)?.focus();
      return;
    }
    setSubmitting(true);
    let response: Awaited<ReturnType<typeof countStock>>;
    try {
      response = await countStock(
        counted.map((c) => ({ productId: c.row.id, counted: c.counted })),
        `Shop count — ${counted.length} product${counted.length === 1 ? "" : "s"}`,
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
          ? "Every count matched what was already recorded — nothing to change."
          : `Count saved — ${changed} product${changed === 1 ? "" : "s"} adjusted${
              response.data.unchanged > 0 ? `, ${response.data.unchanged} already correct` : ""
            }.`,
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
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title="Stock Count"
        subtitle="Walk the shelves and type what is actually there. Only the differences are written to the ledger."
        icon={<ClipboardList size={22} />}
        actions={
          <>
            <Button variant="outline" onClick={acceptAllExpected} disabled={submitting}>
              <CheckCircle2 /> Accept system figures
            </Button>
            <Button variant="outline" onClick={clearAll} disabled={submitting || counted.length === 0}>
              <Eraser /> {confirmClear ? "Really clear?" : "Clear"}
            </Button>
            <Button onClick={save} disabled={submitting || counted.length === 0}>
              {submitting ? <Loader2 className="animate-spin" /> : <Save />}
              Save count
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Counted" value={`${counted.length}/${products.length}`} />
        <Stat label="Still to walk" value={String(uncounted)} muted={uncounted > 0} />
        <Stat
          label="Differences"
          value={String(mismatches.length)}
          tone={mismatches.length > 0 ? "warn" : "ok"}
        />
        <Stat
          label="Shelf value change"
          value={formatNPR(valueAtRisk)}
          tone={valueAtRisk === 0 ? "ok" : valueAtRisk < 0 ? "warn" : "info"}
        />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Find a product, category or barcode…"
            className="pl-9"
          />
        </div>
        <Button
          variant={onlyUncounted ? "default" : "outline"}
          onClick={() => setOnlyUncounted((v) => !v)}
        >
          {onlyUncounted ? "Showing uncounted" : "Only uncounted"}
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={26} />}
          title={products.length === 0 ? "Nothing to count yet" : "Nothing matches that search"}
          description={
            products.length === 0
              ? "Receive stock first — the count sheet lists whatever is on the shelf."
              : "Try a different product name or barcode."
          }
        />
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
                  <div>system</div>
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
                  placeholder="counted"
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
                    <Badge variant="default" className="text-xs">matches</Badge>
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
            {mismatches.length} product{mismatches.length === 1 ? "" : "s"} will change
            {valueAtRisk !== 0
              ? `, moving shelf value by ${formatNPR(valueAtRisk)} (missing stock reduces it).`
              : "."}{" "}
            Every difference is written to the stock ledger as a COUNT move so the change is traceable.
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
}: {
  label: string;
  value: string;
  tone?: "plain" | "ok" | "warn" | "info";
  muted?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card px-3 py-2.5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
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
    </div>
  );
}

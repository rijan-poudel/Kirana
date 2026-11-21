"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseCalendarDate } from "@/lib/calendar-date";
import { formatDate } from "@/lib/format";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { describeRange, startOfToday, toDateKey } from "@/lib/utils";
import { useLanguage } from "@/components/language";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function key(date: Date) {
  return toDateKey(date);
}

function startOfWeek(date: Date) {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay()); // weeks run Sunday → Saturday
  return d;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function lastMonthRange(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return { from: first, to: endOfMonth(first) };
}

export type ReportsView = { mode: "day"; dateKey: string } | { mode: "range"; fromKey: string; toKey: string };

function RangeDates({ fromKey, toKey, todayKey, onApply, disabled }: {
  fromKey: string;
  toKey: string;
  todayKey: string;
  onApply: (from: string, to: string) => void;
  disabled: boolean;
}) {
  const { t } = useLanguage();
  const [from, setFrom] = useState(fromKey);
  const [to, setTo] = useState(toKey);
  const reversed = Boolean(from && to && from > to);
  return (
    <form className="flex max-w-full flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (from && to && !reversed && to <= todayKey) onApply(from, to);
    }}>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-ink-muted sm:flex-none">
        {t("From", "देखि")}
        <Input type="date" aria-label={t("Range start", "अवधि सुरु")} max={todayKey} disabled={disabled} required value={from}
          onInput={(event) => setFrom(event.currentTarget.value)} className="w-full min-w-0 sm:w-[150px]" />
      </label>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-ink-muted sm:flex-none">
        {t("To", "सम्म")}
        <Input type="date" aria-label={t("Range end", "अवधि अन्त्य")} max={todayKey} disabled={disabled} required value={to}
          onInput={(event) => setTo(event.currentTarget.value)} className="w-full min-w-0 sm:w-[150px]" />
      </label>
      <Button type="submit" variant="outline" disabled={disabled || !from || !to || reversed || to > todayKey}>
        {t("Apply dates", "मिति लागू गर्नुहोस्")}
      </Button>
      {reversed && <p role="alert" className="w-full text-xs text-destructive">{t("The end date must be on or after the start date.", "अन्तिम मिति सुरु मिति वा त्यसपछि हुनुपर्छ।")}</p>}
    </form>
  );
}

/**
 * Reports navigation: day stepping (prev/next/pick/Today) plus range presets
 * (week/month/custom) that switch the page into range mode via ?from=&to=.
 */
export default function DateNav({ view }: { view: ReportsView }) {
  const { t } = useLanguage();
  const [rangeOpen, setRangeOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  // The server snapshot can arrive before this client component hydrates.
  // Do not accept a date edit until its validation/navigation handlers exist.
  const disabled = pending || !ready;
  const [dateError, setDateError] = useState(false);
  function navigate(url: string) {
    if (pending) return;
    setDateError(false);
    setPending(true);
    // Reports are a fresh server snapshot. A document navigation also works
    // when the initial streamed page is still completing its client setup.
    window.location.assign(url);
  }

  const tab = useSearchParams().get("tab");
  const tabQuery = tab === "closing" || tab === "transactions" ? `&tab=${tab}` : "";

  function goDay(next: Date) {
    navigate(`/reports?date=${key(next)}${tabQuery}`);
  }

  function goRange(from: Date, to: Date) {
    navigate(`/reports?from=${key(from)}&to=${key(to)}${tabQuery}`);
  }

  const today = startOfToday();

  if (view.mode === "day") {
    const picked = new Date(view.dateKey + "T00:00:00");
    const isToday = view.dateKey === key(today);
    const canGoNext = picked.getTime() < today.getTime();
    return (
      <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
        {pending && <span role="status" className="sr-only">{t("Loading report…", "रिपोर्ट खोलिँदैछ…")}</span>}
        {dateError && <p role="alert" className="w-full text-sm text-destructive">{t("Choose today or an earlier date.", "आज वा अघिल्लो मिति छान्नुहोस्।")}</p>}
        <Button variant="outline" size="icon" aria-label={t("Previous day", "अघिल्लो दिन")} disabled={disabled} onClick={() => goDay(new Date(picked.getTime() - 86400000))}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" aria-label={t("Next day", "अर्को दिन")} disabled={disabled || !canGoNext} onClick={() => goDay(new Date(picked.getTime() + 86400000))}>
          <ChevronRight />
        </Button>
        <div className="relative">
          <CalendarDays size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="date"
            max={key(today)}
            value={view.dateKey}
            onChange={(e) => {
              const value = e.target.value;
              if (!value) return;
              try {
                if (!parseCalendarDate(value) || value > key(today)) { setDateError(true); return; }
                goDay(new Date(value + "T00:00:00"));
              } catch { setDateError(true); }
            }}
            disabled={disabled}
            aria-label={t("Pick a day", "मिति छान्नुहोस्")}
            className="w-[170px] pl-8"
          />
        </div>
        {isToday ? (
          <span className="inline-flex h-10 items-center rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground">{t("Today", "आज")}</span>
        ) : (
          <Button variant="outline" disabled={disabled} onClick={() => goDay(today)} className="font-semibold">
            {t("Today", "आज")}
          </Button>
        )}
        <Button variant="outline" disabled={disabled} onClick={() => setRangeOpen(true)}>
          <CalendarRange /> {t("Range view", "अवधि दृश्य")}
        </Button>
        <span className="text-xs font-medium text-ink-muted">{WEEKDAYS[picked.getDay()]}, {formatDate(picked)}</span>
        <Dialog open={rangeOpen} onOpenChange={setRangeOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{t("Report range", "रिपोर्ट अवधि")}</DialogTitle></DialogHeader>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={disabled} onClick={() => goRange(startOfWeek(today), today)}>{t("This week", "यो हप्ता")}</Button>
              <Button variant="outline" disabled={disabled} onClick={() => goRange(startOfMonth(today), today)}>{t("This month", "यो महिना")}</Button>
              <Button variant="outline" disabled={disabled} onClick={() => { const previous = lastMonthRange(today); goRange(previous.from, previous.to); }}>{t("Last month", "गत महिना")}</Button>
            </div>
            <RangeDates fromKey={key(startOfWeek(picked))} toKey={key(picked)} todayKey={key(today)} disabled={disabled}
              onApply={(start, end) => navigate(`/reports?from=${start}&to=${end}${tabQuery}`)} />
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // Range mode: presets + custom from/to pickers + back to day view.
  const from = new Date(view.fromKey + "T00:00:00");
  const to = new Date(view.toKey + "T00:00:00");
  const thisWeekFrom = startOfWeek(today);
  const thisMonthFrom = startOfMonth(today);
  const prev = lastMonthRange(today);

  const presets = [
    { label: t("This week", "यो हप्ता"), from: thisWeekFrom, to: today },
    { label: t("This month", "यो महिना"), from: thisMonthFrom, to: today },
    { label: t("Last month", "गत महिना"), from: prev.from, to: prev.to },
    { label: t("Last 30 days", "पछिल्ला ३० दिन"), from: new Date(today.getTime() - 29 * 86400000), to: today },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      {pending && <span role="status" className="sr-only">{t("Loading report…", "रिपोर्ट खोलिँदैछ…")}</span>}
      <Button variant="outline" disabled={disabled} onClick={() => goDay(to)}>
        <X /> {t("Day view", "दैनिक दृश्य")}
      </Button>
      {presets.map((p) => {
        const active = key(p.from) === view.fromKey && key(p.to) === view.toKey;
        return (
          <Button
            key={p.label}
            variant={active ? "default" : "outline"}
            onClick={() => goRange(p.from, p.to)}
            aria-pressed={active}
            disabled={disabled}
          >
            {p.label}
          </Button>
        );
      })}
      <RangeDates disabled={disabled} key={view.fromKey + view.toKey} fromKey={view.fromKey} toKey={view.toKey} todayKey={key(today)}
        onApply={(start, end) => navigate(`/reports?from=${start}&to=${end}${tabQuery}`)} />
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted sm:ml-auto">
        <span className="font-medium text-ink">
          {t("Showing", "देखाइँदै")} {describeRange(view.fromKey, view.toKey)}
        </span>

      </div>
    </div>
  );
}

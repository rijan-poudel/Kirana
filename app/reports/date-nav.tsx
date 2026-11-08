"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { adToBs } from "@/lib/nepali-date";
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

function RangeDates({ fromKey, toKey, todayKey, onApply }: {
  fromKey: string;
  toKey: string;
  todayKey: string;
  onApply: (from: string, to: string) => void;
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
        <Input type="date" aria-label={t("Range start", "अवधि सुरु")} max={todayKey} required value={from}
          onInput={(event) => setFrom(event.currentTarget.value)} className="w-full min-w-0 sm:w-[150px]" />
      </label>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-ink-muted sm:flex-none">
        {t("To", "सम्म")}
        <Input type="date" aria-label={t("Range end", "अवधि अन्त्य")} max={todayKey} required value={to}
          onInput={(event) => setTo(event.currentTarget.value)} className="w-full min-w-0 sm:w-[150px]" />
      </label>
      <Button type="submit" variant="outline" disabled={!from || !to || reversed || to > todayKey || (from === fromKey && to === toKey)}>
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
  const { t, lang } = useLanguage();
  const router = useRouter();

  const tab = useSearchParams().get("tab");
  const tabQuery = tab === "closing" || tab === "transactions" ? `&tab=${tab}` : "";

  function goDay(next: Date) {
    router.push(`/reports?date=${key(next)}${tabQuery}`);
  }

  function goRange(from: Date, to: Date) {
    router.push(`/reports?from=${key(from)}&to=${key(to)}${tabQuery}`);
  }

  const today = startOfToday();

  if (view.mode === "day") {
    const picked = new Date(view.dateKey + "T00:00:00");
    const isToday = view.dateKey === key(today);
    const canGoNext = picked.getTime() < today.getTime();
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label={t("Previous day", "अघिल्लो दिन")} onClick={() => goDay(new Date(picked.getTime() - 86400000))}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" aria-label={t("Next day", "अर्को दिन")} disabled={!canGoNext} onClick={() => goDay(new Date(picked.getTime() + 86400000))}>
          <ChevronRight />
        </Button>
        <div className="relative">
          <CalendarDays size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="date"
            max={key(today)}
            value={view.dateKey}
            onChange={(e) => e.target.value && goDay(new Date(e.target.value + "T00:00:00"))}
            aria-label={t("Pick a day", "मिति छान्नुहोस्")}
            className="w-[170px] pl-8"
          />
        </div>
        {isToday ? (
          <span className="rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground">{t("Today", "आज")}</span>
        ) : (
          <Button variant="outline" onClick={() => goDay(today)} className="font-semibold">
            {t("Today", "आज")}
          </Button>
        )}
        <Button variant="outline" onClick={() => goRange(startOfWeek(picked), picked)}>
          <CalendarRange /> {t("Range view", "अवधि दृश्य")}
        </Button>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted sm:ml-auto">
          {(() => {
            const bs = adToBs(picked);
            return bs ? (
              <span className="font-semibold text-brand bg-brand/10 px-2.5 py-1 rounded-full">
                {lang === "ne" ? bs.formattedNe : bs.formattedEn}
              </span>
            ) : null;
          })()}
          <span>•</span>
          <span className="font-medium text-ink">
            {lang === "ne" ? "" : `${WEEKDAYS[picked.getDay()]}, `}{formatDate(picked)}
          </span>
        </div>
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
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" onClick={() => goDay(to)}>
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
          >
            {p.label}
          </Button>
        );
      })}
      <RangeDates key={view.fromKey + view.toKey} fromKey={view.fromKey} toKey={view.toKey} todayKey={key(today)}
        onApply={(start, end) => router.push(`/reports?from=${start}&to=${end}${tabQuery}`)} />
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted sm:ml-auto">
        <span className="font-medium text-ink">
          {t("Showing", "देखाइँदै")} {describeRange(view.fromKey, view.toKey)}
        </span>
        {(() => {
          const bsFrom = adToBs(from);
          const bsTo = adToBs(to);
          if (!bsFrom || !bsTo) return null;
          return (
            <span className="font-semibold text-brand bg-brand/10 px-2.5 py-1 rounded-full">
              {lang === "ne"
                ? `${bsFrom.formattedNe.split(",")[0]} देखि ${bsTo.formattedNe.split(",")[0]} सम्म`
                : `${bsFrom.formattedEn.split(",")[0]} to ${bsTo.formattedEn.split(",")[0]}`}
            </span>
          );
        })()}
      </div>
    </div>
  );
}

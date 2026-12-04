import { adToBs } from "./nepali-date";

const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu", year: "numeric", month: "2-digit", day: "2-digit" });
export const nepalDateKey = (date: Date) => day.format(date);

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const nepalTime = (date: Date | string) => clock.format(typeof date === "string" ? new Date(date) : date);

export function nepalBsDate(date: Date) {
  const [year, month, dom] = nepalDateKey(date).split("-").map(Number);
  return adToBs(new Date(year, month - 1, dom));
}

export function nepalDateRange(from: string, to: string) {
  if (![from, to].every(key => /^\d{4}-\d{2}-\d{2}$/.test(key)) || from > to) return null;
  const gte = new Date(from + "T00:00:00+05:45");
  const end = new Date(to + "T00:00:00+05:45");
  if (!Number.isFinite(+gte) || !Number.isFinite(+end) || nepalDateKey(gte) !== from || nepalDateKey(end) !== to) return null;
  return { gte, lt: new Date(+end + 86400000) };
}

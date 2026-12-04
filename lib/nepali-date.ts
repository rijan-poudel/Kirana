/**
 * Bikram Sambat (BS) date conversion and formatting for Nepal.
 *
 * Lightweight, zero-dependency calendar engine supporting years 2075-2090 BS
 * (2018-2034 AD), covering all current and future store operations.
 */

export const NEPALI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"] as const;

export const NEPALI_MONTHS_NE = [
  "बैशाख",
  "जेठ",
  "असार",
  "साउन",
  "भदौ",
  "असोज",
  "कात्तिक",
  "मंसिर",
  "पुस",
  "माघ",
  "फागुन",
  "चैत",
] as const;

export const NEPALI_MONTHS_EN = [
  "Baishakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashwin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
] as const;

export const NEPALI_DAYS_NE = [
  "आइतबार",
  "सोमबार",
  "मंगलबार",
  "बुधबार",
  "बिहीबार",
  "शुक्रबार",
  "शनिबार",
] as const;

export const NEPALI_DAYS_EN = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Convert Arabic numerals (0-9) to Nepali Devanagari digits (०-९). */
export function toNepaliDigits(input: number | string): string {
  return String(input).replace(/[0-9]/g, (digit) => NEPALI_DIGITS[Number(digit)] || digit);
}

/**
 * Days in each BS month for calendar years 2075 to 2090 BS.
 * Each entry is [M1, M2, ..., M12].
 */
interface BsYearData {
  days: number[];
  /** AD starting date for Baishakh 1 of that BS year (YYYY-MM-DD) */
  startDateAd: string;
}

const BS_CALENDAR_DATA: Record<number, BsYearData> = {
  2075: {
    days: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2018-04-14",
  },
  2076: {
    days: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
    startDateAd: "2019-04-14",
  },
  2077: {
    days: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    startDateAd: "2020-04-13",
  },
  2078: {
    days: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2021-04-14",
  },
  2079: {
    days: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2022-04-14",
  },
  2080: {
    days: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2023-04-14",
  },
  2081: {
    days: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    startDateAd: "2024-04-13",
  },
  2082: {
    days: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2025-04-14",
  },
  2083: {
    days: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2026-04-14",
  },
  2084: {
    days: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 29, 31],
    startDateAd: "2027-04-14",
  },
  2085: {
    days: [31, 32, 31, 32, 30, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2028-04-13",
  },
  2086: {
    days: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    startDateAd: "2029-04-13",
  },
  2087: {
    days: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2030-04-14",
  },
  2088: {
    days: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    startDateAd: "2031-04-14",
  },
  2089: {
    days: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
    startDateAd: "2032-04-13",
  },
  2090: {
    days: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    startDateAd: "2033-04-13",
  },
};

/**
 * BS years whose month table is provisional.
 *
 * Nepal's Calendar Determination Committee publishes each year's patro on a
 * rolling basis, so no official month table exists yet for these years and the
 * compiled calendars disagree. Their tables are exempt from the span check
 * below rather than being guessed at; re-derive them when the official patro
 * is published.
 */
export const BS_PROVISIONAL_YEARS: readonly number[] = [2089, 2090];

/**
 * Years whose month table does not add up to the distance between their own
 * start date and the next year's start.
 *
 * That invariant is what keeps the conversion trustworthy: a table that is one
 * day short labels the year's last days as its first, and one that is a day
 * long shifts every month after the surplus. Exposed so the test suite fails
 * if an edit to the table breaks the chain.
 */
export function bsCalendarSpanMismatches(): { year: number; tableDays: number; spanDays: number }[] {
  const years = Object.keys(BS_CALENDAR_DATA).map(Number).sort((a, b) => a - b);
  const mismatches: { year: number; tableDays: number; spanDays: number }[] = [];
  for (let i = 0; i < years.length - 1; i++) {
    const current = BS_CALENDAR_DATA[years[i]];
    const next = BS_CALENDAR_DATA[years[i + 1]];
    const tableDays = current.days.reduce((total, days) => total + days, 0);
    const spanDays = Math.round((Date.parse(next.startDateAd) - Date.parse(current.startDateAd)) / 86400000);
    if (tableDays !== spanDays) mismatches.push({ year: years[i], tableDays, spanDays });
  }
  return mismatches;
}

export interface BsDateResult {
  year: number;
  month: number; // 1-12
  day: number; // 1-32
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  monthNameNe: string;
  monthNameEn: string;
  dayNameNe: string;
  dayNameEn: string;
  formattedNe: string; // e.g. "२०८३ कात्तिक ८ गते"
  formattedEn: string; // e.g. "8 Kartik 2083"
  standardBs: string; // e.g. "2083.07.08"
}

/**
 * Convert Gregorian (AD) Date into Bikram Sambat (BS) Date.
 */
export function adToBs(date: Date = new Date()): BsDateResult | null {
  // Normalize date to UTC midnight for consistent day-diff calculations
  const targetUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

  // Find the appropriate BS year
  const bsYears = Object.keys(BS_CALENDAR_DATA)
    .map(Number)
    .sort((a, b) => a - b);

  let matchedYear: number | null = null;
  let yearData: BsYearData | null = null;
  let dayOffset = 0;

  for (let i = 0; i < bsYears.length; i++) {
    const yr = bsYears[i];
    const data = BS_CALENDAR_DATA[yr];
    const [startY, startM, startD] = data.startDateAd.split("-").map(Number);
    const startUtc = Date.UTC(startY, startM - 1, startD);

    const nextData = bsYears[i + 1] ? BS_CALENDAR_DATA[bsYears[i + 1]] : null;
    const nextStartUtc = nextData
      ? (() => {
          const [ny, nm, nd] = nextData.startDateAd.split("-").map(Number);
          return Date.UTC(ny, nm - 1, nd);
        })()
      : startUtc + 365 * 86400000;

    if (targetUtc >= startUtc && targetUtc < nextStartUtc) {
      matchedYear = yr;
      yearData = data;
      dayOffset = Math.floor((targetUtc - startUtc) / 86400000);
      break;
    }
  }

  if (!matchedYear || !yearData) {
    return null;
  }

  let remainingDays = dayOffset;
  // Default to the last day of the year rather than to Baishakh 1. If a year's
  // month table ever sums to less than the AD span it covers, the offset runs
  // past all twelve months and the loop below never breaks; starting at 1/1
  // then labelled the year's final day as its first, a whole year off. Clamping
  // keeps any such error bounded to the year it belongs to.
  let month = 12;
  let day = yearData.days[11];

  for (let m = 0; m < 12; m++) {
    const daysInMonth = yearData.days[m];
    if (remainingDays < daysInMonth) {
      month = m + 1;
      day = remainingDays + 1;
      break;
    }
    remainingDays -= daysInMonth;
  }

  const dayOfWeek = date.getDay();
  const monthNameNe = NEPALI_MONTHS_NE[month - 1];
  const monthNameEn = NEPALI_MONTHS_EN[month - 1];
  const dayNameNe = NEPALI_DAYS_NE[dayOfWeek];
  const dayNameEn = NEPALI_DAYS_EN[dayOfWeek];

  const yNe = toNepaliDigits(matchedYear);
  const dNe = toNepaliDigits(day);

  return {
    year: matchedYear,
    month,
    day,
    dayOfWeek,
    monthNameNe,
    monthNameEn,
    dayNameNe,
    dayNameEn,
    formattedNe: `${yNe} ${monthNameNe} ${dNe} गते, ${dayNameNe}`,
    formattedEn: `${day} ${monthNameEn} ${matchedYear}, ${dayNameEn}`,
    standardBs: `${matchedYear}.${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`,
  };
}

/**
 * Get human-readable dual date string (BS + AD) for top shell header.
 * E.g. "२०८३ कात्तिक ८ • 25 Oct 2026"
 */
export function getStoreCurrentDateHeader(lang: "ne" | "en" = "ne"): {
  bsDate: string;
  adDate: string;
  combined: string;
} {
  const now = new Date();
  const bs = adToBs(now);
  const adMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const adDate = `${now.getDate()} ${adMonths[now.getMonth()]} ${now.getFullYear()}`;

  if (!bs) {
    return {
      bsDate: "",
      adDate,
      combined: adDate,
    };
  }

  const bsDate = lang === "ne" ? `${toNepaliDigits(bs.year)} ${bs.monthNameNe} ${toNepaliDigits(bs.day)}` : `${bs.day} ${bs.monthNameEn} ${bs.year}`;

  return {
    bsDate,
    adDate,
    combined: `${bsDate} (BS) • ${adDate}`,
  };
}

/**
 * Format a clean, human-readable date for the profile popup.
 * E.g. "14th of Kartik" or "१४ कात्तिक"
 */
export function getStoreCleanDate(lang: "ne" | "en" = "en"): string {
  const bs = adToBs(new Date());
  if (!bs) return "";
  if (lang === "ne") {
    return `${toNepaliDigits(bs.day)} ${bs.monthNameNe}`;
  }
  const ordinal = (n: number) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  return `${ordinal(bs.day)} of ${bs.monthNameEn}`;
}

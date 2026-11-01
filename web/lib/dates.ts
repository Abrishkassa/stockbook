import type { Locale } from "./i18n/types";

export const ADDIS_TIME_ZONE = "Africa/Addis_Ababa";

// Ethiopia has used UTC+3 all year since 1942, with no daylight-saving change. A fixed
// offset matches the backend's Africa/Addis_Ababa day and avoids depending on the host's
// ICU time-zone data for every request.
const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Amharic month names come from Intl, but the calendar stays Gregorian and the day-first
 * order stays the same as English. English keeps the hand-written short names so its
 * output does not change.
 */
function monthName(monthIndex: number, locale: Locale): string {
  if (locale === "en") return MONTHS[monthIndex];
  const date = new Date(Date.UTC(2026, monthIndex, 1));
  return new Intl.DateTimeFormat("am-ET", {
    month: "short",
    timeZone: "UTC",
    calendar: "gregory",
  }).format(date);
}

export function addisToday(now: Date = new Date()): string {
  const addis = new Date(now.getTime() + ADDIS_OFFSET_MS);
  const year = addis.getUTCFullYear();
  const month = String(addis.getUTCMonth() + 1).padStart(2, "0");
  const day = String(addis.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function formatAddisDate(date: string, locale: Locale = "en"): string {
  const [year, month, day] = date.split("-").map(Number);

  return `${day} ${monthName(month - 1, locale)} ${year}`;
}

export function formatAddisShortDate(
  date: string,
  locale: Locale = "en",
): string {
  const [, month, day] = date.split("-").map(Number);

  return `${day} ${monthName(month - 1, locale)}`;
}

export function formatAddisDateTime(
  value: string | Date,
  locale: Locale = "en",
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const addis = new Date(date.getTime() + ADDIS_OFFSET_MS);
  const day = addis.getUTCDate();
  const month = monthName(addis.getUTCMonth(), locale);
  const year = addis.getUTCFullYear();
  const hours = String(addis.getUTCHours()).padStart(2, "0");
  const minutes = String(addis.getUTCMinutes()).padStart(2, "0");

  return `${day} ${month} ${year}, ${hours}:${minutes}`;
}

/**
 * Returns Addis calendar dates oldest first, ending at endDate. UTC arithmetic keeps the
 * range at exactly `days` entries even when it crosses a month or year boundary.
 */
export function addisDateRange(endDate: string, days: number): string[] {
  if (!Number.isInteger(days) || days < 1) {
    throw new Error("days must be a positive integer");
  }

  const [year, month, day] = endDate.split("-").map(Number);
  const end = Date.UTC(year, month - 1, day);

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(end - (days - 1 - index) * 86_400_000);
    const dateYear = date.getUTCFullYear();
    const dateMonth = String(date.getUTCMonth() + 1).padStart(2, "0");
    const dateDay = String(date.getUTCDate()).padStart(2, "0");

    return `${dateYear}-${dateMonth}-${dateDay}`;
  });
}

import type { Locale } from "@/lib/preferences";

/*
 * Locale-aware presentation helpers. Stored timestamps are never changed; every
 * schedule is shown in Asia/Jakarta (WIB) in both languages.
 */
export const INTL_LOCALE: Record<Locale, string> = { id: "id-ID", en: "en-GB" };
export const SERVICE_TIME_ZONE = "Asia/Jakarta";

export function formatDateTime(value: string | Date, locale: Locale = "id") {
  return `${new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "long", timeStyle: "short", timeZone: SERVICE_TIME_ZONE }).format(new Date(value))} WIB`;
}
export function formatDate(value: string | Date, locale: Locale = "id", options: Intl.DateTimeFormatOptions = { dateStyle: "long" }) {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: SERVICE_TIME_ZONE, ...options }).format(new Date(value));
}
/** Calendar date strings (YYYY-MM-DD) are formatted at noon UTC so the day never shifts. */
export function formatCalendarDate(value: string, locale: Locale = "id", options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" }) {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: "UTC", ...options }).format(new Date(`${value}T12:00:00Z`));
}
export function formatTime(value: string | Date, locale: Locale = "id") {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: SERVICE_TIME_ZONE }).format(new Date(value));
}
export function formatNumber(value: number, locale: Locale = "id") {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value);
}

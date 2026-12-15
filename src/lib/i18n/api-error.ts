import type { Locale } from "@/lib/preferences";
import type { Dictionary } from "./index";

type ErrorBody = { error?: { code?: unknown; message?: unknown } } | null | undefined;

/**
 * Interface copy for an API failure. Indonesian keeps the server's curated
 * Indonesian message (the authoritative wording). Other languages map the
 * stable error code, then the HTTP status, to catalog text, so raw backend text
 * is never shown untranslated. Diagnostic details are never displayed.
 */
export function apiErrorMessage(t: Dictionary, locale: Locale, body: ErrorBody, status: number, fallback: string, codes: Record<string, string> = {}) {
  const message = body?.error?.message;
  // Indonesian keeps the exact pre-i18n behaviour: server message, else the caller's fallback.
  if (locale === "id") return typeof message === "string" && message.trim() ? message : fallback;
  const code = body?.error?.code;
  const byCode = t.common.apiErrors.codes as Record<string, string>;
  if (typeof code === "string" && (codes[code] ?? byCode[code])) return codes[code] ?? byCode[code];
  if (status === 401) return t.common.apiErrors.session;
  if (status === 403) return t.common.apiErrors.forbidden;
  if (status === 404) return t.common.apiErrors.notFound;
  if (status === 409) return t.common.apiErrors.conflict;
  if (status === 400 || status === 422) return t.common.apiErrors.invalid;
  if (status === 429) return t.common.apiErrors.rateLimited;
  if (status >= 500) return t.common.apiErrors.unavailable;
  return fallback;
}

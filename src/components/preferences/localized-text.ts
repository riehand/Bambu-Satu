"use client";
import { useCallback, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import { apiErrorMessage } from "@/lib/i18n/api-error";
import type { Locale } from "@/lib/preferences";
import { useI18n } from "./preference-provider";

/**
 * A message kept in state as "how to say it" rather than as finished text, so
 * an error or confirmation already on screen follows a later language switch.
 */
export type Message = (t: Dictionary, locale: Locale) => string;

/** Like useState("") for a message: returns the text in the current language and a setter ("" clears). */
export function useLocalizedText() {
  const { t, locale } = useI18n();
  const [message, setMessage] = useState<Message | null>(null);
  // Wrapped in a function so React stores the message instead of calling it as an updater.
  const set = useCallback((next: Message | "") => setMessage(() => (next === "" ? null : next)), []);
  return [message ? message(t, locale) : "", set] as const;
}

/** An API failure as a Message: Indonesian keeps the server's curated text, other languages map the code. */
export function apiErrorText(body: Parameters<typeof apiErrorMessage>[2], status: number, fallback: (t: Dictionary) => string, codes?: (t: Dictionary) => Record<string, string>): Message {
  return (t, locale) => apiErrorMessage(t, locale, body, status, fallback(t), codes?.(t) ?? {});
}

/** A server success message: Indonesian shows the server's own text, other languages the catalog text. */
export function serverText(serverMessage: unknown, localized: (t: Dictionary) => string): Message {
  return (t, locale) => locale === "id" && typeof serverMessage === "string" && serverMessage.trim() ? serverMessage : localized(t);
}

/** Error carrying a Message, so catch blocks can tell localized failures from network errors. */
export class LocalizedError extends Error {
  constructor(readonly text: Message, readonly status?: number) { super("localized"); }
}

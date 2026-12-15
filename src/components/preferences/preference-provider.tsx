"use client";
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dictionaries } from "@/lib/i18n";
import { DEFAULT_LOCALE, DEFAULT_THEME, LOCALE_COOKIE, THEME_COOKIE, preferenceCookie, type Locale, type Theme } from "@/lib/preferences";

type PreferenceState = { locale: Locale; theme: Theme; setLocale: (locale: Locale) => void; setTheme: (theme: Theme) => void; refreshing: boolean };
const PreferenceContext = createContext<PreferenceState>({ locale: DEFAULT_LOCALE, theme: DEFAULT_THEME, setLocale: () => {}, setTheme: () => {}, refreshing: false });

/**
 * Holds the language and theme for client components. Changing a preference
 * writes its cookie, updates the <html> attributes and re-renders in place:
 * client state (answers, drafts, unsaved edits) is kept because nothing is
 * remounted. Server-rendered text is refreshed with router.refresh(), which
 * re-reads data without any mutation.
 */
export function PreferenceProvider({ initialLocale, initialTheme, children }: { initialLocale: Locale; initialTheme: Theme; children: React.ReactNode }) {
  const [locale, setLocaleState] = useState(initialLocale);
  const [theme, setThemeState] = useState(initialTheme);
  const [refreshing, startTransition] = useTransition();
  const router = useRouter();
  // Re-apply after React resets <html> attributes (development remount) and on every change.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.lang = locale;
  }, [theme, locale]);
  const setLocale = useCallback((next: Locale) => {
    document.cookie = preferenceCookie(LOCALE_COOKIE, next, location.protocol === "https:");
    setLocaleState(next);
    startTransition(() => router.refresh());
  }, [router]);
  const setTheme = useCallback((next: Theme) => {
    document.cookie = preferenceCookie(THEME_COOKIE, next, location.protocol === "https:");
    setThemeState(next);
  }, []);
  const value = useMemo(() => ({ locale, theme, setLocale, setTheme, refreshing }), [locale, theme, setLocale, setTheme, refreshing]);
  // The streamed server HTML carries the language on this layout-neutral wrapper,
  // so readers without JavaScript (and crawlers) get the right lang even though the
  // static <html> shell can only hold the default. The theme stays on <html> only:
  // without JavaScript the page is consistently light rather than half-themed.
  return <PreferenceContext value={value}><div lang={locale} style={{ display: "contents" }}>{children}</div></PreferenceContext>;
}

export function usePreferences() { return useContext(PreferenceContext); }
export function useI18n() {
  const { locale } = useContext(PreferenceContext);
  return { locale, t: dictionaries[locale] };
}

/*
 * Presentation preferences (Phase 9 Sprint 4). Language and theme only: never
 * authentication, authorisation, clinical eligibility or personal data.
 * Stored in two first-party, non-HttpOnly cookies so the server can render the
 * right language and an inline script can apply the theme before first paint.
 * Values are validated on every read; anything unexpected falls back to the
 * defaults (Indonesian, light).
 */
export const LOCALES = ["id", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_LOCALE: Locale = "id";
export const DEFAULT_THEME: Theme = "light";
export const LOCALE_COOKIE = "wb-locale";
export const THEME_COOKIE = "wb-theme";
const ONE_YEAR = 60 * 60 * 24 * 365;

export function parseLocale(value: unknown): Locale {
  return value === "en" ? "en" : DEFAULT_LOCALE;
}
export function parseTheme(value: unknown): Theme {
  return value === "dark" ? "dark" : DEFAULT_THEME;
}

/** Serialised Set-Cookie value for document.cookie. Values are already validated literals. */
export function preferenceCookie(name: typeof LOCALE_COOKIE | typeof THEME_COOKIE, value: Locale | Theme, secure: boolean) {
  return `${name}=${value}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Runs in <head> before paint. Only the two whitelisted values are ever applied. */
export const PREFERENCE_SCRIPT = `(function(){try{var d=document.documentElement,c=document.cookie,t=/(?:^|;\\s*)${THEME_COOKIE}=(light|dark)(?:;|$)/.exec(c),l=/(?:^|;\\s*)${LOCALE_COOKIE}=(id|en)(?:;|$)/.exec(c);d.setAttribute("data-theme",t?t[1]:"${DEFAULT_THEME}");d.lang=l?l[1]:"${DEFAULT_LOCALE}"}catch(e){}})()`;

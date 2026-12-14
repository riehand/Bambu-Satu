import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, THEME_COOKIE, parseLocale, parseTheme } from "@/lib/preferences";
import { dictionaries } from "./index";

/**
 * Request-scoped preference read for Server Components. Must run inside a
 * Suspense boundary (Cache Components). The cookies are presentation-only and
 * are validated; they never influence authorisation or data access.
 */
export const getPreferences = cache(async () => {
  const store = await cookies();
  return { locale: parseLocale(store.get(LOCALE_COOKIE)?.value), theme: parseTheme(store.get(THEME_COOKIE)?.value) };
});

export async function getI18n() {
  const { locale } = await getPreferences();
  return { locale, t: dictionaries[locale] };
}

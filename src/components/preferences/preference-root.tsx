import { getPreferences } from "@/lib/i18n/server";
import { PreferenceProvider } from "./preference-provider";

/** Reads the validated preference cookies once per request (inside the root Suspense boundary). */
export async function PreferenceRoot({ children }: { children: React.ReactNode }) {
  const { locale, theme } = await getPreferences();
  return <PreferenceProvider initialLocale={locale} initialTheme={theme}>{children}</PreferenceProvider>;
}

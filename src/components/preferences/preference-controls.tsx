"use client";
import { LOCALES, type Locale, type Theme } from "@/lib/preferences";
import { useI18n, usePreferences } from "./preference-provider";
import styles from "./preference-controls.module.css";

function Sun() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>;
}
function Moon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>;
}

/**
 * Language and theme switches. Each is a labelled group of two toggle buttons
 * (aria-pressed), reachable by keyboard and usable on narrow screens.
 * `compact` hides the visible theme words (icons keep accessible names).
 */
export function PreferenceControls({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const { locale, theme, setLocale, setTheme, refreshing } = usePreferences();
  const { t } = useI18n();
  const p = t.common.preferences;
  const themes: { value: Theme; label: string; short: string; icon: React.ReactNode }[] = [
    { value: "light", label: p.lightLabel, short: p.light, icon: <Sun/> },
    { value: "dark", label: p.darkLabel, short: p.dark, icon: <Moon/> },
  ];
  return <div className={`${styles.controls} ${compact ? styles.compact : ""} ${className}`} data-preference-controls="">
    <div role="group" aria-label={p.language} className={styles.group} aria-busy={refreshing || undefined}>
      {LOCALES.map((value: Locale) => <button key={value} type="button" lang={value} className={styles.option}
        aria-pressed={locale === value} aria-label={p.languageNames[value]} title={p.languageNames[value]}
        onClick={() => { if (locale !== value) setLocale(value); }}>{value.toUpperCase()}</button>)}
    </div>
    <div role="group" aria-label={p.theme} className={styles.group}>
      {themes.map(item => <button key={item.value} type="button" className={styles.option}
        aria-pressed={theme === item.value} aria-label={item.label} title={item.label}
        onClick={() => { if (theme !== item.value) setTheme(item.value); }}>{item.icon}<span className={styles.word}>{item.short}</span></button>)}
    </div>
    <span className={styles.srOnly} aria-live="polite" aria-atomic="true">{refreshing ? p.updating : ""}</span>
  </div>;
}

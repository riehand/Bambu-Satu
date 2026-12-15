import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { dictionaries } from "@/lib/i18n";
import { apiErrorMessage } from "@/lib/i18n/api-error";
import { formatCalendarDate, formatDateTime, formatNumber, formatTime } from "@/lib/i18n/format";
import { DEFAULT_LOCALE, DEFAULT_THEME, LOCALE_COOKIE, PREFERENCE_SCRIPT, THEME_COOKIE, parseLocale, parseTheme, preferenceCookie } from "@/lib/preferences";
import { PROCESSING_CONSENT_TEXT, PROCESSING_CONSENT_VERSION } from "@/lib/assessment/consent";
import { DASS_CATEGORY_LABELS } from "@/lib/assessment/scoring/dass21";
import { DEVELOPMENT_POLICY_NOTICE } from "@/lib/consultations/policy";

// Synthetic values only. Phase 9 Sprint 4 preference, catalog and formatting checks.

type Node = unknown;
/** Keys present only in English: notices that explain approved Indonesian wording. */
const ENGLISH_ONLY_NOTICES = new Set(["public.translationNotice", "assessment.approvedLanguage", "assessment.consentLanguage", "participant.chatbot.approvedWording"]);

function walk(id: Node, en: Node, path: string, problems: string[]) {
  if (typeof id === "function" || typeof en === "function") {
    if (typeof id !== "function" || typeof en !== "function") { problems.push(`${path}: function in one locale only`); return; }
    if (id.length !== en.length) problems.push(`${path}: different parameter count`);
    const sample = Array.from({ length: id.length }, (_, index) => index + 2);
    for (const [locale, fn] of [["id", id], ["en", en]] as const) {
      const out = (fn as (...args: unknown[]) => unknown)(...sample);
      if (typeof out !== "string" || !out.trim()) problems.push(`${path}: ${locale} returned empty text`);
    }
    return;
  }
  if (typeof id === "string" || typeof en === "string") {
    if (typeof id !== "string" || typeof en !== "string") { problems.push(`${path}: string in one locale only`); return; }
    if (ENGLISH_ONLY_NOTICES.has(path)) { if (!en.trim()) problems.push(`${path}: English notice missing`); if (id !== "") problems.push(`${path}: Indonesian notice should be empty`); return; }
    if (!id.trim()) problems.push(`${path}: empty Indonesian text`);
    if (!en.trim()) problems.push(`${path}: empty English text`);
    return;
  }
  if (Array.isArray(id) || Array.isArray(en)) {
    if (!Array.isArray(id) || !Array.isArray(en) || id.length !== en.length) { problems.push(`${path}: array length differs`); return; }
    id.forEach((item, index) => walk(item, en[index], `${path}[${index}]`, problems));
    return;
  }
  if (id && en && typeof id === "object" && typeof en === "object") {
    const idKeys = Object.keys(id).sort(), enKeys = Object.keys(en).sort();
    for (const key of new Set([...idKeys, ...enKeys])) {
      if (!(key in id) || !(key in en)) { problems.push(`${path}.${key}: missing in ${key in id ? "en" : "id"}`); continue; }
      walk((id as Record<string, Node>)[key], (en as Record<string, Node>)[key], path ? `${path}.${key}` : key, problems);
    }
    return;
  }
  problems.push(`${path}: unexpected value`);
}

describe("message catalogs", () => {
  it("have the same keys, shapes and non-empty text in Indonesian and English", () => {
    const problems: string[] = [];
    walk(dictionaries.id, dictionaries.en, "", problems);
    expect(problems).toEqual([]);
  });

  it("actually translate the interface (English differs from Indonesian for most strings)", () => {
    const pairs: [string, string][] = [];
    const collect = (id: Node, en: Node) => {
      if (typeof id === "string" && typeof en === "string") pairs.push([id, en]);
      else if (id && en && typeof id === "object") for (const key of Object.keys(id)) collect((id as Record<string, Node>)[key], (en as Record<string, Node>)[key]);
    };
    collect(dictionaries.id, dictionaries.en);
    const same = pairs.filter(([id, en]) => id === en && id.length > 12);
    // Product names, instrument names and status words such as "Normal" may legitimately match.
    expect(same.length / pairs.length).toBeLessThan(0.03);
  });

  it("keep Indonesian status and category labels identical to the stored-enum labels used elsewhere", () => {
    expect(dictionaries.id.assessment.categories).toEqual(DASS_CATEGORY_LABELS);
    expect(Object.keys(dictionaries.en.assessment.categories)).toEqual(Object.keys(DASS_CATEGORY_LABELS));
    expect(dictionaries.id.services.consultation.devNotice).toBe(DEVELOPMENT_POLICY_NOTICE);
  });

  it("never contain the versioned processing consent statement or published instrument content", () => {
    const serialized = JSON.stringify(dictionaries);
    expect(PROCESSING_CONSENT_VERSION).toBe("assessment-processing-id-v1");
    expect(serialized).not.toContain(PROCESSING_CONSENT_TEXT);
    expect(serialized).not.toContain("Saya memahami dan menyetujui tujuan serta ruang lingkup berbagi hasil asesmen.");
    // English explains that approved wording stays in its approved language instead of translating it.
    expect(dictionaries.en.assessment.approvedLanguage).toMatch(/approved Indonesian version/);
    expect(dictionaries.en.assessment.consentLanguage).toMatch(/approved Indonesian wording/);
  });
});

describe("preference values", () => {
  it("default to Indonesian and light and accept only whitelisted values", () => {
    expect([DEFAULT_LOCALE, DEFAULT_THEME]).toEqual(["id", "light"]);
    expect(parseLocale("en")).toBe("en");
    expect(parseLocale("id")).toBe("id");
    for (const bad of ["EN", "fr", "", undefined, null, "en;", "<script>", 1]) expect(parseLocale(bad)).toBe("id");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    for (const bad of ["Dark", "system", "high-contrast", "", undefined, "dark\n"]) expect(parseTheme(bad)).toBe("light");
  });

  it("serialise first-party, non-sensitive cookies that are separate from authentication cookies", () => {
    expect(LOCALE_COOKIE).toBe("wb-locale");
    expect(THEME_COOKIE).toBe("wb-theme");
    expect(preferenceCookie(LOCALE_COOKIE, "en", true)).toBe("wb-locale=en; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    expect(preferenceCookie(THEME_COOKIE, "dark", false)).toBe("wb-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax");
    expect(preferenceCookie(THEME_COOKIE, "dark", false)).not.toMatch(/HttpOnly|Domain=/i);
  });

  function runScript(cookie: string) {
    const attributes: Record<string, string> = {};
    const documentElement = { lang: "", setAttribute: (name: string, value: string) => { attributes[name] = value; } };
    runInNewContext(PREFERENCE_SCRIPT, { document: { cookie, documentElement } });
    return { theme: attributes["data-theme"], lang: documentElement.lang };
  }

  it("apply the saved theme and language before paint, independently of each other", () => {
    expect(runScript("")).toEqual({ theme: "light", lang: "id" });
    expect(runScript("wb-theme=dark")).toEqual({ theme: "dark", lang: "id" });
    expect(runScript("wb-locale=en")).toEqual({ theme: "light", lang: "en" });
    expect(runScript("sb-session=abc; wb-locale=en; wb-theme=dark")).toEqual({ theme: "dark", lang: "en" });
    expect(runScript("wb-theme=light; wb-locale=id")).toEqual({ theme: "light", lang: "id" });
  });

  it("ignore tampered or look-alike cookies", () => {
    expect(runScript("wb-theme=purple; wb-locale=fr")).toEqual({ theme: "light", lang: "id" });
    expect(runScript("xwb-theme=dark; wb-locale=en-US")).toEqual({ theme: "light", lang: "id" });
    expect(runScript('wb-theme=dark"><script>; wb-locale=en<')).toEqual({ theme: "light", lang: "id" });
  });

  it("does not throw when cookies are unreadable", () => {
    const documentElement = { lang: "", setAttribute: () => undefined };
    const document = { documentElement, get cookie(): string { throw new Error("blocked"); } };
    expect(() => runInNewContext(PREFERENCE_SCRIPT, { document })).not.toThrow();
  });
});

describe("locale-aware formatting", () => {
  const instant = "2026-03-04T03:05:00.000Z"; // 10:05 WIB

  it("always shows Asia/Jakarta time with the WIB label in both languages", () => {
    expect(formatDateTime(instant, "id")).toBe("4 Maret 2026 pukul 10.05 WIB");
    expect(formatDateTime(instant, "en")).toBe("4 March 2026 at 10:05 WIB");
    expect(formatTime("2026-03-04T16:59:00.000Z", "en")).toBe("23:59");
  });

  it("formats calendar dates without shifting the day", () => {
    expect(formatCalendarDate("2026-12-31", "id")).toBe("Kamis, 31 Desember 2026");
    expect(formatCalendarDate("2026-12-31", "en")).toBe("Thursday, 31 December 2026");
  });

  it("formats numbers per locale without changing the value", () => {
    expect(formatNumber(12345.5, "id")).toBe("12.345,5");
    expect(formatNumber(12345.5, "en")).toBe("12,345.5");
  });

  it("interpolates and pluralises English copy", () => {
    expect(dictionaries.en.assessment.instrument.questions(1)).toBe("1 question");
    expect(dictionaries.en.assessment.instrument.questions(21)).toBe("21 questions");
    expect(dictionaries.en.assessment.questionnaire.missing(1)).toBe("1 question is still unanswered. Answer them all before submitting.");
    expect(dictionaries.id.assessment.questionnaire.savedCount(12)).toBe("12 dari 35 jawaban tersimpan");
  });
});

describe("API error messages", () => {
  const { id, en } = dictionaries;
  const body = { error: { code: "SLOT_ALREADY_BOOKED", message: "Sesi ini baru saja dipesan." } };

  it("keeps the curated Indonesian server message, else the caller's fallback", () => {
    expect(apiErrorMessage(id, "id", body, 409, "fallback", id.services.codes)).toBe("Sesi ini baru saja dipesan.");
    expect(apiErrorMessage(id, "id", { error: { code: "X" } }, 409, "fallback")).toBe("fallback");
    expect(apiErrorMessage(id, "id", null, 500, "fallback")).toBe("fallback");
  });

  it("maps stable codes, then HTTP status, to English and never shows raw backend text", () => {
    expect(apiErrorMessage(en, "en", body, 409, "fallback", en.services.codes)).toBe("This session was just booked or closed.");
    expect(apiErrorMessage(en, "en", { error: { code: "RATE_LIMITED", message: "Terlalu banyak" } }, 429, "fallback")).toBe(en.common.apiErrors.codes.RATE_LIMITED);
    expect(apiErrorMessage(en, "en", { error: { code: "UNKNOWN", message: "Kesalahan internal" } }, 503, "fallback")).toBe(en.common.apiErrors.unavailable);
    expect(apiErrorMessage(en, "en", { error: { message: "Pesan mentah" } }, 200, "fallback")).toBe("fallback");
  });
});

describe("theme tokens", () => {
  const css = readFileSync("src/app/tokens.css", "utf8");
  function block(selector: RegExp) {
    const match = selector.exec(css);
    if (!match) throw new Error(`missing ${selector}`);
    const body = css.slice(match.index + match[0].length, css.indexOf("}", match.index));
    return Object.fromEntries([...body.matchAll(/--(wb-[a-z0-9-]+):\s*(#[0-9a-f]{6})/g)].map(item => [item[1], item[2]]));
  }
  const light = block(/:root,\s*\[data-theme="light"\]\s*\{/);
  const dark = block(/\[data-theme="dark"\]\s*\{/);
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  it("define the same semantic tokens in both themes", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  // [foreground, background, minimum ratio]. 4.5:1 for text, 3:1 for UI boundaries and focus.
  const pairs: [string, string, number][] = [
    ["wb-ink", "wb-surface", 4.5], ["wb-ink", "wb-mint", 4.5], ["wb-ink", "wb-pale", 4.5], ["wb-ink", "wb-surface-raised", 4.5],
    ["wb-muted", "wb-surface", 4.5], ["wb-muted", "wb-mint", 4.5], ["wb-muted", "wb-pale", 4.5],
    ["wb-subtle", "wb-surface", 4.5],
    ["wb-green", "wb-surface", 4.5], ["wb-green", "wb-mint", 4.5],
    ["wb-on-primary", "wb-primary", 4.5], ["wb-on-primary", "wb-primary-hover", 4.5], ["wb-on-primary", "wb-primary-strong", 4.5],
    ["wb-disabled-ink", "wb-disabled-bg", 4.5],
    ["wb-success-ink", "wb-success-bg", 4.5], ["wb-warning-ink", "wb-warning-bg", 4.5], ["wb-danger-ink", "wb-danger-bg", 4.5],
    ["wb-danger", "wb-surface", 4.5], ["wb-info", "wb-info-bg", 4.5], ["wb-neutral-ink", "wb-neutral-bg", 4.5],
    ["wb-cat-mild", "wb-surface", 4.5], ["wb-cat-severe", "wb-surface", 4.5], ["wb-tag-ink", "wb-tag-bg", 4.5], ["wb-avatar-ink", "wb-avatar-from", 4.5],
    ["wb-ink", "wb-chat-own", 4.5], ["wb-ink", "wb-chat-peer", 4.5], ["wb-ink", "wb-table-head", 4.5],
    ["wb-banner-ink", "wb-banner-bg", 4.5], ["wb-banner-muted", "wb-banner-bg", 4.5], ["wb-banner-accent", "wb-banner-bg", 4.5],
    ["wb-input-border", "wb-surface", 3], ["wb-focus", "wb-surface", 3], ["wb-focus", "wb-mint", 3], ["wb-bar", "wb-track", 1.5],
  ];
  for (const [theme, tokens] of [["light", light], ["dark", dark]] as const) {
    it(`meet WCAG 2.2 AA contrast for representative pairs in the ${theme} theme`, () => {
      const failures = pairs.map(([fg, bg, min]) => ({ pair: `${fg} on ${bg}`, ratio: Number(contrast(tokens[fg], tokens[bg]).toFixed(2)), min }))
        .filter(row => row.ratio < row.min);
      expect(failures).toEqual([]);
    });
  }

  it("keeps the green brand identity in dark mode instead of inverting colours", () => {
    const hue = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return g > r && g >= b; };
    expect(hue(dark["wb-primary"])).toBe(true);
    expect(hue(dark["wb-green"])).toBe(true);
    expect(luminance(dark["wb-mint"])).toBeLessThan(0.05);
  });
});

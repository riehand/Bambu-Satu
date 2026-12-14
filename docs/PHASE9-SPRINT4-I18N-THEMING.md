# Phase 9 Sprint 4 (P9-06): Internationalization and light/dark theming

Status: implemented locally on `feat/phase9-sprint4-i18n-theming` (base: Sprint 3 commit `894815e`). **Uncommitted, not pushed, not merged, not deployed. Not production-ready.** Hosted acceptance has not been tested. The browser evidence comes from the Vite harness with mocked APIs.

## 1. Requirements

- The user can choose the language (Indonesian/English) and the theme (light/dark) independently. Defaults are Indonesian and light, which keep the previous look.
- Choices persist across refresh, navigation and sign-in state, for every role and on public pages. Invalid values fall back safely to the defaults.
- No flash of the wrong theme or language, and no remount that loses form state.
- Preferences never touch the database, authentication cookies, permissions, clinical eligibility or data access.
- All interface copy is localized: public, auth, participant, assessment, booking, consultation and chat, consent, psychologist and Super Admin.
- Clinical instrument content, the processing consent and the approved chatbot consent wording stay in their approved Indonesian. Names, profile text, chat messages and audit values are never translated.
- Dates and times follow the locale and are always shown in WIB (Asia/Jakarta).
- Dark mode uses semantic tokens, keeps the green identity and meets WCAG 2.2 AA. There is no CSS inversion and no redesign.

## 2. Preference architecture

| Piece | File | Notes |
|---|---|---|
| Values, cookies, pre-paint script | `src/lib/preferences.ts` | `wb-locale` = `id`\|`en`, `wb-theme` = `light`\|`dark`. 1 year, `Path=/`, `SameSite=Lax`, `Secure` on https, not HttpOnly (presentation only). Whitelist parsing; anything else means the default. |
| Pre-paint | `src/app/layout.tsx` | An inline `PREFERENCE_SCRIPT` in `<head>` sets `data-theme` and `lang` before first paint. `suppressHydrationWarning` applies to `<html>` only. |
| Server read | `src/lib/i18n/server.ts`, `src/components/preferences/preference-root.tsx` | `getPreferences()` / `getI18n()` (React `cache` + `cookies()`), rendered inside `<Suspense>` as Cache Components require. |
| Client state | `src/components/preferences/preference-provider.tsx` | `useI18n()` → `{ locale, t }`. A language switch writes the cookie, updates context in place and runs `router.refresh()` in a transition. Nothing is remounted, so answers, drafts and unsaved edits stay. A theme switch only sets the cookie and the attribute. |
| Controls | `src/components/preferences/preference-controls.tsx` | Two labelled `role=group` sets of toggle buttons (`aria-pressed`): ID/EN and sun/moon. Keyboard operable, a polite live region (not `role=status`) and a compact mode for the questionnaire. |

Placement: landing nav, help and privacy pages, auth shell (login/register), participant header, questionnaire header, psychologist workspace header and admin header. Data loaders never read the preference cookie. The assessment loader returns a stable `code`, and the client chooses the copy.

## 3. Localization strategy

- Catalogs: `src/lib/i18n/messages/{common,auth,public,assessment,participant,services,psychologist,booking,admin}.ts`, each `const id = {...}; const en: typeof id = {...}`. TypeScript enforces key parity, and `tests/i18n-preferences.test.ts` checks deep parity, function arity and non-empty text.
- Interpolation uses typed functions (for example `questions(n)` for English plurals).
- API errors: `apiErrorMessage()` (`src/lib/i18n/api-error.ts`). Indonesian shows the curated server message (unchanged behaviour). English maps the stable `error.code`, then the HTTP status, then the caller's fallback. Raw backend text is never shown in English.
- Language-change safety: errors and notices are held as keys, codes or `{body,status}` and resolved at render time, so a language switch re-translates visible messages without new requests. Polling loops (consultations, chat) read copy through a ref, so switching does not restart them.
- Formatting: `src/lib/i18n/format.ts` (`id-ID` / `en-GB`, always `Asia/Jakarta`, "WIB" label). Enum values are stored and sent unchanged; only their labels are localized.

## 4. Coverage matrix

| Role | Page / component | id | en | Notes |
|---|---|---|---|---|
| Public | Landing, help, privacy | ✓ | ✓ | English help/privacy shows a "reference text is Indonesian" notice |
| Public | Login, register (+ API error codes) | ✓ | ✓ | Auth routes now return `code`/`field`/`result`; messages unchanged |
| Shared | Back navigation, error, not-found, loading, service unavailable, logout, recovery | ✓ | ✓ | |
| Participant | Shell/nav, dashboard, upcoming appointment | ✓ | ✓ | |
| Participant | Assessment introduction, instrument introductions, questionnaire, review | ✓ | ✓ | Items, options and instructions stay verbatim (`lang="id"`) with an English notice |
| Participant | Results, history, score cards, charts | ✓ | ✓ | Category labels localized; scores unchanged |
| Participant | Psychologist directory and detail, booking | ✓ | ✓ | Psychologist profile text is user data and is not translated |
| Participant | Appointments, report consent, privacy | ✓ | ✓ | Consent statements need review (§7) |
| Participant | Chatbot consent | ✓ | ✓ | Disclosure and consent statement are verbatim Indonesian; English explains this |
| Participant/Psychologist | Consultations dashboard, chat panel | ✓ | ✓ | Messages and names never translated |
| Psychologist | Workspace shell, dashboard, profile view/editor, availability editor, appointment list, shared report | ✓ | ✓ | |
| Super Admin | Header, overview, statistics, periods (create/edit/activate/quota), psychologists, appointments, users, audit, filters, pagination, confirm dialogs, error codes | ✓ | ✓ | Roles, audit actions, IDs and stored values are shown verbatim |

Not converted: `src/components/participant/report-download.tsx` and `src/components/reports/file-download.tsx` (legacy PDF flow, not mounted in the current routes; left untouched so the PDF flow isn't reactivated), and `chatbot-consent-preview.tsx` (a local design candidate, not mounted).

## 5. Tokens and dark mode

- `src/app/tokens.css` defines about 60 semantic `--wb-*` tokens for light (the previous palette) and dark (deep green-black surfaces, light green accents). Tailwind utilities `*-wb-*` are mapped in `src/app/globals.css`. Role stylesheets reference only tokens.
- Contrast is checked automatically (`tests/i18n-preferences.test.ts`): 34 representative pairs per theme. Text needs ≥ 4.5:1; input borders, focus and chart bars need ≥ 3:1 or the stated minimum. The check found three light-theme misses (subtle caption text 4.27:1, disabled text 4.32:1, input border 2.67:1). The tokens were darkened slightly (`--wb-subtle #5f7369`, `--wb-disabled-ink #4f6359`, `--wb-input-border #7a8e84`).
- Reduced motion: `prefers-reduced-motion: reduce` disables transitions and animations globally, including during theme switches.
- The green identity is checked in a test (dark primary and accent stay green-dominant). There is no third theme and no `filter: invert`.

## 6. Clinical and consent restrictions

- DASS-21/WEMWBS items, instructions, option labels and values, IDs, scoring and report semantics are unchanged. They are rendered from the published database content with `lang="id"`. In English, a notice says they appear in their approved Indonesian version and no approved English version exists.
- The processing consent `PROCESSING_CONSENT_TEXT` (version `assessment-processing-id-v1`) is unchanged and is not in any catalog (tested). English shows an explanatory notice next to it.
- Chatbot consent: the disclosure paragraphs and the checkbox statement stay verbatim Indonesian (`lang="id"`). Only the interface (status, buttons, field labels) is localized. Configured notice values (recipient, scope, retention) are shown as configured. The `LATEST_CONSENTED` contract, the affirmative flag and the policy version are untouched.
- The development consultation notice must equal `DEVELOPMENT_POLICY_NOTICE` (tested).

## 7. Translations needing owner or institutional review (not approved)

The English versions below are working translations. None has been approved by the institution or the clinical owner:

1. Public help and privacy pages (`public.ts`). The Indonesian text remains the reference, and English shows a notice saying so.
2. Booking and report-sharing consent statements (`booking.ts` `availability.consent`, `center.*Consent`).
3. Assessment interface copy around the instruments (`assessment.ts`: intro, instrument introductions, questionnaire, results wording, categories in English).
4. Chatbot consent interface labels (`participant.ts` `chatbot`) and the explanatory notice.
5. Emergency and safety notes (`participant.ts` / `common.ts`).
6. Psychologist session names in English (Morning / Afternoon / Late afternoon).

## 8. Files changed

- New: `src/lib/preferences.ts`, `src/lib/i18n/**`, `src/components/preferences/**`, `src/components/public/{landing-view,info-pages}.tsx`, `src/components/participant/pages.tsx`, `src/components/admin/admin-header.tsx`, `src/components/{loading-view,not-found-view}.tsx`, `src/app/tokens.css`, `tests/i18n-preferences.test.ts`, `tests/browser/phase9-preferences.spec.ts`, `tests/visual/next-image.tsx`.
- Modified: root layout, `globals.css`, all role stylesheets (tokenized), every page and component listed in §4, the auth API routes (additive `code`/`field`/`result`), `src/lib/auth/http.ts` (optional `code`/`field`), `src/lib/assessment/page-data.ts` (additive `code`), the Vite harness (`main.tsx`, `vite.config.ts` Tailwind PostCSS, `next-navigation.ts` `useSearchParams`, `reset.css` layer), `tests/standard-runtime.test.ts` (also asserts the new `code`).
- No schema, migration, SQL, environment, privilege, signing-key or chatbot-policy changes.

## 9. Test results

Run sequentially on 14 December 2026 (Windows, Edge channel for Playwright). Logs: `.tmp/phase9-sprint4-{vitest,browser,build,lint}.log`.

| Step | Command | Result |
|---|---|---|
| Prisma generate | not needed (no schema change; `build:vercel` generates) | — |
| Vitest | `npx vitest run` | **73 files, 911/911 passed** (Sprint 3: 892; +19 in `tests/i18n-preferences.test.ts`) |
| Browser | `PLAYWRIGHT_CHANNEL=msedge npx playwright test` | **233/233 passed** (Sprint 3: 216; +17 in `tests/browser/phase9-preferences.spec.ts`) |
| Build | `npm run build:vercel` | **pass** (46 pages; app routes ◐ partial prerender). The sanitized `[WellBeing] Request failed { stage: 'ASSESSMENT_API' … }` log during prerender also appears in every earlier sprint's build log |
| Type check | `npx tsc --noEmit` | **pass** |
| ESLint | `npm run lint` | **pass, 0 problems** |
| Whitespace | `git diff --check` | **pass** |

New tests:

- `tests/i18n-preferences.test.ts`: catalog deep parity, arity and non-empty text; translation ratio; Indonesian category and dev-notice labels equal the existing constants; the processing consent and chatbot consent statement are absent from catalogs; preference parsing, cookie serialisation, pre-paint script (defaults, independence, tampered and look-alike cookies, unreadable cookies); WIB date/time, calendar date and number formatting in both locales; English plurals; `apiErrorMessage` in id/en; token parity across themes; WCAG contrast (34 pairs per theme); green identity in dark.
- `tests/browser/phase9-preferences.spec.ts`: defaults; independent switching with cookie attributes and persistence across reload and navigation; invalid cookies; keyboard operation; questionnaire answer kept with no extra request on switching; psychologist profile edit kept; booking selection and consent tick kept with no booking request; chat draft kept with no send; English error-code mapping with no raw backend text (and Indonesian server text when switched back); admin audit values verbatim in English/dark; 4 combinations × 3 viewports × 10 views without horizontal overflow (with screenshots); reduced motion.

Existing tests changed (no assertion weakened):

- `tests/standard-runtime.test.ts`: the loader result now also asserts `code: "ASSESSMENT_RUNTIME_UNAVAILABLE"`.
- `tests/browser/phase3.spec.ts`: the stored `SCHEDULED` consultation status is now shown through its label, so the assertion expects `Konsultasi: Terjadwal`.

Regressions found and fixed during validation:

- A `role="status"` live region in the preference controls collided with page status regions. It is now `aria-live` without the role.
- Indonesian loading labels had switched between "..." and "…". The exact original strings were restored per key.
- The assessment loader read the language cookie in its error path (outside a request scope in tests). It now returns a stable `code`, and the client localizes it.
- Three light tokens below AA contrast were darkened (§5).

## 10. Screenshots

`test-results/phase9-sprint4/` (generated by `tests/browser/phase9-preferences.spec.ts`), named `<view>-<locale>-<theme>-<viewport>.png`:

- All four combinations (`id-light`, `id-dark`, `en-light`, `en-dark`) for landing, participant dashboard, psychologist dashboard and admin on desktop, tablet and mobile.
- Mobile captures for login, register, help, questionnaire, results and psychologist profile.
- `questionnaire-en-dark-desktop.png`.

## 11. Limitations

- Browser evidence is from the Vite harness with mocked APIs. Next.js SSR of the pre-paint script is verified by unit test (script behaviour) and by the build, not by a hosted run.
- English translations are unreviewed (§7). Published instruments have no approved English version, so English users see Indonesian items.
- Server-rendered Indonesian messages from APIs are shown verbatim in Indonesian, as before. English relies on stable codes, and codes without a catalog entry fall back to a generic localized message.
- Without JavaScript the page stays in the light theme (the theme is applied by the pre-paint script and the provider). The language is still correct without JavaScript: the streamed content carries `lang` on a layout-neutral wrapper (see §13).
- The static shell of every route is a wordless loading spinner until the request-specific part streams in, because the preference cookies are read inside the root Suspense boundary (see §13).
- `report-download`/`file-download` (legacy PDF) and the unmounted chatbot consent preview were not localized.
- The harness reset stylesheet was adjusted (`a{color:inherit}` moved into a CSS layer) so Tailwind utilities apply. This file is test-only.

## 12. Sprint 5 readiness

Sprint 4 is locally complete and verified with synthetic data. Before Sprint 5 (P9-07, final UI/UX refinement):

1. Owner or institutional review of the English copy in §7 (Sprint 5 can then polish wording without changing meaning).
2. Visual review of the dark-theme screenshots by the product owner; Sprint 5 can tune individual tokens, and the contrast test will guard AA.
3. Decide whether the legacy PDF download components should be localized or removed (out of scope here).
4. Hosted acceptance of preferences (SSR pre-paint, cookies over https) on a staging deployment, which has not been run.

## 13. Review follow-up (14 Dec 2026)

A code review of the uncommitted diff found four minor issues; all four were fixed before commit.

1. **Messages on screen did not re-translate.** Login, register, questionnaire, chat, consultations, booking and the appointment centre stored finished strings. They now store a message function resolved at render time (`src/components/preferences/localized-text.ts`: `useLocalizedText`, `apiErrorText`, `serverText`, `LocalizedError`), so an error or confirmation already on screen follows a later language switch. The polling loops no longer need a copy ref.
2. **Raw Indonesian consultation reasons in English.** Unmapped or missing reason codes now show the new `services.consultation.reasonUnavailable` text. Policy notices are matched to the two known catalog texts; any other notice is shown as given with `lang="id"` instead of being relabelled as "policy pending".
3. **Server HTML language.** `PreferenceProvider` wraps the content in `<div lang={locale} style="display:contents">`, so the streamed server HTML carries the right language for readers without JavaScript and crawlers. `<html>` keeps the default in the static shell (Cache Components cannot read cookies outside Suspense); the pre-paint script still corrects it before first paint.
4. **Empty static shell.** The root Suspense fallback is now a themed, wordless spinner (`.wb-boot`, labelled "Memuat / Loading", shown after 300 ms, static under reduced motion) instead of `null`.

Two browser tests were added: messages on screen follow a later language switch (login error, id ↔ en), and consultation send failure, reasons and notices are localized without raw server text.

Re-validation, run sequentially: Vitest 911/911; browser 233/233; `build:vercel` pass (same three sanitized `ASSESSMENT_API` logs as earlier sprints); tsc pass; ESLint 0 problems; `git diff --check` pass.

Recommendation: start Sprint 5 only after the Sprint 4 changes are reviewed and committed by the owner. Sprint 5 should build on the token set and catalogs rather than add literal colours or strings.

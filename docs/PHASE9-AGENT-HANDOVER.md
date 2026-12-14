# Phase 9 — Agent Handover

Last checkpoint: 14 December 2026: Sprint 4 stages A, B and C are complete locally and validated (uncommitted). Full report: `docs/PHASE9-SPRINT4-I18N-THEMING.md`.

## Repository state

- Branch: `feat/phase9-sprint4-i18n-theming` (from `894815e`)
- Commits (local only, nothing pushed/merged/deployed):
  - `894815e` feat(phase9): separate psychologist profile and improve directory navigation (Sprint 3)
  - `d10873a` feat(phase9): add dedicated assessment instrument introductions (Sprint 2)
  - `ee4f97b` feat(phase9): improve functional stability and interaction feedback (Sprint 1)
  - base `d2e78e4` (main merge)
- Sprint 4 changes are **uncommitted**. Only the Sprint 3 checkpoint commit was authorised.

## Completed

- Sprint 1 (P9-01..03), Sprint 2 (P9-04), Sprint 3 (P9-05): see `docs/PHASE9-SPRINT{1,2,3}-*.md`.
- Sprint 3 results at commit: Vitest 892/892, browser 216/216, build/tsc/lint/diff-check pass. Hosted acceptance not tested.

## Sprint 4 architecture (P9-06)

- Preferences: `src/lib/preferences.ts` — cookies `wb-locale` (id|en) and `wb-theme` (light|dark), validated, defaults id/light, `SameSite=Lax`, `Secure` on https, 1 year. Not HttpOnly (presentation only); separate from Supabase auth cookies; no DB storage.
- Pre-paint: `PREFERENCE_SCRIPT` inline in `<head>` (root layout) sets `data-theme` and `lang` from whitelisted cookie values. `<html suppressHydrationWarning>`.
- Server: `src/lib/i18n/server.ts` `getPreferences()`/`getI18n()` (React `cache`, `cookies()`); root layout renders `<Suspense fallback={<wordless .wb-boot spinner>}><PreferenceRoot>` because Cache Components require request data inside Suspense; the provider adds a `display:contents` wrapper carrying `lang` for the streamed HTML. Client messages are stored via `useLocalizedText()` (`src/components/preferences/localized-text.ts`) so they re-translate on switch. Build stays green (all pages ◐).
- Client: `src/components/preferences/preference-provider.tsx` (`useI18n`, `usePreferences`); switching language sets the cookie, updates state in place and calls `router.refresh()` in a transition (no remount, client state kept). Theme switch only sets cookie + attribute.
- Controls: `src/components/preferences/preference-controls.tsx` (two `role=group` toggle-button sets with `aria-pressed`).
- Catalogs: `src/lib/i18n/messages/<area>.ts`, each `const id = {...}; const en: typeof id = {...}` → TS enforces key parity. `src/lib/i18n/index.ts` assembles `dictionaries`. Formatting: `src/lib/i18n/format.ts` (id-ID / en-GB, always Asia/Jakarta + "WIB").
- Tokens: `src/app/tokens.css` (light = previous palette, dark palette). Stylesheets were converted from literal hex to tokens with a scripted map; filled buttons use `--wb-primary`/`--wb-on-primary`. Tailwind utilities `*-wb-*` mapped in `globals.css`.
- Harness: `tests/visual/main.tsx` wraps views in `PreferenceProvider` from the same cookies and imports `tokens.css`.

- Stage C: every role's UI reads from catalogs (`common, auth, public, assessment, participant, services, psychologist, booking, admin`). `PreferenceControls` sits in the landing nav, auth shell, help/privacy, participant header, questionnaire header, psychologist header and admin header (`src/components/admin/admin-header.tsx`).
- Errors: `apiErrorMessage()` keeps the Indonesian server message and maps codes in English. The assessment loader returns `{ error, code }` and never reads cookies; `DataError` takes `code`.
- Exact Indonesian strings were preserved, including "..." vs "…" per key, because existing browser tests assert them. When adding copy, keep the Indonesian text byte-identical to what it replaces.
- Live region in the controls is `aria-live` without `role=status`, which avoids clashing with page status regions.
- Harness: views `landing`, `help`, `public-privacy`, `login`, `register`, `admin-full`; Tailwind runs via PostCSS in `tests/visual/vite.config.ts`; `next/image` stub; `useSearchParams` stub.

## Sprint 4 results (14 December 2026, sequential)

Vitest 911/911; browser 233/233 (after the review fixes, §13 of the Sprint 4 doc); `build:vercel` pass; tsc pass; ESLint 0 problems; `git diff --check` pass. Screenshots: `test-results/phase9-sprint4/` (73 PNGs). Hosted acceptance not tested.

## Next actions

1. Owner review and commit of Sprint 4. Do not commit, push, merge or deploy without explicit approval.
2. Institutional review of the English copy listed in the Sprint 4 doc §7. Never translate instrument items, options or instructions, the processing consent or the chatbot consent statement.
3. Sprint 5 (P9-07) only after approval; reuse tokens and catalogs.

## Constraints to keep

- No production data, SQL, migrations, env changes, privilege changes, key rotation, chatbot policy changes, push, merge or deploy without explicit approval.
- Preserve Supabase Auth, role/active-profile/ownership checks, DAL/RLS/HMAC/TLS, instrument/scoring/quota rules, COMPLETED immutability, booking/consultation lifecycle, web reports, psychologist vs chatbot consent separation, audit.
- Psychologist roles are assigned only by the trusted operator database process.
- No clinical data in browser storage (harness sessionStorage is test-only). Synthetic fixtures only.
- Run Vitest and `build:vercel` sequentially (shared generated Prisma Client).
- Browser tests: `PLAYWRIGHT_CHANNEL=msedge npx playwright test <specs>`; the config starts the Vite harness.
- Known limitation carried: directory filters match stored terms exactly (DB function).

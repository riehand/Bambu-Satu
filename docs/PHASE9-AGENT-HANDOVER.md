# Phase 9 — Agent Handover

Last checkpoint: 14 December 2026: Sprint 5 committed as `4462e8a`. Sprint 6 (P9-08, final acceptance and release preparation) is complete locally and uncommitted on `feat/phase9-sprint6-final-acceptance`. Reports: `docs/PHASE9-SPRINT6-FINAL-ACCEPTANCE.md` (main), `PHASE9-RELEASE-CHECKLIST.md`, `PHASE9-TRANSLATION-REVIEW.md`.

## Repository state

- Branch: `feat/phase9-sprint6-final-acceptance` (from `4462e8a`). Earlier sprint branches hold their own commits.
- Commits (local only, nothing pushed/merged/deployed):
  - `4462e8a` feat(phase9): refine UI hierarchy, chatbot consent panel and appointment rows (Sprint 5)
  - `60f5b6a` feat(phase9): add Indonesian/English language and light/dark theme preferences (Sprint 4)
  - `894815e` feat(phase9): separate psychologist profile and improve directory navigation (Sprint 3)
  - `d10873a` feat(phase9): add dedicated assessment instrument introductions (Sprint 2)
  - `ee4f97b` feat(phase9): improve functional stability and interaction feedback (Sprint 1)
  - base `d2e78e4` (main merge)
- Sprint 6 changes are **uncommitted**. Committing Sprint 6 needs explicit owner approval.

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

## Sprint 5 (P9-07) summary

- Audit and fixes: `docs/PHASE9-SPRINT5-UIUX-REFINEMENT.md` §3 (A1–A13). Key files: `chatbot-consent-connected.tsx` (redesigned panel), `results.tsx` (`followUp` slot; the results page passes the consent panel there, before history), `appointment-center.tsx` / `psychologist/appointment-list.tsx` (row structure, localized session labels), `appointments/actions.tsx` (Decline secondary), `consultations/dashboard.tsx` (`quietClass`), `logout-button.tsx` (`wb-logout` in `globals.css`), CSS appended at the end of `participant.css`, `psychologist.css`, `console.css`.
- New catalog keys: `participant.chatbot.optional|termsTitle|durationLabel|durationValue` (replaced `region` and `duration`); `services.actions.lifecycleUnavailable` reworded.
- Harness (test-only): `globals.css` is now loaded for every view and `public/` is served. Results view accepts `&consent=approved-synthetic`.
- Tests: `tests/browser/phase9-sprint5-uiux.spec.ts` (36), opt-in capture `phase9-sprint5-capture.spec.ts` (`SPRINT5_SHOTS`, `SPRINT5_COMBOS`, `SPRINT5_WIDTHS`, `SPRINT5_VIEWS`), fixtures `tests/browser/fixtures/sprint5.ts`. Playwright clears `test-results/` on every run; durable screenshots are in `docs/phase9-sprint5/{before,after}/`.
- Real runtime: an isolated production build (copy under `.tmp/`, no `.env`, dummy unreachable endpoints) verified the public and auth routes (see report §8). **Never read `.env` files**; take variable names from code.
- Results (sequential): Vitest 911/911; browser 269 passed, 24 skipped (opt-in capture); `build:vercel` pass; tsc pass; ESLint 0; `git diff --check` pass.

## Sprint 6 (P9-08) summary

- Real runtime: the isolated stack (`python scripts/local-manual.py start`) needs the Docker Desktop engine running. If auth exits because it raced the database, run `start` again. Synthetic credentials are in the ignored `.tmp/phase4-sprint1|3/browser-local.json`; never print them. Acceptance scripts: `.tmp/sprint6/runtime-acceptance.mjs`, `runtime-mobile.mjs`. Stop with `stop-all`. Stop the stack **before** `build:vercel`: the website process holds the Prisma engine.
- The local stack lacks 10 current gateways and has no Super Admin (report §4). Do not apply hosted SQL to it without approval and adaptation.
- Defect D1 fixed: CSS Modules are not scoped by this project's Turbopack rule. Never add `*.module.css`; use prefixed global classes (guard: `tests/css-scoping-guard.test.ts`). The Vite harness cannot detect this kind of issue; check the real runtime.
- Results: Vitest 915/915; browser 269 passed, 24 skipped (opt-in capture); build/tsc/ESLint/diff-check pass; real runtime 32/32 + 18/18.
- Decisions: local GO; staging GO to prepare / NO-GO to execute; production NO-GO.

## Next actions

1. Owner review and commit of Sprint 6. Do not commit, push, merge or deploy without explicit approval.
2. Owner and institution: translation gates TR-1 to TR-3 (`PHASE9-TRANSLATION-REVIEW.md`), consultation policy, and the chatbot release (unchanged by Phase 9; hosted state unverified, so confirm by operator read-back before claiming it is on or off).
3. Approve and provision staging (separate Supabase project, adapted gateways, synthetic accounts for all roles, Vercel preview with `SITE_URL` set to the stable alias), then run the staging acceptance matrix (`PHASE9-SPRINT6-FINAL-ACCEPTANCE.md` §5, the OPEN items).
4. Production: follow `PHASE9-RELEASE-CHECKLIST.md` §4 only after explicit approval.

## Constraints to keep

- No production data, SQL, migrations, env changes, privilege changes, key rotation, chatbot policy changes, push, merge or deploy without explicit approval.
- Preserve Supabase Auth, role/active-profile/ownership checks, DAL/RLS/HMAC/TLS, instrument/scoring/quota rules, COMPLETED immutability, booking/consultation lifecycle, web reports, psychologist vs chatbot consent separation, audit.
- Psychologist roles are assigned only by the trusted operator database process.
- No clinical data in browser storage (harness sessionStorage is test-only). Synthetic fixtures only.
- Run Vitest and `build:vercel` sequentially (shared generated Prisma Client).
- Browser tests: `PLAYWRIGHT_CHANNEL=msedge npx playwright test <specs>`; the config starts the Vite harness.
- Known limitation carried: directory filters match stored terms exactly (DB function).

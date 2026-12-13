# Phase 9 — Agent Handover

Last checkpoint: 13 December 2026, end of Sprint 3 implementation.

## Repository state

- Branch: `feat/phase9-sprint3-psychologist-management`
- Commits (local only, nothing pushed/merged/deployed):
  - `d10873a` feat(phase9): add dedicated assessment instrument introductions (Sprint 2)
  - `ee4f97b` feat(phase9): improve functional stability and interaction feedback (Sprint 1)
  - base `d2e78e4` (main merge)
- Sprint 3 changes are **uncommitted** in the working tree. Only the Sprint 2 checkpoint commit was authorised this round.

## Completed

- Sprint 1 (P9-01..03): `docs/PHASE9-SPRINT1-FUNCTIONAL-REFINEMENT.md`
- Sprint 2 (P9-04) instrument introductions: `docs/PHASE9-SPRINT2-ASSESSMENT-INTRODUCTION.md`
- Sprint 3 (P9-05) psychologist profile page, editor states, directory filter restoration, onboarding audit: `docs/PHASE9-SPRINT3-PSYCHOLOGIST-MANAGEMENT.md`

## Sprint 3 files

- New: `src/app/psychologist/profile/page.tsx`, `src/lib/psychologist/profile-page.ts`, `src/lib/psychologist/directory-state.ts`, `src/components/psychologist/profile-view.tsx`, `src/components/psychologist/dashboard-view.tsx`, `src/components/participant/psychologist-directory.tsx`.
- Changed: `src/app/psychologist/dashboard/page.tsx` (no editor), `src/components/psychologist/profile-editor.tsx`, `src/components/workspace-shell.tsx`/`.css`, `src/app/psychologist/psychologist.css`, `src/components/back-navigation.tsx` (`search` prop), participant directory list/detail pages.
- Tests: `tests/directory-state.test.ts`, `tests/psychologist-profile-page.test.ts`, `tests/browser/phase9-psychologist.spec.ts` (new); `tests/visual/main.tsx` + `next-navigation.ts` (harness serves real `/participant/psychologists…` paths); `tests/local-website/booking-consent.spec.ts` (not run); `tests/browser/report-workflow.spec.ts` (psychologist test updated to the web report).
- Docs: Sprint 3 report, roadmap, this file, `docs/phase9-sprint3/*.png`.

## Actual test results (Sprint 3)

- Vitest full: 72 files, 892/892 pass.
- Browser full suite (14 specs, Vite harness, Edge, synthetic mocks): 216/216. The first run had one failure, `tests/browser/report-workflow.spec.ts:141`: the test was out of date because since `6ab6df9` the psychologist appointment list renders the web `SharedReport`, not a PDF link. With owner approval the test was rewritten for the web report, keeping the same checks: scoped request, denial, retry, no PDF or Blob URL.
- `build:vercel` (46/46 pages), `tsc --noEmit`, `lint`, `git diff --check`: pass.
- Hosted acceptance: NOT TESTED. `tests/local-website` needs a real local stack; not run.

## Outstanding / next actions

1. Owner review of the Sprint 3 diff; then commit Sprint 3 (not automatic).
2. Sprint 4 (P9-06) i18n + light/dark theme — not started. Inputs: copy objects `COPY` (profile editor), `PSYCHOLOGIST_NAV`, `INSTRUMENT_INTRO_COPY`; many legacy CSS rules still use hard-coded hex colours and need a token inventory first.
3. Known limitation: directory filters match stored terms exactly; case-insensitive search needs a DB function/migration change (requires owner approval).

## Constraints to keep

- No production data, SQL, migrations, env changes, privilege changes, key rotation, chatbot policy changes, push, merge or deploy without explicit approval.
- Preserve Supabase Auth, role/active-profile/ownership checks, DAL/RLS/HMAC/TLS, instrument/scoring/quota rules, COMPLETED immutability, booking/consultation lifecycle, web reports, psychologist vs chatbot consent separation, audit.
- Psychologist roles are assigned only by the trusted operator database process; no self-registration, no Super Admin role assignment.
- No clinical data in browser storage (harness sessionStorage is test-only). Synthetic fixtures only.
- Run Vitest and `build:vercel` sequentially (shared generated Prisma Client).
- Browser tests: `PLAYWRIGHT_CHANNEL=msedge npx playwright test <specs>`; the config starts the Vite harness.

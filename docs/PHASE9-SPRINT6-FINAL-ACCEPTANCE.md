# Phase 9 Sprint 6 — Final Acceptance and Release Preparation (P9-08)

Date: 14 December 2026. Branch `feat/phase9-sprint6-final-acceptance`, cut from the Sprint 5 commit `4462e8a`. Sprint 6 changes were committed locally as `0a008cd`. Final isolated E2E evidence is recorded separately in `PHASE9-FINAL-E2E-ACCEPTANCE.md`. Nothing was pushed, merged, deployed, promoted or rolled back.

**Decision summary**
- Local release candidate: **GO**.
- Staging acceptance: **GO to prepare, NO-GO to execute** until the staging infrastructure and approvals in §10 exist.
- Production release: **NO-GO**.
- Phase 9 is **not** complete or production-ready. Hosted acceptance and approvals remain open.

## 1. Release-candidate baseline

| Sprint | Commit | Content |
|---|---|---|
| Base | `d2e78e4` | Merge of `fix/assessment-auth-stability` |
| 1 (P9-01..03) | `ee4f97b` | Functional stability, navigation, interaction feedback |
| 2 (P9-04) | `d10873a` | Dedicated DASS-21 / WEMWBS introductions |
| 3 (P9-05) | `894815e` | Dedicated psychologist profile, directory navigation |
| 4 (P9-06) | `60f5b6a` | Indonesian/English and light/dark preferences |
| 5 (P9-07) | `4462e8a` | Final UI/UX refinement |
| 6 (P9-08) | `0a008cd` | One confirmed defect fix plus release documentation |

Feature freeze was enforced. Sprint 6 adds no business feature, migration, configuration or dependency change.

## 2. Completed Phase 9 requirements

All P9-01 to P9-07 items are implemented and verified locally; see the sprint reports and `PHASE9-CAPSTONE-HANDOVER.md`, which maps the validator feedback and the six requested features to evidence. P9-08 delivered the audit, the isolated real-runtime acceptance, one defect fix and the release documentation. P9-08 still needs hosted acceptance and approvals.

## 3. Release-candidate audit

| Area | Result |
|---|---|
| `package.json` / lockfile | Unchanged in Phase 9. `next-auth` is declared but imported nowhere. It is an optional cleanup, left alone under the feature freeze. `pdf-lib` and `postgres` are used by the PDF/edge worker paths. |
| Next.js config | `cacheComponents`, `partialPrefetching`, `distDir` switch for the isolated runtime, and a Turbopack rule sending every `*.css` through the Tailwind loader `as: "*.css"`. That rule causes defect D1 (§6). Unchanged in Phase 9. |
| Vercel config | `framework: nextjs`, `npm ci`, `npm run build:vercel`, `git.deploymentEnabled: false` (manual Create Deployment). Unchanged. |
| Prisma schema / migrations | 8 migrations; none added or changed since `d2e78e4`. No migration is needed for this release. |
| Auth callback / redirects | `/auth/confirm` verifies only `type=email` token hashes and always redirects to `SITE_URL` + `/auth/login`, never to a caller-supplied target. `SITE_URL` must be HTTPS (or loopback HTTP). Login, logout, register and resend use an exact `Origin === SITE_URL` check. |
| API contracts | Phase 9 changed only auth route error payloads, additively: `error.code`, `error.field`, and `result` on registration. Messages and status codes are unchanged. |
| Environment names (from source) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SITE_URL`, `WELLBEING_RUNTIME`, `DATABASE_URL`, `DIRECT_URL` (operator only), `WELLBEING_SIGNER_*`, `WELLBEING_CONSULTATION_POLICY`, `WELLBEING_CHATBOT_SHARING_ENABLED`, `WELLBEING_CHATBOT_APPROVED_NOTICE_JSON`, `WELLBEING_PDF_WORKER_*`, `SUPABASE_SECRET_KEY` (worker only), plus the local-only `WELLBEING_LOCAL_RUNTIME_FILE`. No values were read; env files were not opened. |
| Restricted runtime | The app calls 29 gateways (`wb_guard`, `wb_pdf`, `wb_chatbot`). The Prisma proxy refuses to run without the restricted runtime. |
| Tracked secrets | Pattern scan of all tracked files. Every connection-string or key-like hit is a placeholder (`YOUR…`, `APPROVED_…`) or a loopback test value. Hits were classified by shape without printing values. `.env.example` was excluded because reading env files is not permitted in this environment. |
| Artifacts | `.tmp/`, `test-results/`, `.next*` are ignored and none are tracked. Screenshots in `docs/` are synthetic only. |
| Fixtures in bundle | `.next` contains no harness or fixture markers. |

## 4. Real-runtime environment

**Available:** the existing isolated stack from `docs/LOCAL-MANUAL-TESTING.md` (`python scripts/local-manual.py start`).
- Next.js (dev server) on `127.0.0.1:55430` with the restricted `website_runtime` DAL and local signer.
- Local GoTrue and PostgreSQL containers `wb-sprint1-*`, loopback only, database `wellbeing_phase3_rehearsal`, with a rehearsal marker and a private bucket that the launcher verifies.
- Synthetic accounts from ignored fixture files: two participants and three psychologists. Credentials were never printed.

To start it, I started the already-installed Docker Desktop engine; nothing was installed and no settings were changed. The first launcher run stopped safely because the auth container started before the database was ready. A second run resumed it. Everything was stopped again afterwards (`stop-all`, then Docker Desktop stop), and data was preserved.

**Isolation evidence:**
- The browser made requests only to `127.0.0.1:55430`.
- The website process's established TCP connections were all to `127.0.0.1`.
- The launcher overrides the database, auth and secret variables and asserts loopback endpoints.

**Limits of this stack:**
- Its gateway set dates from Phase 4. Ten gateways used by the current app are absent: `web_report`, `request_appointment`, `appointment_action`, `transition_consultation`, `refresh_consultations`, `send_message`, `read_messages`, `confirm_message`, `admin_management` and `wb_chatbot.manage_consent_v1`.
- It has **no Super Admin account**.
- The hosted SQL defining the missing gateways was **not** applied to this database. The project rule is that hosted SQL is not run as-is on the rehearsal database, and adapting it ad hoc would make the evidence untrustworthy.
- These gateways are instead exercised at the SQL level in Vitest against temporary PostgreSQL (`tests/web-report-sql.test.ts`, chatbot stage tests) with the real grants, RLS and HMAC. That is database evidence, not end-to-end UI evidence.
- Runtime mode: `next dev` with `NODE_ENV=test`, as the launcher defines it. Production-build behaviour of public and auth routes was verified separately in Sprint 5 (isolated `next build` / `next start`).

## 5. Acceptance matrix

Status legend: **RT** passed on the isolated real runtime (this sprint) · **SQL** passed in Vitest against temporary PostgreSQL · **H** passed in the mocked Vite harness (browser suite) · **HIST** passed in a documented earlier hosted acceptance (not repeated) · **OPEN** not executed.

### Participant
| Workflow | Status | Evidence |
|---|---|---|
| Anonymous protection: 4 pages redirect to login; 5 APIs return 401 | RT | `runtime-acceptance.json` |
| Cross-origin login POST rejected (403 `INVALID_ORIGIN`) | RT | |
| Wrong password: error shown, stays on login | RT | |
| Login → `/participant/dashboard`; logout clears the session (dashboard → login, quota API → 401) | RT | |
| Dashboard and academic-period quota (API 200) | RT | |
| Resume the in-progress session from the introduction | RT | session `e222a4b5…` |
| Selecting an answer saves once (1 PUT, revision +1) | RT | revision 7→8 |
| Language switch keeps the unsaved/selected answer and causes **0 mutations** | RT | revision unchanged |
| Save & continue advances with no duplicate write | RT | |
| Previous shows the saved answer; reload resumes the same session (1 in-progress session, answers kept) | RT | |
| Stale revision rejected 409 `STALE_REVISION`, no write | RT | |
| History (API 200); own completed results render | RT | |
| Another participant's result: API 404, page shows no scores | RT | |
| Directory list and detail | RT | |
| Participant refused on psychologist/admin pages (redirect) and APIs (403); sees only own appointments; another participant's appointment → 404 | RT | |
| Registration and email confirmation | H / HIST | Local GoTrue email links point at port 3000 (`LOCAL-MANUAL-TESTING.md`), so not run. **OPEN on staging.** |
| Expired-session and temporary-auth-failure behaviour | Unit / H | `auth-dal-stability`, `proxy` tests. **OPEN on staging.** |
| Failed-save recovery UI | H | Sprint 1 browser tests |
| Full 35-answer submission → one score, one web report, quota consumed once | SQL / H / HIST | Not submitted locally: the local stack lacks `web_report`. **OPEN on staging.** |
| Booking with report consent, pending, cancel/reschedule | SQL / H / HIST (Phase 4, 3 Dec) | `request_appointment` / `appointment_action` absent locally. **OPEN on staging.** |
| Check-in, consultation, human chat, terminal restrictions | SQL / H | Absent locally; depends on consultation policy. **OPEN.** |
| Chatbot consent states (incl. suspended), disclosures before consent | H (36 Sprint 5 tests) / SQL | The local runtime returns 503 for status (no `wb_chatbot`). Sharing was **not** enabled and no data was sent to any chatbot or AI provider. |

### Psychologist
| Workflow | Status | Evidence |
|---|---|---|
| Login → `/psychologist/dashboard` | RT | |
| Assigned appointments only (API 3 = DB 3) | RT | |
| *Profil saya* route and own-profile API 200 | RT | |
| Unsaved profile edit survives a language switch (reverted, not saved) | RT | |
| Another psychologist: appointment detail 404, absent from their list | RT | |
| Psychologist refused on participant and admin APIs (403/403) | RT | |
| Save acknowledgement and retry; unsaved-change guard | H | Sprint 3 tests |
| Availability management | H / SQL | |
| Accept/reject/cancel; report access with and without consent; check-in/start/end; chat | SQL / H / HIST | Absent locally. **OPEN on staging.** |

### Super Admin
| Workflow | Status | Evidence |
|---|---|---|
| All Super Admin workflows | H / SQL | No Super Admin exists in the isolated stack, and creating one would mean a privileged role assignment, which was not done. **OPEN on staging** with an operator-provisioned synthetic account. Role boundaries: participant and psychologist are refused on admin pages/APIs (RT). |

### Language, theme and runtime (real runtime)
- **All four combinations** on the authenticated dashboard after reload: `lang`, `data-theme` and the content wrapper are correct, the heading is localized, and there are no console or hydration errors.
- **Mobile:** 18 checks at 390 px (en/dark) and 360 px (id/light) across participant dashboard, assessment, history, results, directory, appointments, privacy, and psychologist dashboard and profile. No horizontal overflow, correct preferences, no hydration or page errors.
- **WIB formatting:** shown on results ("Completed 25 November 2026 at 11:17 WIB").
- **Expected console entries:** all come from deliberate denial tests (401, 403, 404, 409) or from gateways missing locally (503 on chatbot status and the consultation room).

## 6. Confirmed defects and resolutions

**D1 — Header language/theme switches and back links unstyled in the real Next.js build (fixed).**
- **Symptom:** in the real runtime, the controls rendered `class="undefined"`. They appeared as stacked unstyled text ("IDEN", "LightDark"), and back links lost their styling, so their arrow pointed right. This affected every participant, psychologist and admin header and every back link. Confirmed in both the dev server and the production build output.
- **Cause:** the Turbopack rule in `next.config.ts` compiles `*.module.css` as plain global CSS. The JS import then resolves to an empty object, and the rules leak as unscoped `.option`, `.group`, `.controls` and `.back` classes.
- **Introduced by:** Sprint 1 (`back-navigation.module.css`) and Sprint 4 (`preference-controls.module.css`). Not caught earlier because the Vite harness resolves CSS Modules normally.
- **Fix:** both stylesheets became co-located global CSS with prefixed classes (`wb-pref*`, `wb-back`), with identical rules. Components use string class names. The build configuration is unchanged.
- **Regression test:** `tests/css-scoping-guard.test.ts`. It fails if a CSS Module returns under `src/` while the loader rule exists, and checks the prefixed selectors.
- **Verified:**
  - The live server renders `class="wb-pref"`.
  - Real-runtime screenshots show styled pills and a correct back arrow (`docs/phase9-sprint6/`).
  - The production build CSS contains `.wb-pref-option{` and no bare `.option/.group/.controls/.back` rules; the JS emits `className="wb-pref …"`.

No other defect was confirmed. While writing the acceptance script I hit several false alarms, all script errors, none application defects:
- a button-name collision between "Save & continue" and "Save & continue later";
- the select-to-save design being mistaken for a language-switch write;
- a wrong column name.
None of these led to an application change.

**Pre-commit review fixes (same day).** A review of the uncommitted Sprint 6 diff found three issues, all now fixed:
1. Area-wide rules outranked the new back-link class. `.wb-app a{text-decoration:none}` removed the underline on participant back links, and `.admin-console button` boxed the admin back buttons. The selector is now `:is(a,button).wb-back.wb-back` (specificity 0,2,1). A computed-style probe in the harness confirmed underline, no border and the green colour in both areas. A guard test compares the specificity against both rules.
2. Several Sprint 6 docs stated that chatbot sharing "is disabled" as fact. They now distinguish the source default (off), the last documented owner decision (postponed) and the unverified hosted state.

## 7. Automated verification (sequential, 14 December 2026)

| Step | Result | Log |
|---|---|---|
| Prisma Client generation | Included in `build:vercel` (v5.22.0) | |
| Full Vitest | **915/915 passed**, 74 files (911 earlier plus 4 guard tests). Re-run after the pre-commit review fixes (§6). | `.tmp/phase9-sprint6-vitest.log` |
| Full functional Playwright (msedge, Vite harness, mocked APIs) | **269 passed, 0 failed**. The **24 skipped** are the opt-in screenshot-capture tests, reported separately and not functional. | `.tmp/phase9-sprint6-browser.log` |
| `npm run build:vercel` | Pass. All pages ◐ Partial Prerender. 3 sanitized `ASSESSMENT_API UNAVAILABLE` prerender logs, as in earlier sprints. | `.tmp/phase9-sprint6-build.log` |
| `tsc --noEmit` | Pass | |
| ESLint | 0 problems | `.tmp/phase9-sprint6-lint.log` |
| `git diff --check` | Pass | |
| Real-runtime acceptance (separate) | **32/32 checks plus 18/18 mobile checks** | `.tmp/sprint6/runtime-acceptance.json`, `runtime-mobile.json` |

The full browser suite (269) ran before the pre-commit review fixes. Those fixes changed only `back-navigation.css`, the guard test and docs. Afterwards, the back-navigation, psychologist and Sprint 5 layout specs were re-run (69 passed, including the no-overflow test at all widths), followed by `build:vercel`, tsc, ESLint and `git diff --check`, all passing.

## 8. Not executed, and why

| Item | Blocker | Moves to |
|---|---|---|
| Booking/approval/cancel, consultation lifecycle, human chat, psychologist report access, full submission → web report | Gateways missing from the local stack (§4) | Staging acceptance |
| All Super Admin workflows end-to-end | No local Super Admin; provisioning one needs privileged role assignment | Staging, with an operator-provisioned synthetic admin |
| Registration and email confirmation | Local GoTrue email site URL mismatch | Staging |
| Chatbot consent against a real gateway | No `wb_chatbot` locally; sharing was not enabled for any test | Staging, with sharing left off on the staging target |
| Hosted behaviour (HTTPS cookies, CDN, cold starts, real Supabase Auth refresh) | No staging authorised | Staging, then production smoke test |
| Production `next start` on authenticated routes | Needs auth and database; the local stack runs `next dev` | Staging (Vercel build) |

**Commands to bring the local stack up to date (not run; needs owner approval):** adapt the hosted gateway files (`deployment/hosted/gateways.sql`, `web-report-patch.sql`, `appointment-lifecycle.sql`, `consultation-chat.sql`, `superadmin-management.sql`, and the chatbot gateway files) to the local audience, apply them in a transaction as the local owner inside `wb-sprint1-db`, and provision one synthetic Super Admin through the operator path. `tests/web-report-sql.test.ts` shows the order these files are applied in.

## 9. Known limitations (accepted)

- **Outer `<html lang>`:** starts as `id` in the server HTML for every preference; the pre-paint script corrects it before first paint, and the content wrapper carries the correct `lang`.
- **Without JavaScript,** the theme stays light.
- **Both language catalogs** are in every page: 117 KB, 34 KB gzip. This is not a release blocker. It was not changed, because there is no measured user-facing problem and fixing it would mean changing the i18n architecture.
- **English text is unreviewed** (`PHASE9-TRANSLATION-REVIEW.md`).
- **Consultation lifecycle and chat** depend on institutional policy configuration. **Chatbot sharing** is off by default in the code and was postponed by the owner (last documented state); the hosted setting is unverified (see `PHASE9-RELEASE-CHECKLIST.md` §5).

## 10. Hosted acceptance prerequisites, and release/rollback readiness

The full procedure is in `PHASE9-RELEASE-CHECKLIST.md`. In short:
- **Staging:** a separate Supabase staging project with migrations and adapted gateways, synthetic accounts for all three roles, and a Vercel preview with a stable alias. `SITE_URL` must equal that alias, and the Auth redirect URLs must match. Deployment Protection on. Owner and database-owner approvals.
- **Release:** manual Create Deployment from reviewed `main` (Git auto-deploy is off). Record the current production deployment as the known-good target. No migration or environment change is needed.
- **Rollback:** promote the known-good deployment. No database rollback is needed.

## 11. Remaining approvals

- English translation (TR-1 to TR-3).
- Staging project, SQL, preview and accounts.
- Consultation policy.
- Chatbot release policy and notice: unchanged. Hosted state unverified; source default is off.
- Merge to `main`.
- Production deployment.
- Commit of Sprint 6.

## 12. GO / NO-GO

| Decision | Verdict | Reason |
|---|---|---|
| Local release candidate (code) | **GO** | All local gates pass; one confirmed defect fixed and verified in the real runtime and the production build output. |
| Begin staging acceptance | **GO to prepare / NO-GO to execute now** | The code is ready, but no approved staging project, preview target or synthetic accounts exist yet. Do not use the shared production project as staging. |
| Production release | **NO-GO** | Requires staging acceptance (G4) and approvals (G5). |

## 13. Documents

- `docs/PHASE9-SPRINT6-FINAL-ACCEPTANCE.md` (this document)
- `docs/PHASE9-RELEASE-CHECKLIST.md`
- `docs/PHASE9-TRANSLATION-REVIEW.md`
- `docs/PHASE9-USER-GUIDES.md`
- `docs/PHASE9-CAPSTONE-HANDOVER.md`
- Real-runtime screenshots: `docs/phase9-sprint6/`
- Updated: `docs/PHASE9-ROADMAP.md`, `docs/PHASE9-AGENT-HANDOVER.md`

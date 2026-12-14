# Phase 9 — Release Checklist and Release Plan

Prepared 14 December 2026, Sprint 6 (P9-08), branch `feat/phase9-sprint6-final-acceptance`. **No staging or production deployment is authorised by this document.** Every deployment, promotion or rollback below needs a separate, explicit owner approval at the time it happens.

Legend: ✅ done · ⏳ open · ⛔ blocked · — not applicable yet.

## 1. Gate summary

| # | Gate | State | Evidence / what closes it |
|---|---|---|---|
| G1 | Local implementation complete | ✅ | Sprints 1–5 committed (`ee4f97b`, `d10873a`, `894815e`, `60f5b6a`, `4462e8a`). Sprint 6 adds one confirmed defect fix (unstyled CSS-module controls), uncommitted. Feature freeze holds. |
| G2 | Local verification complete | See the final verification in `PHASE9-SPRINT6-FINAL-ACCEPTANCE.md` §7 | Full Vitest, functional Playwright, `build:vercel`, tsc, ESLint and diff-check, run in sequence. |
| G3 | Isolated real-runtime acceptance | ✅ partial | 32/32 authenticated checks plus 18 mobile checks on the isolated local stack. Booking mutations, consultation/chat, web-report access by psychologists, chatbot consent and Super Admin were **not** run end-to-end locally (the gateways are missing from that stack). See the acceptance doc §4–§5. |
| G4 | Staging acceptance | ⛔ | Needs approved staging infrastructure (§3) and test accounts. Not started. |
| G5 | Owner and institutional approvals | ⏳ | §5. Includes translation gates TR-1…TR-3, consultation policy, chatbot release, and the Super Admin acceptance account. |
| G6 | Production release | ⛔ | Only after G4 and G5, with an explicit owner instruction (§4). |
| G7 | Production smoke test | — | §4.4, immediately after G6. |

## 2. Local release-candidate checklist

- [x] Branch contains all Sprint 1–5 commits; Sprint 6 work stays uncommitted until approved.
- [x] No database migration or schema change in Phase 9 (`prisma/` unchanged since `d2e78e4`).
- [x] No change to `vercel.json`, `next.config.ts`, `package.json` or the lockfile in Phase 9.
- [x] API contract changes in Phase 9 are additive only: stable `error.code` values and a `result` field on registration.
- [x] No real secrets tracked. Connection-string and key-like hits in tracked files are placeholders or local test values (classified without printing values).
- [x] No test fixtures in the production bundle (`.next` searched for harness markers).
- [x] `.tmp/`, `test-results/`, `.next*` are ignored; Phase 9 screenshots in `docs/` are synthetic only.
- [ ] Owner decision: `next-auth` is declared in `package.json` but imported nowhere. Removing it is cleanup, not a release blocker; it was left untouched because of the feature freeze.
- [ ] Owner review and commit of Sprint 6.

## 3. Staging acceptance — required infrastructure and approvals

A Vercel preview is **not** isolated from production data. It uses whatever Supabase project its environment variables name. Do not run staging acceptance against the shared production Supabase project.

1. **Supabase staging project** (separate project, synthetic data only), with the following applied by an operator under approved scope:
   - The eight migrations in `prisma/migrations/`.
   - The reviewed hosted gateway SQL: `deployment/hosted/gateways.sql`, `web-report-patch.sql`, `appointment-lifecycle.sql`, `consultation-chat.sql`, `superadmin-management.sql` and the chatbot gateway files, adapted to the staging project ref and audience. The files are written for the production audience; they are not run as-is.
   - The restricted `website_runtime` role, a staging signer, and a private `assessment-reports` bucket only if the PDF worker is in scope. Web reports do not need it.
   - Synthetic accounts: two participants, two psychologists (operator-provisioned) and one Super Admin. An academic period and quota.
2. **Vercel preview target**:
   - A stable HTTPS alias.
   - `SITE_URL` set to exactly that origin. The origin check compares the `Origin` header with `SITE_URL`, so a random per-deployment URL will reject login by design. Do **not** relax the check.
   - Supabase Auth **Site URL** and **Redirect URLs** containing `<alias>/auth/confirm`.
   - Preview-scoped environment variables pointing **only** at the staging project.
   - `WELLBEING_RUNTIME` set for the hosted/staging runtime, with a staging signer audience.
   - Deployment Protection on.
3. **Acceptance run** on staging. Use the workflow matrix in `PHASE9-SPRINT6-FINAL-ACCEPTANCE.md` §4, in all four language/theme combinations, over HTTPS (secure preference cookies). In particular, cover the items that local runtime could not: booking → approval → check-in → chat → end; report access with and without consent; chatbot consent states with sharing left off on the staging target; Super Admin.
4. Approvals needed before any of this: the staging project (owner, region, cost), applying SQL to it (database owner), the Vercel preview deployment (project owner), and the test accounts (operator).

## 4. Production release procedure (existing Vercel project)

Facts from the repository:
- `vercel.json` sets `"git": { "deploymentEnabled": false }`, so Git pushes do not deploy. Deployments are created manually: Vercel dashboard → **Create Deployment** from a reviewed commit, or the Vercel CLI run by the owner.
- Install `npm ci`; build `npm run build:vercel` (`prisma generate && next build`).
- Documented production origin: `https://wellbeing-hub-seven.vercel.app` (from `docs/CHATBOT-INTEGRATION-CURRENT.md`). Confirm it is still the production domain before release.

### 4.1 Before deploying (owner)
- [ ] G4 and G5 closed, or explicitly waived in writing by the owner for the items concerned.
- [ ] Record the **current production deployment ID/URL** as the known-good rollback target (Vercel → Deployments → current Production).
- [ ] Confirm production env names exist, without reading or changing their values (names come from source code):
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SITE_URL`
  - `WELLBEING_RUNTIME`, `DATABASE_URL` (restricted `website_runtime`, pooler, strict TLS)
  - `WELLBEING_SIGNER_*`, `WELLBEING_CONSULTATION_POLICY`, `WELLBEING_CHATBOT_SHARING_ENABLED`, `WELLBEING_CHATBOT_APPROVED_NOTICE_JSON`
- [ ] Confirm `SITE_URL` equals the production origin exactly, and that Supabase Auth redirect URLs include `<production>/auth/confirm`.
- [ ] Confirm no local-only variable is set in production: `WELLBEING_LOCAL_RUNTIME_FILE`, rehearsal markers, or test signers.
- [ ] Phase 9 needs **no** database migration, SQL, env change or chatbot policy change. If any is proposed, stop: it is out of scope for this release.

### 4.2 Deploy
1. Merge the approved branch into `main` by the owner's normal review process. The agent does not push or merge.
2. Vercel → **Create Deployment** from the reviewed `main` commit (Production), or create a Preview first and **Promote** it after checking it.
3. Watch the build log for `prisma generate` and `next build` success. The sanitized `[WellBeing] Request failed { stage: 'ASSESSMENT_API', code: 'UNAVAILABLE' }` lines seen in local builds come from prerender probes without a database.

### 4.3 Rollback
- Vercel → Deployments → the recorded known-good deployment → **Promote to Production** (instant rollback).
- No database rollback is needed, because Phase 9 changes no schema.
- Preference cookies (`wb-locale`, `wb-theme`) are presentation-only and harmless on older builds: older code ignores them.

### 4.4 Production smoke test (owner-approved test accounts only)
- [ ] `/`, `/help`, `/privacy`, `/auth/login`, `/auth/register` return 200 in all four language/theme combinations; no console or hydration errors.
- [ ] Protected pages without a session redirect to `/auth/login`; protected APIs return 401.
- [ ] Login for each role lands on its dashboard; the header language/theme pills are styled (regression check for the Sprint 6 fix); logout works.
- [ ] Participant: dashboard quota, results and history of an existing completed assessment open. Do **not** start new assessments in production for smoke testing.
- [ ] Logs show only the allowlisted diagnostic stages, with no secrets or clinical data.

## 5. Approvals still required

| Approval | Owner | Blocks |
|---|---|---|
| English translation (TR-1, TR-2, TR-3 in `PHASE9-TRANSLATION-REVIEW.md`) | Institution / owner | Showing English as reviewed text |
| Staging project, staging SQL, Vercel preview, test accounts | Owner, database owner, operator | G4 |
| Consultation policy (`WELLBEING_CONSULTATION_POLICY`; check-in/start/chat rules) | Institution (KKA) | Live consultation and chat in production |
| Chatbot release policy and approved notice | Institution and owner | Any chatbot sharing. This release does not change the policy, notice or website flag; the current hosted state needs an operator read-back (below). |
| Production deployment, promotion, and rollback if needed | Owner | G6 |
| Merge to `main` | Owner | G6 |

### Chatbot configuration — three different things, kept apart

| Source | What it says |
|---|---|
| **Source code default** | Sharing is enabled only when `WELLBEING_CHATBOT_SHARING_ENABLED === "true"` **and** gateway mode, `WELLBEING_RUNTIME === "hosted"`, and a valid approved notice are all present (`src/lib/integrations/chatbot/consent-runtime.ts`). Unset means disabled. STATUS and REVOKE stay available. |
| **Last documented state** | Phase 8B.1 (10 Dec 2026): "POSTPONED BY OWNER", website flag `false`. Phase 8A.2: the release-policy row was provisioned with `enabled=false`. Note that the docs disagree on duration: `CHATBOT-INTEGRATION-CURRENT.md` says new consent lasts 30 days, while `PHASE8A2-CHATBOT-PROVISIONING.md` describes a 90-day policy insert. |
| **Actual hosted configuration** | **Unverified in Sprint 6.** No hosted database, environment or dashboard was read. Do not claim sharing is enabled or disabled in production without an operator read-back. |

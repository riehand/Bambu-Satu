# Phase 9 — Release Checklist and Release Plan

Prepared 14 December 2026, Sprint 6 (P9-08), branch `feat/phase9-sprint6-final-acceptance`. Sprint 6 is committed as `0a008cd`. Updated the same day after the final local E2E pass on `test/phase9-final-e2e-acceptance` (`PHASE9-FINAL-E2E-ACCEPTANCE.md`). **No staging or production deployment is authorised by this document.** Every deployment, promotion or rollback below needs a separate, explicit owner approval at the time it happens.

Legend: ✅ done · ⏳ open · ⛔ blocked · — not applicable yet.

## 1. Gate summary

| # | Gate | State | Evidence / what closes it |
|---|---|---|---|
| G1 | Local implementation complete | ✅ | Sprints 1–5 committed (`ee4f97b`, `d10873a`, `894815e`, `60f5b6a`, `4462e8a`). Sprint 6 (`0a008cd`) adds one confirmed defect fix (unstyled CSS-module controls). Feature freeze holds. The final E2E pass changed no application code. |
| G2 | Local verification complete | See the final verification in `PHASE9-SPRINT6-FINAL-ACCEPTANCE.md` §7 | Full Vitest, functional Playwright, `build:vercel`, tsc, ESLint and diff-check, run in sequence. |
| G3 | Isolated real-runtime acceptance | ✅ local | Sprint 6: 32/32 + 18 mobile. Final E2E pass (`PHASE9-FINAL-E2E-ACCEPTANCE.md`): registration with email confirmation, full assessment, booking with consent, accept/decline, web report access/denial/withdrawal, consultation and chat including post-end restrictions, Super Admin (16/16), and the chatbot consent gateway (16/16) all pass on an isolated synthetic stack with adapted gateways. The production build passes public, redirect and unauthenticated checks; authenticated pages need the hosted runtime (blocked by design). **Local only, not hosted acceptance.** |
| G4 | Staging acceptance | ⛔ | Needs approved staging infrastructure (§3) and test accounts. Not started. |
| G5 | Owner and institutional approvals | ⏳ | §5. Includes translation gates TR-1…TR-3, consultation policy, chatbot release, and the Super Admin acceptance account. |
| G6 | Production release | ⛔ | Only after G4 and G5, with an explicit owner instruction (§4). |
| G7 | Production smoke test | — | §4.4, immediately after G6. |

## 2. Local release-candidate checklist

- [x] Branch preserves all six sprint commits, including Sprint 6 `0a008cd`.
- [x] No database migration or schema change in Phase 9 (`prisma/` unchanged since `d2e78e4`).
- [x] No change to `vercel.json`, `next.config.ts`, `package.json` or the lockfile in Phase 9.
- [x] API contract changes in Phase 9 are additive only: stable `error.code` values and a `result` field on registration.
- [x] No real secrets tracked. Connection-string and key-like hits in tracked files are placeholders or local test values (classified without printing values).
- [x] No test fixtures in the production bundle (`.next` searched for harness markers).
- [x] `.tmp/`, `test-results/`, `.next*` are ignored; Phase 9 screenshots in `docs/` are synthetic only.
- [ ] Owner decision: `next-auth` is declared in `package.json` but imported nowhere. Removing it is cleanup, not a release blocker; it was left untouched because of the feature freeze.
- [x] Sprint 6 committed (`0a008cd`).
- [x] Owner-authorized local checkpoint of the final E2E scripts and docs on `test/phase9-final-e2e-acceptance`: `test(phase9): complete isolated end-to-end acceptance`. Push/merge/deployment need separate approval.
- [ ] Owner decision: there are no app-level security headers (CSP, `X-Frame-Options`, nosniff, `Referrer-Policy`) because `next.config.ts` sets none. Check what the hosting edge adds in staging. Adding headers is a post-freeze change.

## 3. Staging acceptance — required infrastructure and approvals

A Vercel preview is **not** isolated from production data. It uses whatever Supabase project its environment variables name. Do not run staging acceptance against the shared production Supabase project.

1. **Supabase staging project** (separate project, synthetic data only), with the following applied by an operator under approved scope:
   - The eight migrations in `prisma/migrations/`.
   - The reviewed hosted gateway SQL: `deployment/hosted/gateways.sql`, `web-report-patch.sql`, `appointment-lifecycle.sql`, `consultation-chat.sql`, `superadmin-management.sql` and the chatbot gateway files, adapted to the staging project ref and audience. The files are written for the production audience; they are not run as-is.
   - The restricted `website_runtime` role, a staging signer, and a private `assessment-reports` bucket only if the PDF worker is in scope. Web reports do not need it.
   - Synthetic accounts: two participants, two psychologists (operator-provisioned) and one Super Admin. An academic period and quota.
   - Reference: `scripts/phase9-e2e-provision.mjs` shows the operator baseline the patches expect (non-superuser `postgres` owning tables and enums, ADMIN-only authority memberships, `extensions` wrappers) and the identifiers to adapt (database guard, project ref, chatbot audience, pinned checksums, which must be proved before they are mapped). It is a local reference, not a staging script; the database owner reviews the staging adaptation separately.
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
| **Last documented state** | Phase 8B.1 (10 Dec 2026): "POSTPONED BY OWNER", website flag `false`. Phase 8A.2: the release-policy row was provisioned with `enabled=false`. Duration: **30 days (2 592 000 s) is current** (`CHATBOT-INTEGRATION-CURRENT.md`, code, notice template; verified at the gateway in the final E2E pass). The 90-day text in `PHASE8A2-CHATBOT-PROVISIONING.md` and the other Phase 8A.2 documents is historical; each carries a SUPERSEDED banner. |
| **Actual hosted configuration** | **Unverified in Sprint 6.** No hosted database, environment or dashboard was read. Do not claim sharing is enabled or disabled in production without an operator read-back. |

## 6. Remaining release actions after the local E2E checkpoint

No additional development sprint is required. Local synthetic evidence is complete; the following gates require actual hosted evidence or owner/institution decisions.

| Order | Action and acceptance evidence | Classification / authority |
|---|---|---|
| 1 | Select and approve the isolated hosted acceptance target, operator scope, synthetic accounts, stable HTTPS origin and preview deployment. Run authenticated production-build acceptance with restricted DAL/signing: login/refresh for each role, assessment/report, booking/consent, consultation/admin boundaries. Keep LOCAL_DAL_ONLY intact. | Release blocker: hosted-runtime evidence missing. Owner approval required before infrastructure, SQL, accounts or deployment. |
| 2 | Read back actual production chatbot website flag, approved notice, gateway release policy/audience and 30-day duration. Record sanitized states only; do not activate sharing as part of read-back. | Release blocker for declaring chatbot readiness; operator access/approval required. An explicitly disabled integration can remain out of the release scope. |
| 3 | Obtain TR-1 clinical/safety, TR-2 consent/privacy and TR-3 translation approvals; confirm consultation timing/chat/end-of-session policy. Record reference and approved scope. | Institutional release gates. No approval inferred from passing local tests. |
| 4 | Verify hosted confirmation/resend delivery, callback domain, replay/expired-link handling, and ordinary login/refresh using authorized synthetic accounts. | Hosted acceptance blocker; local mailbox evidence is insufficient. |
| 5 | Read effective HTTPS response headers on the hosting target (CSP/framing, nosniff, referrer, cache). Record gaps and an explicit owner remediation/risk decision before release. | Verification gate; adding app headers is a separately reviewed change, not silently included here. |
| 6 | After authorization, fetch origin, inspect main/feature divergence, review the exact checkpoint diff and secret scan, push the reviewed branch and integrate into main using the approved Git procedure. Stop on unexpected conflicts. | Release action pending approval; no push/merge performed by this checkpoint. |
| 7 | Record the known-good production deployment ID/URL, reviewed source SHA and rollback owner; manually create the Vercel deployment from that SHA after gates close. | Deployment gate; manual owner action, no automatic deployment. |
| 8 | Execute ?4.4 production smoke tests with approved accounts; if they fail, restore the recorded known-good deployment. Do not modify schema or production assessment records for smoke testing. | Post-deployment gate and rollback readiness. |

Optional, non-blocking improvements: remove unused `next-auth`, and investigate the one non-reproducible development hydration warning if it recurs. A blanket rerun of local suites or another development sprint is not a release gate. The in-progress period-replacement scenario remains unverified by this final E2E pass; if required by the acceptance owner, test it only on disposable/isolated fixtures, never by replacing the shared live academic period.

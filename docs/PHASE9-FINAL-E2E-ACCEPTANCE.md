# Phase 9 — Final End-to-End Acceptance (local, synthetic)

Prepared 14 December 2026 on branch `test/phase9-final-e2e-acceptance`, created from checkpoint `0a008cd`. The checkpoint was not amended, reset or recreated. Application code did not change in this pass. This pass added the E2E scripts under `scripts/phase9-e2e-*.mjs` and corrected one user-guide sentence. The owner authorized the final local checkpoint on 14 December 2026, committed as `test(phase9): complete isolated end-to-end acceptance`. Nothing was pushed, merged or deployed.

**Scope of this result.** Everything below ran on a disposable, isolated, local environment with synthetic data. It is **not** hosted or staging acceptance and does not replace it. No hosted project, production credential, production environment variable or external chatbot/AI provider was contacted or changed.

## 1. Summary

| Area | Result | Evidence |
|---|---|---|
| Participant registration with email confirmation | PASS | 3 accounts registered and confirmed through a local mailbox. Unconfirmed login refused, resend works (§4.1). |
| Full assessment (35 items, both introductions) | PASS | 11/11 on a clean single pass. Integrity and score recomputation checked (§4.2). |
| Booking with explicit report consent, accept/decline, ownership | PASS | Script 03 (§4.3). |
| Web report: authorised, denied without consent, withdrawal | PASS | Script 03 (§4.3). |
| Consultation: check-in, start, two-way chat, end, post-end restrictions, cross-psychologist denial | PASS | Script 03 (§4.3). |
| Super Admin | PASS 16/16 | Script 04 (§4.4). |
| Chatbot consent and gateway (synthetic) | PASS 16/16 | Script 05 (§4.5). |
| Production build (`next build` + `next start`) | PASS 15, 1 observation | Public pages, redirects and API denial pass. Authenticated pages are blocked by design (§5). |
| Confirmed application defects | **None** | Every failure during the runs was traced to the test scripts and fixed there (§6). |

**Decision: GO for the next stage (staging preparation and owner/institution approvals). NO-GO for production.** See §8.

## 2. Environment and isolation

| Component | Configuration |
|---|---|
| Database | `wb-e2e-db` (image `wb-sprint1-db:local`, PostgreSQL 17), `127.0.0.1:50344`, database `wellbeing_phase3_rehearsal`. A **copy** of the stopped Sprint 1 synthetic volume. The original volume was mounted read-only and copied. |
| Auth | `wb-e2e-auth` (GoTrue v2.198). Autoconfirm **off**. SMTP is a local sink. Site URL `http://127.0.0.1:55530`. |
| Gateway | `wb-e2e-kong` (Kong 2.8.1), `127.0.0.1:50343`. |
| Mailbox | `scripts/phase9-e2e-mailbox.mjs`: SMTP sink on `127.0.0.1:50325` plus the confirmation-template server on 50326. Mails are kept under ignored `.tmp/phase9-e2e/mailbox`. |
| Website | `next dev` on `127.0.0.1:55530` with the restricted local DAL (`WELLBEING_LOCAL_RUNTIME_FILE`, HMAC actor `wellbeing-local-runtime-v1`). |
| Production build | `next build` + `next start` on `127.0.0.1:55531`, `NODE_ENV=production`. |

Isolation controls:

- Network and ports:
  - Separate network `wb-e2e-net`.
  - All published ports are bound to `127.0.0.1`.
  - Containers are labelled `wellbeing.stack=phase9-e2e`.
- Existing assets:
  - The earlier `wb-sprint1-*` containers, images and volumes were not modified, started or deleted.
- Website environment:
  - The website gets an allow-listed environment only.
  - Developer `.env`/`.env.local` values are kept out by setting `__NEXT_PROCESSED_ENV`; this hardening was added during this pass.
  - Scripts 01 (re-check) and 03–05 were re-run after the change and all passed.
- Browser traffic: every script records every host the browser contacted. In all runs, only `127.0.0.1:55530` or `:55531` were contacted.
- Synthetic data only:
  - All accounts use `@example.test`.
  - Names start with `E2E Sintetis`.
  - The question set is the synthetic `SYNTHETIC-SPRINT1` set.
  - Generated passwords live only in ignored `.tmp/phase9-e2e/accounts.json` and were never printed.

## 3. Provisioning (reproducible)

```powershell
node scripts/phase9-e2e-stack.mjs create        # copy volume, create network/containers (refuses if anything exists)
node scripts/phase9-e2e-stack.mjs start         # start containers + mailbox
node scripts/phase9-e2e-provision.mjs gateways  # adapted hosted gateways (resumable)
node scripts/phase9-e2e-stack.mjs website       # next dev on 127.0.0.1:55530
node scripts/phase9-e2e-01-registration.mjs     # registers 3 accounts via UI + mailbox
node scripts/phase9-e2e-provision.mjs role <psychologist-email> PSYCHOLOGIST
node scripts/phase9-e2e-provision.mjs role <superadmin-email> SUPERADMIN
node scripts/phase9-e2e-02-assessment.mjs       # then 03-care, 04-admin, 05-chatbot
node scripts/phase9-e2e-stack.mjs production    # build + start production server; then 06-production
node scripts/phase9-e2e-stack.mjs stop          # stops website, production, mailbox, containers (keeps volume)
```

### 3.1 Gateway adaptation (no hosted SQL run unchanged)

Before any SQL ran, the provisioner verified:

- the Docker context, labels and loopback bindings;
- the rehearsal marker;
- the database name;
- that all accounts are `@example.test`;
- that `postgres` is not a superuser.

The hosted SQL in `deployment/hosted/` was read, adapted, and written to ignored `.tmp/phase9-e2e/sql/*.local.sql` for review. The originals were never modified. The local copies were then applied to the clone only. The adaptations:

| Item | Hosted | Local |
|---|---|---|
| Database guard | `postgres` | `wellbeing_phase3_rehearsal` |
| Project reference | hosted ref | `localphase9e2e000000` |
| Approved-ref GUC | `approved_hosted_ref` | `approved_local_ref` |
| Chatbot audience | `wellbeing-chatbot-hosted-<ref>-v1` | `wellbeing-chatbot-local-localphase9e2e000000-v1` |
| Pinned function checksums | hosted body md5 | local body md5, **proved** to differ only in the audience literal before mapping |

The script asserts that no hosted identifier remains in the adapted copies.

The hosted patches expect Supabase's operator baseline, which is applied first as `supabase_admin`:

- table and enum ownership by non-superuser `postgres`;
- ADMIN-only membership without INHERIT or SET on the authority roles;
- parity `REVOKE` of direct `website_runtime` access to `consultation_messages`;
- an `extensions` schema wrapping `wb_crypto`;
- a `chatbot_app` login without a password.

Installed and checked:

- Gateways:
  - `web_report`
  - `request_appointment` and `appointment_action`
  - the five consultation and chat functions
  - `admin_management`
  - `wb_chatbot.manage_consent_v1`
  - `read_assessment_v1` and `read_latest_assessment_v1`
- Runtime and authority roles have no SUPERUSER, BYPASSRLS or CREATEROLE. RLS, HMAC actor checks, the PID/transaction binding and the role boundaries are unchanged.

### 3.2 Accounts (no credentials recorded)

| Account | Role | How provisioned |
|---|---|---|
| E2E participant | PARTICIPANT (STUDENT) | Self-registration through the UI with email confirmation |
| E2E psychologist | PSYCHOLOGIST (LECTURER) | Registered as a participant, then role assigned by the operator script, adapted from `provision-test-psychologist.sql`, which refuses any account with sessions, appointments or a profile |
| E2E Super Admin | SUPERADMIN (LECTURER) | Same operator workflow (only one Super Admin is allowed) |
| E2E unconfirmed | PARTICIPANT | Registered and never confirmed (negative tests) |
| Earlier synthetic fixtures | 2 participants, 3 psychologists | From the Sprint 1/3 clone (cross-ownership tests) |

## 4. Results

Result files are kept in ignored `.tmp/phase9-e2e/*.json` (per-check status and detail) and screenshots in `.tmp/phase9-e2e/shots/`.

### 4.1 Registration (script 01)

**First run.** Three accounts were registered through the real form.

- **Registration:** each returned 202 `CONFIRMATION_PENDING`. The confirmation mail arrived in the local mailbox.
- **Confirmation:** the link opened `/auth/login?notice=confirmed` and set `email_confirmed_at`. Login landed on `/participant/dashboard` with an active PARTICIPANT profile.
- **Link replay:** refused (`?reason=confirmation`).

That run's JSON was overwritten by the re-check. One assertion in the first run was a script bug (`response.ok` used as a property), and its behaviour was proven by the re-check.

**Re-check mode.** Run twice, including after the env hardening: 3/3 PASS each time.

- An unconfirmed login is refused with 403 `EMAIL_NOT_CONFIRMED` and an alert.
- Resend delivers a second mail.
- The account stays unconfirmed.

### 4.2 Assessment (script 02)

**Clean single pass, 11/11 PASS** (earlier synthetic participant):

- **Session start:** processing consent → 201, one session.
- **Walk:**
  - DASS introduction ("Understanding how you feel") → items 1–21.
  - WEMWBS introduction ("On to the next part") → items 1–14.
  - Review → confirmation dialog → results.
- **Integrity:**
  - Revision count is 35.
  - Exactly 1 COMPLETED session, 35 answers, 1 score and 1 report.
- **Scores:** an independent recomputation (DASS ×2, WEMWBS sum and categories) equals the stored score: D/A/S 18/24/20, WEMWBS 44.
- **Quota:** consumed exactly once.
- **Immutability:**
  - Answer PUT after completion → 409 `ASSESSMENT_ALREADY_COMPLETED`.
  - Resubmit → 200 with still one score.
- **History:** reopening from history renders the participant's own results.

New E2E participant: the same checks passed (10 PASS). The session was also **resumed** from a saved IN_PROGRESS state with all answers kept.

That run's recorded walk step is marked FAIL. The script's forward-button selector did not recognise the label on the final item; it was fixed before the clean run above. The submission, integrity, score, quota, immutability and history checks for that session all passed.

### 4.3 Psychologist, booking, web report and consultation (script 03) — 21 PASS, 3 INFO, 0 FAIL

Run twice, the second time after the env hardening. Same result both times.

**Profile and availability (UI):**

- **Profile:** saved (PATCH 200); 5 fields persisted after reload.
- **Availability:** three dates edited, including switching a session off again. Stored status matches the UI.

**Booking (UI):**

- **Consent gate:** the **Confirm booking** button stays disabled until the explicit report-sharing consent is ticked.
- **Result:** 201 → PENDING, with the right owner and assignee and exactly one active appointment consent.
- **A second participant:** booked another date.

**Ownership:**

- The participant's own appointment → 200.
- Another participant → 404.
- An unassigned psychologist → 404.

**Decisions (UI dialog):**

- **Accept:** → CONFIRMED, and a SCHEDULED consultation session is created.
- **Decline with reason:**
  - Stored as `CANCELLED` + `resolution_action=REJECT`.
  - Shown to the participant as **REJECTED**.
  - The appointment consent is expired and the slot reopens (AVAILABLE).
- Report before acceptance → 403 (INFO).

**Web report:**

- **Authorised:** the assigned psychologist opens the report from the dashboard → 200, and an `ACCESSED` audit event is written.
- **Denied (403 each):**
  - the report of a declined appointment;
  - the same report without appointment scope and without consent;
  - another psychologist.
- **Withdrawal:**
  - The participant uses **Withdraw report consent** → revoke 200.
  - The psychologist's next request → 403.
  - The audit trail reads GRANTED, ACCESSED, …, REVOKED.

**Consultation:**

- A fixture moved the accepted appointment and its session to "now" (see §6). Every transition after that ran through the UI and the real gateways:
  - Participant check-in → 200.
  - Psychologist check-in and start → `IN_PROGRESS|IN_PROGRESS`.
  - Psychologist message → participant sees it; participant reply → psychologist sees it. 2 messages stored.
  - Another psychologist: read 403, post 409, end 403.
  - End (UI, with the browser confirmation) → `COMPLETED|COMPLETED|PSYCHOLOGIST_COMPLETED`.
- **After end:**
  - Sending is refused for both roles (409 `CHAT_SEND_FAILED`).
  - **Reading the conversation is also refused** for both roles (409 `CHAT_CLOSED`).
  - The UI shows no enabled composer.
  - The session stays in the consultation history.

This matches the Phase 5 rule "no chat history after the session" (`PHASE5-CONSULTATION-HUMAN-CHAT.md`) and the UI copy ("Access after the session awaits institutional policy"). The user guide said "Ended sessions are read-only", which could suggest that old messages stay readable. That sentence was corrected in `PHASE9-USER-GUIDES.md`.

### 4.4 Super Admin (script 04) — 16/16 PASS

Run twice, the second time after the env hardening.

**Login and role routing:**

- Login → `/admin/dashboard`.
- `/participant/dashboard` and `/psychologist/dashboard` redirect back to the admin console.
- Participant and psychologist sessions get 403 on the admin overview, users and audit APIs.

**Statistics, search and users:**

- **Statistics:** the operational overview returns 200; participant and psychologist totals reconcile with the database.
- **Search and filter:**
  - The UI search "E2E Sintetis" returns only matching accounts.
  - The filter role=PSYCHOLOGIST + status=ACTIVE returns psychologists only.
- **User detail:** administrative fields only (id, name, role, active, userType, createdAt).

**Account status:**

- **Active-work conflict:** deactivating a psychologist with a pending request → 409 `ACCOUNT_HAS_ACTIVE_WORK`; the account stays active.
- **Deactivate and reactivate a participant:**
  - Deactivate → 200.
  - New login → 403 `ACCOUNT_INACTIVE`.
  - Existing session API → 403.
  - A stale `expectedActive` → 409 `ADMIN_STATE_CONFLICT`.
  - Reactivate → 200, and login works again.

**Periods and quotas:**

- **Periods:** create an inactive period → 200; edit it → 200.
- **Quota:**
  - Increase → 200, and the participant sees the new limit.
  - Decrease → 409 `QUOTA_MUST_INCREASE`.
- **Activation of a future period** → 409 `PERIOD_OUTSIDE_DATES`; the active period is unchanged. This pass did not separately isolate the in-progress-assessment guard.

**Monitoring and audit:**

- **Monitoring:**
  - The psychologist list shows the E2E psychologist with the profile.
  - The appointment oversight lists status and consultation status per row, with no appointment IDs or participant identities.
  - The restricted monitor shows aggregates only.
- **Audit log:** contains PERIOD_CREATED, PERIOD_EDITED, QUOTA_INCREASED and ACCOUNT_STATUS_CHANGED.

**Clinical privacy:**

- **API probes, each 403 for the Super Admin:**
  - the report;
  - the assessment session;
  - history;
  - consultation messages;
  - the participant appointment;
  - chatbot consent.
- **Page probe:** opening a participant results page redirects to the admin console, with no score text shown.
- **Key scan:** no clinical keys in any admin response. The only matching key is the boolean `clinicalIndicatorsEnabled`.

### 4.5 Chatbot consent and gateway (script 05) — 16/16 PASS

All gateway calls were made inside the disposable container by the real logins `website_runtime` and `chatbot_app`:

- Each call was HMAC-signed and bound to the backend PID and transaction ID, as the hosted contract requires.
- The keys were random per run, held in memory, and never printed or stored.
- **No data left the container, and there was no external recipient.**

**Website (real app, participant session):**

- **STATUS:** `GET /api/chatbot/consent` → 200.
- **GRANT:** → 403 `CHATBOT_SHARING_DISABLED`, and no grant row was written. This is the correct local suspension: sharing needs the hosted runtime, the flag and an approved notice.
- **Other participants:** another participant gets 403 on the status request.
- **REVOKE:** works locally while GRANT is suspended (200 → REVOKED).

**Gateway grant and status:**

- **Without a release policy:** GRANT → `CHATBOT_CONSENT_DISABLED`, and the reader is denied.
- **Synthetic policy enabled** (`approval_reference = SYNTHETIC-LOCAL-E2E-ONLY-NOT-AN-APPROVAL`):
  - A bad MAC is refused (invalid database identity).
  - GRANT without an affirmative choice → `CHATBOT_CONSENT_DENIED`.
  - A valid GRANT → ACTIVE for **2 592 000 s (30 days)**.
  - A repeat GRANT is idempotent.
  - STATUS → ACTIVE.
  - Cross-participant GRANT → `CHATBOT_CONSENT_DENIED`.

**Reader:**

- **LATEST_CONSENTED:**
  - Returns the consented assessment; the scores equal the stored scores.
  - The fields are limited to schema version, subject, session, completion time, scores and report status: no answers, notes or messages.
  - An `ACCESSED` audit event is written.
- **Selection:**
  - Only the older assessment consented → the older one is returned.
  - Both consented → the newer one.
  - The newer one revoked → falls back to the older one.
  - Both revoked → denied.
- **Denied with `CHATBOT_ACCESS_DENIED`:**
  - a bad MAC;
  - a wrong audience;
  - a replay in another transaction;
  - a claim that pins an assessment session.
- **`website_runtime` calling the reader:** permission denied.

**Withdrawal, expiry and suspension:**

- **Withdrawal:**
  - REVOKE with a stale grant ID → `CHATBOT_CONSENT_STALE`.
  - REVOKE with the current ID → REVOKED; the reader is denied and STATUS shows REVOKED.
- **Expiry:** run with a temporary 3-second synthetic duration, then restored to 30 days.
  - Readable before expiry, denied after.
  - STATUS → EXPIRED.
  - The next GRANT creates a new grant and stamps `expired_at` on the old one. The audit trail reads GRANTED, ACCESSED, EXPIRED.
- **Suspension (policy disabled):**
  - The reader is denied even for an active grant.
  - GRANT → disabled.
  - REVOKE still works.
- **Deactivated participant:** the reader is denied and consent operations are refused.

**Integrity and cleanup:**

- **Integrity:** `website_runtime` cannot UPDATE grants or DELETE audit rows. A privileged UPDATE of the audit table → `AUDIT_APPEND_ONLY`.
- **Cleanup:** policy disabled, signer key deleted, 0 active grants.

### 4.6 Durations: 30 days supersedes 90 days

**30 days (2 592 000 s) is current.** It appears in:

- the code and the notice template;
- `CHATBOT-INTEGRATION-CURRENT.md`;
- the gateway behaviour shown in §4.5.

**The 90-day text is historical.** It appears in:

- `CHATBOT-FASTAPI-EXPLICIT-HANDOVER.md`;
- `PHASE8A2-CHATBOT-PROVISIONING.md`;
- `CHATBOT-CONTROLLED-ACTIVATION.md`;
- `CHATBOT-ACTIVATION-RUNBOOK.md`.

Each of those four documents starts with a "SUPERSEDED – 10 December 2026" banner, and `7776000` appears nowhere in `src/` or `deployment/`.

**The hosted chatbot configuration is still unverified.** This pass did not read the hosted database, environment or dashboard. Whether hosted sharing is on or off needs an operator read-back.

## 5. Production build verification (script 06) — 15 PASS, 1 INFO

`next build` compiled successfully and generated 46 static pages. `next start` then served on `127.0.0.1:55531` with `NODE_ENV=production`.

**Public pages:** 200 for `/`, `/auth/login`, `/auth/register`, `/help` and `/privacy`.

**Language and theme:** both apply to `<html>` in all four combinations (id/en × light/dark).

**Protected pages:** the three dashboards redirect to `/auth/login` (307).

**APIs:**

- **Unauthenticated:** appointments, admin users, quota and chatbot consent → 401 `UNAUTHORIZED`.
- **Cross-origin:** a POST to auth → 403.

**Authenticated pages (blocker, by design):**

- Sign-in through GoTrue succeeds.
- The profile load then stops with 503 `PROFILE_LOAD_FAILED`. The restricted local DAL refuses to install outside `NODE_ENV` test or development (`LOCAL_DAL_ONLY`, `src/lib/dal/local-bootstrap.ts`), and a production build needs the hosted runtime.
- The guard was **not** weakened.
- Authenticated production-build acceptance therefore needs staging.

**Observation: security headers.** Pages carry `Cache-Control: private, no-store`, but there is no app-level `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options` or `Referrer-Policy`, because `next.config.ts` does not set headers. Under the feature freeze this is recorded as a hardening recommendation and was not changed. Check what the hosting edge adds in staging.

## 6. Fixtures, deviations and script fixes

**Fixtures (disposable database only):**

- **Time-shift fixture:** a privileged UPDATE moved one CONFIRMED synthetic appointment, and its consultation session, to "now" with a 2-hour window. The Vitest consultation tests do the same. No trigger was bypassed. Every transition after it ran through the real gateways as the signed runtime actor.
- **Chatbot release policy:** a synthetic row, explicitly labelled not an approval. It was toggled to test suspension and expiry, then left **disabled** with the signer key removed.
- **Participant deactivation:** done directly in the database once, to test the chatbot reader for an inactive participant. The admin UI and API flow was tested separately in §4.4.

**Script fixes.** These were defects in the test scripts, not in the application:

- The forward-button selector caught the "Review all answers" shortcut and missed the final-item labels.
- Wrong dialog-button text.
- `response.ok` used as a property.
- Availability saved before hydration.
- The native `window.confirm` on **End consultation** was not accepted.
- Fixed dates collided across re-runs.
- Assumed field names (`fullName` instead of `name`; appointment IDs in the admin oversight, which minimises them by design).
- Stale grant-row counting.
- The production `SITE_URL` was set to the dev port, so login hit `INVALID_ORIGIN` until it was corrected.

**Hardening in the scripts:** the isolated website now ignores developer `.env` files (§2).

**Console errors:** the console messages recorded during the runs are the deliberate denial probes (403/404/409/503). There was one exception, a React hydration attribute warning on `/admin/dashboard` in dev mode, seen once. Two targeted attempts (8 loads, both locales and themes, including the role redirects) did not reproduce it. It is recorded as an observation to watch in staging, not as a defect.

## 7. Not executed here

| Item | Why | Where it belongs |
|---|---|---|
| Hosted or staging acceptance of any workflow | Out of scope; no staging project exists | Staging (`PHASE9-RELEASE-CHECKLIST.md` §3) |
| Authenticated pages on a production build | The restricted DAL refuses outside test/dev by design | Staging (hosted runtime) |
| Real chatbot backend / FastAPI / AI provider | Forbidden. The reader was exercised only by the local `chatbot_app` login | Institution and owner chatbot release |
| Hosted chatbot configuration read-back | No hosted access | Operator |
| PDF report worker | Web reports only; the private bucket is not in scope | — |
| Real email delivery (hosted SMTP and templates) | Local SMTP sink only | Staging |
| Activation of another period while an assessment is in progress | The refusal observed was for out-of-range dates | Staging, or a targeted local test |
| Full regression suites | Reused: Vitest 915/915, browser 269 + 69, runtime 32 + 18 (Sprint 6 at `0a008cd`). No app code changed since; the new scripts were linted (ESLint clean). | — |

## 8. Gates and decision

| Gate | State after this pass |
|---|---|
| Local implementation | ✅ Checkpoint `0a008cd`; feature freeze held |
| Local verification | ✅ Reused Sprint 6 evidence (no app change) |
| Isolated real-runtime E2E (all roles + chatbot gateway) | ✅ Closed locally: the Sprint 6 gaps (booking, web report, consultation/chat, Super Admin, chatbot gateway, registration email) now pass on the synthetic stack |
| Production-build verification | ✅ Partial: public, unauthenticated and redirect behaviour. Authenticated pages blocked by design |
| Staging acceptance | ⛔ Needs approved infrastructure |
| Translations TR-1 (clinical/safety), TR-2 (consent/privacy), TR-3 | ⏳ English stays pending institutional approval |
| Consultation policy, chatbot release, hosted chatbot read-back | ⏳ Owner and institution |
| Production | ⛔ |

**GO** for the next stage: review the completed local checkpoint, then hosted acceptance preparation and approvals. **NO-GO** for production. Local results are not hosted acceptance, and no institutional approval is claimed.

## 9. Final checkpoint verification (14 December 2026)

Recovered branch `test/phase9-final-e2e-acceptance` at `0a008cd` with ten untracked E2E scripts and release-document changes. All six sprint commits were retained. No application source, configuration, dependency, migration or hosted service was changed in this handover.

Corrected only the requested assertions in `scripts/phase9-e2e-06-production.mjs`:

- Each unauthenticated API probe now requires exactly **401 + UNAUTHORIZED**; HTTP 500, other errors, missing code or non-JSON responses fail.
- Cross-origin login requires exactly **403 + INVALID_ORIGIN**.
- `data-theme` must equal the expected light/dark value; null/missing attributes fail.

New verification (not reused evidence):

- Restarted the existing labelled local E2E containers, preserving their volume and accounts. Did not run create, gateway provisioning, registration, assessment, care, admin or chatbot scripts.
- `node scripts/phase9-e2e-stack.mjs production`: isolated Next.js production build/start PASS. This rebuild was needed because the existing production server had been stopped.
- `node scripts/phase9-e2e-06-production.mjs`: **15 PASS, 1 INFO, 0 FAIL**. Browser requests remained on `127.0.0.1:55531`. All four language/theme combinations passed exact attribute checks. All four protected APIs returned 401 UNAUTHORIZED; cross-origin login returned 403 INVALID_ORIGIN.
- The INFO remains **503 PROFILE_LOAD_FAILED** for authenticated production-build login, consistent with the deliberate local-runtime restriction. It is not an authenticated acceptance PASS. LOCAL_DAL_ONLY remains unchanged.
- `npm.cmd exec -- eslint scripts/phase9-e2e-*.mjs`: PASS, exit 0.
- Diff-check and the explicit staged file review: PASS. Candidate files are only ten source scripts and six Markdown reports/guides. No env files, generated accounts/passwords, mailbox messages, signing keys, evidence JSON/logs or screenshots are included. A signature scan found no JWT/private-key/secret-key/credential-URL literals; literal email domains are synthetic test domains only. This is a scoped review, not a claim that regex scanning proves absence of every possible secret.
- Full regression results from Sprint 6 are reused as requested; no full suite rerun.

The temporary E2E services were stopped again after verification; volume and synthetic data were preserved. The local checkpoint uses the approved message `test(phase9): complete isolated end-to-end acceptance`. Obtain its exact SHA with `git log -1 --format=%H test/phase9-final-e2e-acceptance`. No push, merge or deployment occurred.

Remaining owner actions are ordered in `PHASE9-RELEASE-CHECKLIST.md` section 6: hosted authenticated acceptance, actual chatbot read-back, translation and consultation approvals, hosted email and headers, approved Git integration, manual Vercel deployment, smoke test and rollback target. **Local checkpoint GO; production NO-GO until those gates are resolved.**

# Stage 5 — chatbot sharing-consent persistence: local database experiment

**Status: DESIGN / LOCAL PGLITE PROTOTYPE. No production migration, deployment, API endpoint, Supabase permissions, or real consent grants.**

This stage tests proposed storage and audit behaviors, using a fresh, temporary PGlite PostgreSQL database and **synthetic IDs only**. It extends, rather than replaces, the already-tested Stage 4 policy. Do not deploy the included SQL or run it in the Supabase SQL Editor. The `stage5_chatbot_fixture` schema and `test_only_revoke` SQL function exist exclusively to demonstrate behavior in an isolated test database; the actor argument to that function is **not authenticated**.

## Files

- `src/lib/integrations/chatbot/consent-persistence-mapper.ts` — maps an explicitly selected DB row to the existing strict `ChatbotSharingGrantV1` policy schema. It performs **no authorization** or database queries.
- `tests/fixtures/chatbot-consent-persistence-stage5.sql` — sandbox-only PostgreSQL fixture; no migration under `prisma/migrations/`.
- `tests/chatbot-consent-persistence-stage5.test.ts` — PGlite tests of insert, timestamps, audit, duplicate prevention, single-use revocation, immutability, and evaluation through Stage 4.
- This document.

## Conceptual ownership and data fields

A **separate proposed consent structure** is necessary because `public.consents` has `ConsentType` values `APPOINTMENT_REPORT_ACCESS` and `STANDALONE_REPORT_ACCESS`, scoped to psychologist recipients. Assessment processing consent is also unrelated to chatbot sharing.

The proposed grant stores ONLY the participant's canonical Supabase Auth UUID, selected session UUID, report UUID, fixed chatbot service recipient, fixed purpose/scope/policy-version, explicit grant time, expiry time, and optional revocation/expiration markers. It does **not** store scores, questions/answers, PDF contents, email, NIM, phone, access tokens, or credentials.

Audit events currently cover only successful **GRANTED** and **REVOKED** transitions. Comprehensive access-denial and disclosure audit, and expiration transition automation, require a separate production design. The fixture uses PostgreSQL triggers to append these two events atomically with the grant mutation. It also forbids editing the grant's original identity or scope, and forbids audit modification/deletion.

## Install into local Bambu-Satu checkout

1. Confirm `git status --short` and preserve the six uncommitted Antigravity Edge-worker changes plus prior Stage 2–4 files.
2. Extract this ZIP to the project root **without `-Force`**; all paths are new.
3. Execute:

```powershell
npx vitest run tests/chatbot-consent-persistence-stage5.test.ts tests/chatbot-sharing-consent-policy.test.ts tests/chatbot-owned-assessment-reader.test.ts tests/chatbot-assessment-result-contract.test.ts tests/report-pdf.test.ts
npx tsc --noEmit
npx eslint src/lib/integrations/chatbot/consent-persistence-mapper.ts tests/chatbot-consent-persistence-stage5.test.ts
npx vitest run
git diff --check
git status --short
```

No database hostname or hosted credentials are required; PGlite is already used by the repository's existing database test suites.

## Before a real storage implementation is authorized

1. **Approval:** institution/data owner and both application teams sign off on exact purpose, subset of scores to share, recipient, duration/retention, user-facing consent wording, and deletion policy. The sample 7-day duration used in tests is **not** an approved policy.
2. **Identity and authorization:** review a *trusted* backend operation that obtains the authenticated participant from Supabase Auth, verifies ACTIVE profile and ownership of a COMPLETED assessment, and verifies report identity. No raw IDs from a request should be treated as authorization. A caller-provided `p_actor` (as used by the local test fixture) is not safe in production.
3. **SQL design:** independently review schema ownership, UUID FKs (including `auth.users`, assessment session/report), RLS and role grants, unique/open consent semantics and expiry/re-grant. No credentials are to be shipped in Flutter; no `service_role`/migration-owner bypass.
4. **Disclosure path:** source a *fresh* authorized row and assess Stage 4 consent with current time. Recheck revocation on **each** request and resolve revoke/read races transactionally so stale/cached responses never bypass withdrawal. Add end-to-end negative permissions tests (including client role, forged identity, cross-user reads).
5. **Audit:** define immutable GRANTED/REVOKED/EXPIRED plus ALLOWED/DENIED disclosure records, actors, timestamps, policy version, purpose and session; do not log scores or answers. Decide how to handle audit availability failures (fail closed).
6. **Security release:** backup/rollback, migration ledger owner, authorization review, shared Supabase staging rehearsal, explicit approval and controlled production deployment. Do not modify `prisma/migrations` until the above is agreed.

## Known limits of this Stage 5 artifact

- The SQL fixture intentionally omits real Auth FKs, the production RLS policy and a verified request-bound caller. It **must never be deployed**.
- Only a temporary in-process PGlite database actually stores consent records during unit tests. No persistent hosted consent storage exists yet.
- Audit of actual reads, cache invalidation after revocation, consent screen/UX, backend chatbot machine identity and cross-team data contract sign-off are still pending.
- Passing all tests proves **local storage semantics**, not permission to disclose any real mental-health data.

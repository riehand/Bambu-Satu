# Stage 6 — local audited disclosure reference flow

**Status: DRAFT / SYNTHETIC PGlite only. Not approved or suitable for production.**

This package adds a small dependency-injected server-only reference function. It composes the Stage 2 result DTO, Stage 4 chatbot consent policy, and Stage 5 persistence mapper, then tests a proposed **verified identity -> lock grant -> participant-scoped completed result -> policy validation -> append audit -> commit -> response** flow.

## Files

- `src/lib/integrations/chatbot/disclosure-service-stage6.ts`: pure orchestration around deliberately injected trusted backend and transactional database interfaces. `server-only` prevents client import in Next.js. It DOES NOT implement an HTTP endpoint, Supabase Auth verification, service identity verification, RLS, a production database adapter, or persistence.
- `tests/fixtures/chatbot-disclosure-stage6.sql`: **temporary PGlite test data schema only**, loaded after `tests/fixtures/chatbot-consent-persistence-stage5.sql`. Contains synthetic completed score rows plus append-only disclosure metadata audit. Never run in Supabase SQL Editor.
- `tests/chatbot-disclosure-stage6.test.ts`: integration-style tests against a fresh PGlite instance, with mocked verified identity and test-only transaction adapter. Covers grant presence, revocation, expiry, subject isolation, scope mismatch, score validation, audit failure, no score read on missing grant, and role privileges.

## Important limitations

- **Identity is simulated.** The test adapter supplies a fixed synthetic `participantId` and a synthetic recipient; it does not verify Supabase Auth, client JWTs, chatbot backend credentials, mobile tokens, or an active participant profile. Never accept caller-supplied subject/recipient strings in a real adapter.
- **Transaction safety is a proposal only.** The test adapter runs `BEGIN/COMMIT/ROLLBACK` and selects an open Stage 5 grant `FOR UPDATE`, but PGlite tests do NOT establish safety under simultaneous real PostgreSQL reads, revokes, connections or infrastructure failures. A hosted implementation must serialize revocation against disclosure and define precisely when an authorization decision is considered committed and a response becomes visible. Re-read of a cached copy after revoke is not controlled by this prototype.
- **SQL is test-only, not a migration.** The PGlite tables have no real `auth.users`/assessment/report foreign keys or approved gateway role; RLS is enabled with no client policies. The test adapter has test-owner access. There is no production data path or actual chatbot access.
- **Audit is local.** The fixture records ALLOWED/DENIED without scores or answers and makes audit append-only. Auth-denied requests without verified identity require gateway-level audit in a real system. Audit retention, export and security monitoring are unapproved.
- **No clinical or AI conclusions.** The result remains scores/categories calculated by the assessment service; not a diagnosis. WEMWBS has no clinical category. No data is used for training.

## Integration decision checklist before touching shared Supabase

1. Obtain written institutional/data-owner and both-team approval for purpose, fields, chatbot recipients, expiry/re-grant policy, consent wording and withdrawal UX, data retention/deletion, LLM processing, and exact responsibilities. Synthetic test durations are not an institutional policy.
2. Agree on a single **trusted backend** that verifies the Supabase access token with Auth, gets canonical `auth.users.id` and active role from trusted profile source, authenticates the machine recipient independently, and does **not** accept actor UUID/role from request JSON. No `postgres`, `service_role` or migration credentials in Flutter/mobile builds.
3. Design and review real PostgreSQL schema with composite FKs to participant-owned session and report, restrictive table grants, migration owner, RLS, indexes and audit permissions. Review effective inherited privileges, not only table policies.
4. Implement restricted DB SQL gateways or a vetted transactional data-access layer with independent security review. Ensure no unguarded raw results bypass the consent gate; verify `FOR UPDATE` lock semantics/commit ordering and failure/rollback behavior under concurrency. Ensure every read is fresh and never caches authorizations or derived scores across revocation.
5. Validate 2-user and 2-connection adversarial tests on **approved staging**: forged JWT, mismatched identity, invalid/missing/expired/revoked grant, concurrency revoke-vs-read, report mismatch, simultaneous requests, replay and cache, audit DB outage. Verify mobile roles can't SELECT private tables or read Storage and that logs contain no health data.
6. Do not mix this deployment with the pending PDF Edge worker revocation work. The `assessment-reports` bucket, machine registry and cache acceptance remain separate release blockers.
7. Also unblock official instruments: hosted `academic_periods` and `assessment_question_sets` were empty as checked on 2 Dec 2026; no synthetic scores should be written to those production tables. Approve real DASS-21 and WEMWBS content/licensing before publication.

## Install and test locally

Extract the ZIP into the existing Bambu-Satu root without `-Force` (all three paths are new), preserve Stage 2–5 and six uncommitted Edge-worker files.

```powershell
Expand-Archive -LiteralPath "C:\Users\hp\Downloads\WellBeingHub_Chatbot_Disclosure_Stage6_Local.zip" -DestinationPath "."
npx vitest run tests/chatbot-disclosure-stage6.test.ts tests/chatbot-consent-persistence-stage5.test.ts tests/chatbot-sharing-consent-policy.test.ts tests/chatbot-owned-assessment-reader.test.ts tests/chatbot-assessment-result-contract.test.ts
npx tsc --noEmit
npx eslint src/lib/integrations/chatbot/disclosure-service-stage6.ts tests/chatbot-disclosure-stage6.test.ts
npx vitest run
git diff --check
git status --short
```

Passing local tests validates the prototype, **not** hosted readiness or permission to read real participants' assessment data.

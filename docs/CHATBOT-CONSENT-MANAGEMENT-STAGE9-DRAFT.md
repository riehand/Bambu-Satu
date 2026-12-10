# Stage 9 — Local consent management and UI candidate

LOCAL SYNTHETIC ONLY. Not an approved migration, not a production route, not a live integration. Requires the unchanged Stage 7 and Stage 8 SQL fixtures and the Stage 8 test harness V2 approach. No secrets, real user data, or hosted changes.

## What is included

- `tests/fixtures/chatbot-website-identity-stage9.sql`: locally scoped copy of the existing website subject/actor_role/purpose HMAC checks, synthetic audience and randomly generated local test key.
- `tests/fixtures/chatbot-consent-management-stage9.sql`: restricted website-only grant/status/revoke function. Separate NOLOGIN writer role; no direct runtime storage rights. Existing Stage 8 read gateway is unchanged.
- `tests/chatbot-consent-management-stage9.test.ts`: nine sequential integration cases, using managed transactions and explicit session identity restoration. Run `npx vitest run tests/chatbot-consent-management-stage9.test.ts --reporter=verbose`.
- `src/components/participant/chatbot-consent-preview.tsx`: unmounted, controlled UI draft; callbacks are deliberately not connected to hosted actions. It displays a synthetic one-hour duration and draft text. No live data access.

## Decisions

One selected completed assessment and its report. Explicit affirmative consent; a duplicate active grant does not extend expiry. Status is derived from database time. Revocation requires the exact grant ID so a stale UI cannot revoke a new grant. Repeat revoke is idempotent. Regrant creates a new ID; an unmarked expired grant is marked expired when a mutation occurs. The writer locks the participant before the grant, as in Stage 8. The Stage 7 trigger records the transition in the same transaction. The reader denies invalid score categories, expired/revoked consent, and failed access audit. The grant gateway checks score existence only; the full reader still validates scoring before disclosure. The synthetic one-hour duration is **not a recommendation or institutional policy**.

## Before hosted activation

Resolve KKA/institution and team approval of exact Indonesian consent text, duration, retention/deletion (including downstream copies and LLM processing), recipient, logging, and DASS/WEMWBS digital permissions. Define the backend signer that verifies the user's actual Supabase access token, and never give Flutter DB credentials or signing keys. Confirm real restricted policies, ownership and role grants, TLS and key provisioning, concurrent revoke/read behavior, audit and denial handling, and migration/rollback strategy on an isolated approved environment. Check actual public composite keys and timestamp types rather than creating production fixtures. Wire the website with verified `withVerifiedDatabaseRequest` and `databaseTransaction`, server-controlled duration/version, route auth/CSRF, exact resource IDs and refreshed status. Do not expose raw errors or accept client identity claims. UI should remain disabled/unmounted until approved. No approval is implied by local pass.

The nine tests were authored against the provided Stage 7/8 fixtures; they must be executed in the user's environment. No hosted patch or Prisma changes are in this archive.

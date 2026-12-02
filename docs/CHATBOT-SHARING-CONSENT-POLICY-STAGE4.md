# Stage 4 — Draft consent policy for Chatbot assessment-result sharing

**Status: design/code-only prototype. NOT signed, deployed, persisted, or authorized for production.**

This package adds two files: a pure, fail-closed TypeScript policy and 13 unit tests. It imports the existing Stage 2 `assessment-result-contract.ts`. It does not change the Stage 3 participant-owned reader, the authenticated website APIs, database schema, RLS, Auth, Edge worker, the PDF pipeline, or the deployed Supabase project.

## Why this must be separate

The website's existing `Consent`/`ConsentAuditEvent` models are linked to an existing `targetUserId` and psychologist-oriented `ConsentType` values `APPOINTMENT_REPORT_ACCESS` and `STANDALONE_REPORT_ACCESS`. They cannot silently be reused for an external Chatbot backend. The processing checkbox `assessment-processing-id-v1` only authorizes assessment processing; it does not authorize chatbot sharing.

This policy is an **in-memory validation rule** for a possible future, institution-approved dedicated consent record. No `grant` is created just because someone calls this code. An active grant must be obtained from a trusted, newly authorized server-side read every time a specific result is requested.

## Draft permitted disclosure

- Recipient: trusted **WellBeing Chatbot backend**, NOT the Flutter client/browser or another service.
- Purpose: personal wellbeing support only; NOT clinical diagnosis, model training, profiling for unrelated purposes, marketing or resale.
- Resource: **one selected completed assessment**, bound to the participant's canonical Supabase Auth UUID, assessment session UUID and report UUID.
- Fields: DASS-21 scores and corresponding categories, WEMWBS total, assessment completion time, report ID and `PENDING`/`GENERATED` status. The output matches the existing Result Contract V1; no raw answers, NIM, name, phone, email, Storage path, PDF bytes or report URL.
- Validity: explicit `grantedAt` and `expiresAt`. Future, expired, revoked or malformed grants are denied. **No default duration is asserted**; this is for the institution and two teams to decide.
- Revocation: status policy denies new reads once a refreshed authoritative `revokedAt` or `expiredAt` marker is present. Implementing durable revocation, race-free access checks, audit, and downstream deletion is later work.

## Security boundaries not provided by this package

`evaluateChatbotDisclosureV1` is a pure predicate and **must not be wired directly to an API route or a Chatbot query**. It does not authenticate `verifiedParticipantId`, `recipient`, or `purpose`; naming a field `verifiedParticipantId` does not make it trusted. A real implementation needs:

1. Agreed user-visible Indonesian disclosure text and purpose, data minimization, allowed recipients, expiry duration, deletion/retention, and documented data-owner approval.
2. A separate database-owned consent record and auditable grant/revoke/expire events that cannot be created by client-controlled metadata. Review schema and SQL gateway ownership; the existing psychologist consent must not imply this new permission.
3. A server-to-server trust mechanism for Chatbot backend; a Flutter token or supplied UUID alone is insufficient. Re-verify both requester rights and recipient on every read.
4. Fresh (preferably transactionally consistent) authoritative checks for subject, selected COMPLETED session, consent status, exact scope, report association, and revocation/expiry before disclosure. Avoid cached grants and long-lived copies; specify handling of in-flight requests and downstream caches.
5. No direct `SELECT` grants to Flutter on `assessment_scores`, `assessment_answers` or `reports`; no privileged `postgres`/`service_role` credentials sent to clients or Chatbot.
6. Privacy/security review of logs and response data. Include access-denied audits, minimized access logs, no raw answers/tokens, and revocation/deletion acceptance tests with real restricted roles.

## Local installation (new files only)

From the Bambu-Satu root after downloading `WellBeingHub_Chatbot_Consent_Stage4.zip` to Downloads:

```powershell
git status --short
Expand-Archive -LiteralPath "C:\Users\hp\Downloads\WellBeingHub_Chatbot_Consent_Stage4.zip" -DestinationPath "."
npx vitest run tests/chatbot-sharing-consent-policy.test.ts tests/chatbot-owned-assessment-reader.test.ts tests/chatbot-assessment-result-contract.test.ts tests/report-pdf.test.ts
npx tsc --noEmit
npx eslint src/lib/integrations/chatbot/sharing-consent-policy.ts tests/chatbot-sharing-consent-policy.test.ts
git diff --check
git status --short
```

Do **not** use `Expand-Archive -Force`, `git reset --hard`, `git restore .`, Prisma migration/push, or an unreviewed hosted SQL change. Existing uncommitted PDF Edge worker changes are preserved.

## Tests in this package

- No consent (default deny), valid draft matching grant, score sharing with PENDING/GENERATED report metadata.
- Cross-user grant or requested result; session/report mismatch.
- Revoked/expired marker, exact expiry boundary, future grant and invalid duration.
- Wrong backend recipient, purpose, field scope or policy version.
- Extra raw answers, invalid results, missing expiry, malformed server clock or participant UUID.

These are mocked/pure tests with synthetic identifiers and scores. **They do not demonstrate a working hosted consent flow or permission to share real participant results.**

## Open decisions to resolve with KKA and Chatbot team

Which exact scores are necessary? Share the selected session only or also a trend/history? What duration and retention period are approved? Where will consent be displayed and withdrawn in the website/mobile UI? What authenticated server identity will Chatbot use? How are denied/allowed reads audited and copies purged after withdrawal? Only after these are answered should a reviewed schema/endpoint implementation be considered.

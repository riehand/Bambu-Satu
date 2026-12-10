# WellBeing Hub - Current Chatbot Integration

Updated: 10 December 2026

## 1. Current technical specification

- Architecture: shared Supabase PostgreSQL.
- Supabase project: bofoowyzlnfhwcstlmgp.
- Website: https://wellbeing-hub-seven.vercel.app
- Authentication: shared Supabase Auth.
- Website database role: website_runtime.
- Chatbot database role: chatbot_app.
- Consent scope: individual assessment.
- New consent duration: 2592000 seconds (30 days).
- Selection: LATEST_CONSENTED.
- Policy version: chatbot-assessment-sharing-v1.
- Manual reference copying is no longer required.
- Technical alignment does not constitute institutional approval.

## 2. Website integration

Consent is available on the participant assessment results page.

Route: /participant/assessment/[sessionId]/results

Internal endpoint: /api/chatbot/consent

Supported operations:

- GRANT: explicit affirmative consent for the selected assessment.
- STATUS: authoritative consent status and expiry.
- REVOKE: exact expected grant ID required.

Gateway:

wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)

STATUS and REVOKE remain available during suspension.
New GRANT requires valid approved notice, website flag,
verified participant identity and enabled database policy.

## 3. Chatbot reader contract

Gateway: wb_chatbot.read_latest_assessment_v1(text,text)

The trusted backend must verify the Supabase access token
and derive the subject from the verified Auth identity.

Use a dedicated chatbot_app connection with verified TLS.
Use one pinned transaction for signing context, gateway read
and successful COMMIT before consuming the result.

Signed payload fields:

- aud: wellbeing-chatbot-hosted-bofoowyzlnfhwcstlmgp-v1
- sub: verified participant UUID
- selection: LATEST_CONSENTED
- recipient: WELLBEING_CHATBOT_BACKEND
- purpose: PERSONAL_WELLBEING_SUPPORT
- scope: ASSESSMENT_RESULT_V1
- pid: database backend PID
- tx: current transaction ID
- iat: authoritative database epoch
- exp: expiration within 30 seconds

Use exact serialized UTF-8 JSON and HMAC-SHA256.
The dedicated signer key is exactly 32 raw bytes.
Do not expose credentials or signing keys to clients.
Do not include explicit assessment/report IDs in latest payload.

Validate AssessmentResultV1 before use.
Failed read, validation, audit or commit means discard context.
Recheck the gateway for every new assessment context use.

## 4. Selection and withdrawal semantics

Select the latest completed assessment with active consent.
Ordering is based on assessment completion time, not grant time.
An older active grant may be selected after a newer grant is revoked.
Revocation is per assessment, not a global opt-out.
Invalid selected results must fail closed.

Existing grant expiry is immutable.
Changing policy duration does not extend existing grants.
Preserve consent and audit history.

## 5. Privacy and provider processing

No direct clinical table access for chatbot_app.
No raw questionnaire answers, PDF or psychologist notes.
No persistent score copies, clinical logs or cached assessment context.
Do not replay assessment-derived history after withdrawal.

OpenAI processing requires separately verified authorization,
approved data minimization and actual provider retention settings.
Do not claim Zero Data Retention without supporting evidence.

## 6. Deployment configuration

- WELLBEING_CHATBOT_SHARING_ENABLED=false
- WELLBEING_CHATBOT_APPROVED_NOTICE_JSON: approved notice only.

Do not invent approval references or retention statements.
Notice duration must match the authoritative database policy.

## 7. Observed database state

Observed on 10 December 2026:

- One release policy, disabled after review.
- New consent duration: 2592000 seconds.
- One signer key with valid 32-byte length.
- Two existing grants with original duration of 7200 seconds.
- Two GRANTED audit events and two ACCESSED audit events.

Grant ownership and actual downstream processing remain unverified.
Do not delete, rewrite or extend existing grants.

## 8. Activation requirements

Keep database release and website sharing disabled until:

- Actual institutional authorization is verified.
- Approved disclosure matches database policy and backend behavior.
- Recovery readiness and gateway security are verified.
- Existing active grants and downstream context are reviewed.
- Synthetic-only acceptance isolation is established.
- Actual backend processing and retention controls are evidenced.

Release policy is global, not a QA account allowlist.
Vercel protection does not restrict the separate chatbot backend.

## 9. Acceptance testing

- Authenticated synthetic participant STATUS.
- GRANT denial while suspended.
- Authorized synthetic GRANT with 30-day expiry.
- Latest reader succeeds only with valid active consent.
- Cross-user and invalid signature requests denied.
- Exactly scoped REVOKE and subsequent read denial.
- Older active grant behavior matches disclosed semantics.
- Successful audit commit required before context use.
- No external provider transmission during unapproved testing.

## 10. Legacy procedures

Historical Phase 8A.2 documents describe 90-day explicit selection.
They are superseded for current technical implementation.

Do not rerun Stage 10D/10F migrations.
Do not rerun the legacy dormant provisioning runner.
Do not generate or rotate the existing signer key unnecessarily.
Do not broaden database privileges or bypass consent guards.

Hosted website-to-chatbot end-to-end acceptance: NOT VERIFIED.

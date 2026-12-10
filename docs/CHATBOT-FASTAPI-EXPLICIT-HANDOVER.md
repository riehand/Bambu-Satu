> **SUPERSEDED - 10 December 2026:**
> Historical procedure. Do not execute its provisioning
> or activation commands against the current hosted database.
> Current specification:
> [CHATBOT-INTEGRATION-CURRENT.md](CHATBOT-INTEGRATION-CURRENT.md).

# FastAPI handover - explicit selection, dormant by default

Owner decision, 6 December 2026: explicit choice only, 90 days (7776000 seconds), per-assessment consent, no permanent backend score copies. Use `wb_chatbot.read_assessment_v1(text,text)` only. Preserve installed latest gateway but never call it for fallback or discovery.

## Backend configuration

| Variable | Required value/source |
| --- | --- |
| WELLBEING_CHATBOT_DATABASE_URL | Dedicated chatbot_app URL from approved secret store; no owner/service_role |
| WELLBEING_CHATBOT_SIGNER_KEY_HEX | Exactly 64 hex characters; decode to exactly 32 bytes before HMAC |
| WELLBEING_CHATBOT_CONTEXT_ENABLED | false until separately authorized window |
| ASSESSMENT_WEBSITE_URL | Website origin for login/report navigation; no clinical REST handoff |

Existing Supabase Auth and OpenAI SDK configuration must be documented from the actual consumer; no speculative variable names are mandated here. Never forward these credentials or raw context scores to Flutter.

## Consumer algorithm to implement and demonstrate

1. Verify user access token against the same Supabase Auth project: signature, issuer, audience, expiry, canonical UUID and confirmed identity. Never use a decoded unverified token or client sub. SQL rechecks active participant.
2. User explicitly pastes `WB1:<session UUID>:<report UUID>` from their selected website report. Strictly parse exactly two UUIDs, no arbitrary URL/SQL. A reference is not permission. Show/retain the selected pair only as necessary, not scores; user must explicitly choose a replacement after rejection. Do not automatically choose even a sole available result.
3. If context flag false, selection missing/malformed, or consent unavailable: generic support without assessment context. Never call latest as a recovery strategy.
4. Connect directly as chatbot_app with certificate-verified TLS and bounded pool. Use one pinned connection throughout BEGIN, signing-context query, gateway read and COMMIT. Transaction pooler is allowed only with compatible driver configuration (avoid session assumptions/prepared statements spanning pooled transactions). Bound lock/query/transaction timeouts and close transactions before provider requests.
5. On that connection query pid::text, transaction ID::text and authoritative database epoch. Serialize exact UTF-8 JSON once with aud `wellbeing-chatbot-hosted-bofoowyzlnfhwcstlmgp-v1`, verified sub, the selected assessmentSessionId/reportId, recipient `WELLBEING_CHATBOT_BACKEND`, purpose `PERSONAL_WELLBEING_SUPPORT`, scope `ASSESSMENT_RESULT_V1`, pid, tx, iat, exp (TTL 1-30 seconds). Do not use selection=LATEST_CONSENTED.
6. Sign those exact bytes HMAC-SHA256 using decoded raw key; signature lowercase hex. Execute parameterized `SELECT wb_chatbot.read_assessment_v1($1::text,$2::text) AS result`. DB validates completed owned assessment, valid persisted scores, matching consent/report, active account and audit insert; PENDING PDF is allowed.
7. Validate existing AssessmentResultV1 contract. Do not forward or use it before COMMIT success. Failed audit, COMMIT, transport or validation discards the result. On retry create new transaction/signature and keep the SAME explicitly selected pair; never switch reports.
8. Recheck through gateway for **each new context use**, not once per conversation. No permanent copies, cache, application traces or analytics with clinical context. Never replay earlier score-containing messages/system prompts after revoke. Strip assessment-derived context from stored history; if safe separation cannot be established, start a generic context-free request.
9. Only minimum approved scores/categories/completion date may be used server-side for approved provider processing; omit Auth/session/report IDs, raw answers, name/contact, PDF and unrelated data. Flutter receives normal approved conversational response, never raw V1/context payload or gateway identifiers other than its own selected reference.

No actual FastAPI implementation is present in this repository. Mobile lead must provide executable consumer evidence for Auth, selected-pair handling, validation, failed commit, revocation, no fallback and no clinical logging before activation. Website clipboard UI is not proof of mobile/backend integration.

## OpenAI provider requirements and evidence

Use OpenAI API server-side and `store=false` where supported. Avoid persistent provider conversation objects, files/vector stores or stored histories containing assessment context. Do not opt into unauthorized data sharing/training. Recheck consent and release availability per context use; generic support must not include previously persisted score context after revocation.

Official documentation distinguishes application state from abuse-monitoring logs; `store=false` alone is **not Zero Data Retention**. Default abuse monitoring may retain content for up to 30 days, subject to documented exceptions. ZDR eligibility/settings require separate verification. Source reviewed: [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

**Actual OpenAI project retention configuration: NOT VERIFIED.** Owner/mobile lead must record the actual project, endpoint/model, store setting, persistent-conversation usage, organization/project data controls and any approved retention arrangement through a private review. Do not fill notice retention from assumptions or claim ZDR. No provider request containing assessment scores is authorized during provisioning.

## Consumer acceptance evidence required

- Same confirmed Auth UUID; invalid token and inactive account rejected.
- Explicit pair succeeds with active consent and PENDING PDF; cross-owner/mismatched pair rejected.
- Revoke selected report then retry same pair: no score use, no latest/older fallback. Older active report works only after a new explicit user selection.
- Wrong MAC/transaction binding rejected; audit failure/COMMIT uncertainty means no inference.
- No raw scores or secrets in Flutter traffic, logs or stored history; tests demonstrate generic fallback.
- Release disabled blocks new reads and grants; website STATUS/REVOKE remain accessible.

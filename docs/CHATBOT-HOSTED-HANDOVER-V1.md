> **SUPERSEDED - 10 December 2026:**
> Historical procedure. Do not execute its provisioning
> or activation commands against the current hosted database.
> Current specification:
> [CHATBOT-INTEGRATION-CURRENT.md](CHATBOT-INTEGRATION-CURRENT.md).

> **Phase 8A.2 superseding decision:** consumer uses explicit `read_assessment_v1` only, duration 7776000 seconds, no latest/older automatic fallback. Owner confirms dormant preflight and publication metadata; original approval documents and provider settings remain separate evidence. See [current explicit FastAPI instructions](CHATBOT-FASTAPI-EXPLICIT-HANDOVER.md). Opaque selected session/report references may cross the mobile UI solely as selection hints; raw V1 scores and signer/DB credentials must not.

> **Update 6 Desember 2026 ? Phase 8A.1:** bagian historis di bawah bukan status aktivasi terkini. Restricted metadata mengonfirmasi manage/read/latest gateway installed dengan body hash sesuai Stage 10D/10F. Tidak perlu replay. Website kini memisahkan grant gate dari status/revoke dan tetap memasang panel saat suspension. Approval notice wajib untuk grant; key/policy contents belum diverifikasi operator. FastAPI actual consumer dan keputusan fallback latest belum terkonfirmasi. Lihat [hasil terkini](PHASE8A-CHATBOT-INTEGRATION.md) dan [runbook](CHATBOT-ACTIVATION-RUNBOOK.md). Tidak ada release activation pada fase ini.

# WellBeing Hub — Chatbot Shared Database Handover V1

**Date:** 2 December 2026  
**Status:** Hosted infrastructure deployed, dormant. Joint acceptance and activation approval pending.  
**Audience:** WellBeing Hub team, mobile chatbot team, database/security owner and institutional data owner.

## 1. Deployment evidence and scope

The operator reported successful COMMIT and post-deployment verification of `deployment/hosted/chatbot-gateway-stage10d-dormant.sql` on the shared Supabase project. Both gateway functions are SECURITY DEFINER; owners and EXECUTE privileges match the table below. `sharing_grants`, `audit_events`, `signer_key` and `release_policy` each contained zero rows immediately after deployment. Stage 7–9 and the Stage 10C candidate tests passed 33/33 locally on synthetic fixtures; hosted dry run and membership-restoration rehearsal passed. This evidence is not a certification of real-user end-to-end operation, concurrency, backup recoverability or security review. Stage 10B final UI validation is not confirmed. No keys, active policy or data sharing have been configured.

## 2. Shared database and identity

- Both apps use the same Supabase Auth project and canonical `auth.users.id` UUID. Verify the caller's access token using the same project (e.g., server-side `auth.getUser(token)`); require a confirmed email consistent with the website. Never accept an asserted client user ID, role, email or JWT decoded without verification as identity.
- Existing profile signup requires `full_name`, `institutional_id`, `phone_number`, `user_type` (`STUDENT` or `LECTURER`) metadata; verify mobile onboarding against the existing trigger. Use the existing profile rather than creating duplicate identity records. The gateway independently checks active `PARTICIPANT` status.
- Website owns `public.users`, assessment tables, reports, consent for psychologists and `public._prisma_migrations`. Website integration owns `wb_chatbot`. Mobile team owns its `chatbot` schema and separate migration ledger. Do not change Supabase-managed Auth or Storage schemas or grant direct clinical access.
- Flutter holds only its publishable key and authenticated session. `chatbot_app` login credentials and the dedicated HMAC secret belong exclusively to the approved backend/secret store, never mobile, browser, repository, shared chat or log. Do not use `postgres` or `service_role` for chatbot clinical retrieval. The existing `website_runtime` uses the existing signed website DAL. No website REST API handoff is required.

## 3. Installed SQL interface

| Function | Function owner (NOLOGIN) | Permitted runtime |
|---|---|---|
| `wb_chatbot.read_assessment_v1(text,text)` | `wb_chatbot_reader` | `chatbot_app` |
| `wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)` | `wb_chatbot_writer` | `website_runtime` |

Both runtimes have no direct table access to the new schema. The initial privilege audit showed no direct access by `chatbot_app` to the eight checked website clinical/profile tables and no reachable inherited roles. SQL functions are not exposed to `anon`, `authenticated`, `service_role` or PUBLIC. Review effective privileges again before release.

### 3.1 Website consent management

`manage_consent_v1(operation, target_session, target_report, affirmative DEFAULT false, expected_grant DEFAULT NULL)` returns a JSON object with `grantId`, `status`, `expiresAt`. Operations: `STATUS`, `GRANT`, `REVOKE`. Status: `NONE`, `ACTIVE`, `REVOKED`, `EXPIRED`, `UNAVAILABLE`. `grantId` and `expiresAt` are null for `NONE`. Grants require explicit affirmative consent, enabled release policy, completed owned session and matching report. Revocation requires the expected grant ID, so a stale request cannot revoke a new grant. Duplicate grant does not extend expiry. Processing consent and psychologist consent are not interchangeable with chatbot consent.

The website internal route `/api/chatbot/consent` is for its own UI, not mobile integration. The current Stage 10A flag `WELLBEING_CHATBOT_SHARING_ENABLED` blocks both status and revoke and hides the panel when off; fix this before live activation. The DB permits revoke while release policy is disabled. Keep participant withdrawal available during an emergency read/grant suspension. Also display the approved consent duration, recipient, LLM processing, retention and withdrawal notice BEFORE affirmative grant.

### 3.2 Backend reader and transaction-bound signature

`read_assessment_v1(payload text, signature text)` returns JSONB. This is a server-only contract; the following pseudocode describes the deployed SQL, not a ready-to-run backend integration. No credentials or secret are supplied.

1. Verify Supabase user token; derive `sub` only from the verified user. Obtain the selected `assessmentSessionId` and matching `reportId` through an approved discovery/selection flow (not yet implemented). The database rechecks ownership and consent even if client input is manipulated.
2. Open a transaction using a connection authenticated directly as `chatbot_app` (`session_user` must equal that role, not merely `SET ROLE`). Use one pinned connection/transaction throughout. This transaction cannot be read-only because successful reads append audit rows.
3. Fetch transaction context on that same connection:
   ```sql
   SELECT pg_backend_pid()::text AS pid,
          pg_current_xact_id()::text AS tx,
          floor(extract(epoch FROM clock_timestamp()))::bigint::text AS now_epoch;
   ```
4. Build a JSON object exactly with the following claims. `iat` and `exp` are epoch seconds, `exp - iat` must be 1–30, and `iat <= database time < exp`. Preserve `pid` and `tx` as strings to avoid integer precision loss. Choose a short TTL (e.g., 20 seconds, example only).
   ```json
   {
     "aud": "wellbeing-chatbot-hosted-bofoowyzlnfhwcstlmgp-v1",
     "purpose": "PERSONAL_WELLBEING_SUPPORT",
     "scope": "ASSESSMENT_RESULT_V1",
     "recipient": "WELLBEING_CHATBOT_BACKEND",
     "sub": "VERIFIED_AUTH_UUID",
     "assessmentSessionId": "SELECTED_SESSION_UUID",
     "reportId": "MATCHING_REPORT_UUID",
     "pid": "DATABASE_BACKEND_PID",
     "tx": "DATABASE_TRANSACTION_ID",
     "iat": 1796194800,
     "exp": 1796194820
   }
   ```
   The numbers above are illustrative, never hardcode them. Serialize once to UTF-8 JSON text, at most 2048 bytes. Sign those exact bytes using HMAC-SHA256 with a dedicated 32-byte raw binary secret, provisioned only after approval. Encode the digest as 64 lowercase hexadecimal characters. Do not sign a reserialized string or the hex representation of the key instead of its raw bytes.
5. Use a parameterized query (driver placeholder syntax may vary):
   ```sql
   SELECT wb_chatbot.read_assessment_v1($1::text, $2::text) AS result;
   ```
   Pass the exact serialized text and lowercase hex signature. Validate the returned V1 object. Commit the transaction successfully **before** using or disclosing the result to the chatbot/LLM. A rollback or failed commit must discard the result. Do not hold the transaction open during inference. For each new read/retry create a fresh transaction and signature. The claims prevent cross-transaction replay; they are not a one-time nonce within a transaction.
6. SQLSTATE `42501` with `CHATBOT_ACCESS_DENIED` means access was denied (e.g., disabled policy, missing key, invalid claim, absent/expired/revoked consent). Return a generic unavailable message and provide generic support without scores. Never retry using owner credentials or cached scores. Treat other DB/validation/commit failures as unavailable. Do not log payload, signature, tokens, user IDs or scores in operational logs.

## 4. Data contract

See the synthetic example `CHATBOT-HOSTED-HANDOVER-EXAMPLE-V1.json`. The schema version is the string `"1"`. Returned fields: `subjectUserId`, `assessmentSessionId`, `completedAt` (UTC ISO timestamp), DASS-21 depression/anxiety/stress score and category, WEMWBS total score, `report.reportId` and `report.status` (`PENDING` or `GENERATED`). DASS scores are doubled already (even values 0–42); WEMWBS total 14–70. No diagnostic category for WEMWBS. Do not recalculate with an LLM or infer a diagnosis. The backend may minimize data further before inference: internal identifiers and report metadata need not be sent to an LLM. Raw answers, PDF, storage keys, name, NIM/NIP, email, phone and psychologist notes are not in the payload. PENDING PDF does not prevent use of a valid completed score.

## 5. Joint decisions required before activation

| Decision | Owner / expected response |
|---|---|
| Backend implementation and trusted signer | Mobile lead: language/framework, session verification, pinned transactions, credential custody, key rotation/revocation, and test evidence. No keys sent in this document. |
| Session/report discovery | Both leads: choose user-selected result or latest consented result; a narrow verified discovery gateway may be needed. Current reader requires both IDs and has no discovery interface. Do not grant direct SELECT as a workaround. |
| Consent and approved notice | Data owner + both leads: purpose, recipient, approved fields, duration, expiry, explicit notice version and independent withdrawal. Fixture durations are not approved policy. |
| LLM, caching and retention | Data owner + mobile lead: provider, processing location, data minimization, no unauthorized training, logs, retention/deletion/export of messages and derived data. Revocation prevents new reads, does not delete previous disclosures. |
| Release stop/restart | Website + DB owner: keep revoke/status accessible, stop new reads/grants, address in-flight requests and existing grants on re-enable. Current policy check is not a hard cancellation of an in-flight read and disabling policy does not invalidate stored unexpired grants. |
| Restore and acceptance | DB owner: recoverable backup/restore evidence, concurrency tests in isolated PostgreSQL, real-auth and actual runtime connection acceptance using authorized synthetic accounts. |
| Instrument publication | Website/data owner: approved DASS/WEMWBS presentation, publish question set and activate academic period only when authorized. |

The installed `release_policy` schema requires singleton=true, enabled flag, positive `consent_duration_seconds`, and nonempty `approval_reference`. `signer_key` requires singleton=true and exactly 32 secret bytes. Neither is populated. Do not insert either, enable the website sharing flag or expose new schemas via Data API before sign-off. A policy reference is evidence metadata, not authorization by itself. Key provisioning must use a separately reviewed secret-management procedure.

## 6. Acceptance checklist

- Same canonical confirmed Supabase identity in mobile and website; invalid/expired token rejected by backend.
- Direct SQL reads of clinical tables and secret denied; function grants and role memberships unchanged.
- A valid synthetic completed assessment with explicitly granted consent produces the V1 object and an `ACCESSED` audit after commit.
- Cross-user target, forged signature, wrong transaction, revoked/expired consent, incomplete assessment and inactive account denied. Audit write failure/commit failure gives no result to LLM.
- Concurrent grant/revoke/read and emergency release suspension reviewed; old grants cannot unexpectedly resume contrary to approved policy.
- Browser consent UI shows duration and relevant privacy notice; withdrawal still works during pause, stale revoke safe, no cache reuse, no raw error leaks.
- ID discovery scope agreed, consumer validation tests passed, key rotation and operational recovery rehearsed.
- Joint acceptance documented by both leads and institutional data owner. Only then plan controlled activation.

## 7. Handover message (draft)

Gateway database WellBeing Hub sudah terpasang di Supabase dalam kondisi dormant. Integrasi tetap shared PostgreSQL dan Supabase Auth, tanpa API handoff dari website. Mohon review kontrak `read_assessment_v1` dan format hasil V1. Kita perlu menyepakati stack backend, verifikasi token, cara memilih/mendapatkan sessionId dan reportId tanpa direct SELECT, serta consent, retensi dan pemrosesan LLM. Jangan aktifkan sharing atau meminta key sebelum prosedur dan persetujuan disepakati. Pengujian awal menggunakan data sintetis; integrasi backend aktual masih perlu diuji bersama.

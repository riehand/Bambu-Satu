> **SUPERSEDED - 10 December 2026:**
> Historical procedure. Do not execute its provisioning
> or activation commands against the current hosted database.
> Current specification:
> [CHATBOT-INTEGRATION-CURRENT.md](CHATBOT-INTEGRATION-CURRENT.md).

# Phase 8A.2 - Controlled Chatbot Provisioning

**PHASE 8A.2 READY FOR MANUAL PROVISIONING** (tooling preparation, not hosted activation).

## Confirmed inputs and decisions

Owner reports successful PostgreSQL 17.11 operator preflight with ROLLBACK: both runtime LOGIN roles, internal NOLOGIN roles, reviewed gateway hashes/ACL/RLS, empty signer_key/release_policy, published v1.0-id with 21+14 items and 4+5 options, approval metadata and immutability triggers. This phase does not rerun that hosted preflight. Metadata is not the original licence or institutional approval document.

Owner decision: exactly **7776000 seconds (90 days)**; explicit assessment choice; individual-assessment consent; older reports only if explicitly selected with active consent; no automatic fallback; no permanent backend score copies; OpenAI API server-side; visual reports stay on website. Actual approval reference, disclosure wording and provider-project retention configuration are still operator inputs, not fabricated defaults.

## Delivered code

- `scripts/invoke-chatbot-provision.ps1`: ordinary Windows PowerShell entry point; default preflight; hidden credential prompts, JSON through private stdin, no credential CLI arguments or .env loading.
- `scripts/chatbot-provision-core.mjs`: fixed project, PG17/role/hash/ACL/RLS/period/config guards; explicit authorization and recovery evidence; no credential rotation after failed existing-login verification; no automatic retry.
- `scripts/chatbot-provision.mjs`: verified TLS using existing Supabase public CA, bounded single connection, read-only default, serialized dormant insert, parameter-bound key/policy, explicit optional chatbot password provisioning, separate post-COMMIT verification and chatbot login.
- `scripts/chatbot-private-store.ps1`: Windows DPAPI current-user encryption, private DACL (current user and SYSTEM), ancestor reparse-point rejection, fsync and atomic new-file rename; seals **before mutation**, never plaintext file.
- `deployment/hosted/chatbot-policy-baseline.json`: local PostgreSQL policy metadata baseline; 20 policy source definitions compared equal between Stage10C fixture and installed Stage10D source. Runner rejects expression drift, including extra relevant PUBLIC/authority policies; formatting drift requires review rather than automatic relaxation.
- `deployment/hosted/chatbot-approved-notice.template.json`: correct version and 7776000, empty required text fields deliberately invalid until owner fills approved values.
- Consent notice schema now requires exactly 7776000. Runner prepares context=false in the sealed package and no enablement command; no .env or actual hosted/backend settings changed. Actual consumer configuration remains to be verified.
- Results consent panel offers explicit reference copying only for active consent with sharing/notice available, rechecks STATUS first, sends no score to clipboard. `explicit-selection.ts` defines strict `WB1:<assessmentSessionId>:<reportId>` parsing; no latest/default fallback. Existing result page ownership and completed-score checks remain intact.

## Minimal selection interface - no new gateway needed for this flow

Participant opens their chosen website report, grants approved consent, then clicks **Salin referensi asesmen ini untuk chatbot**. The reference contains only two UUIDs, no Auth UUID, name, score, category, PDF or credential. The surrounding owned report provides completion-time display. Clipboard receives it only after a fresh active-consent STATUS response. It is a selection hint, never a bearer permission. Clipboard contents from an earlier copy cannot be recalled after revoke; backend authorization is mandatory on each use.

Mobile lead must implement an explicit paste/selection control, display the user's selected choice and store at most the opaque pair if necessary (never scores). FastAPI derives participant identity from the verified token, passes the **same pair** to `read_assessment_v1`, and fails to generic support if denied. Never call latest on failure, blank selection, expired/revoked grant, missing report or malformed reference. Never substitute an older pair automatically. A modified or cross-owner pair is denied at retrieval by the existing gateway.

This is the smallest supported manual selection workflow; an automatic in-mobile report-list picker is **not implemented**. If the mobile team requires it, a narrowly scoped metadata discovery gateway needs a separately reviewed additive patch. No new SQL is necessary or executed for manual explicit reference selection. Mobile acceptance remains pending actual consumer implementation; clipboard tests are not mobile E2E proof.

## Owner commands (repository root, ordinary PowerShell)

Default, read-only only:

```powershell
powershell.exe -NoProfile -File .\scripts\invoke-chatbot-provision.ps1
```

Enter the operator session-pooler or direct connection URL in the hidden prompt. Only project `bofoowyzlnfhwcstlmgp`, database postgres, postgres operator, port 5432 are accepted. Pooler is the existing `aws-0-ap-south-1.pooler.supabase.com`; direct is `db.bofoowyzlnfhwcstlmgp.supabase.co`. TLS certificate checking is mandatory regardless of URL flags. Unknown connection options/sslmode=disable are rejected. No password is printed or saved in repository.

After review, current verified recovery evidence, actual approval reference and explicit operator authorization, using an **existing valid chatbot credential**:

```powershell
powershell.exe -NoProfile -File .\scripts\invoke-chatbot-provision.ps1 -Mode provision
```

The runner requires typing `PROVISION DORMANT bofoowyzlnfhwcstlmgp`, actual approval/recovery references, `VERIFIED`, website origin, then existing chatbot_app URL privately. Existing login failure stops before key generation/mutation; it does not authorize password rotation.

**Only if the approved secret store has no valid existing chatbot credential**, with owner approval for password provisioning:

```powershell
powershell.exe -NoProfile -File .\scripts\invoke-chatbot-provision.ps1 -Mode provision -ProvisionPasswordIfMissing
```

Also type `NO EXISTING CREDENTIAL` at the prompt. Password is generated privately, restricted to chatbot_app, stored with the encrypted handover package, and changed in the same transaction as dormant key/policy inserts. website_runtime is never rotated. LOGIN status alone does not establish password availability.

Do not execute the Node entry point by pasting secret JSON into the terminal. Do not use Start-Transcript, command tracing, terminal recording or environment dump tools during secret handling.

## Runner safety and result interpretation

Preflight verifies PG17, expected role flags, runtime effective memberships, gateway fingerprints/owners/config, EXECUTE permissions (including PUBLIC), RLS/direct clinical denial, audit INSERT authority, schema access, 20 exact policies, empty configuration and unchanged shared period. It reads metadata/config counts only, never user results. Missing objects or extra permissions fail closed. It does not grant operator privileges or apply migrations.

Provisioning acquires table locks, rechecks all guards, inserts raw 32-byte key via bind, inserts enabled=false 90-day policy with real reference, and commits. No overwrite/upsert. Before binding secrets it requires transaction-local log settings that suppress statement/error parameter values; password DDL additionally refuses active pgaudit statement logging. It never changes global logging or grants logging-setting privileges. If operator cannot set these parameters, STOP; use a separately reviewed secret provisioning path rather than bypassing logging controls. Platform-side external tracing/secret capture must be reviewed by the owner; application log redaction alone cannot certify provider infrastructure.

- `PREFLIGHT_PASS`: no keys generated, no secret package, no mutation.
- `DORMANT_COMMITTED_VERIFIED`: commit acknowledged, fresh transaction matches inserted key/policy, period/security guards pass, chatbot login works. Policy still false. This status has **not** been observed hosted in this phase.
- `COMMIT_UNKNOWN_STOP`: failed/uncertain transaction result, including a safe rollback. Preserve package, **do not retry**. Operator examines session/transaction state and metadata, then compares the pending key privately to persisted singleton without returning key bytes. Empty rows alone are not proof while the original transaction may still be active. No automatic destructive rollback.
- `COMMITTED_VERIFICATION_BLOCKED`: COMMIT acknowledged but postcheck/login failed; preserve package, stop, inspect exact privilege/network cause privately. No enablement or rotation retry.

A failed preflight must not change anything. A post-preflight race is rechecked inside the locked transaction. This is not a distributed secret-store transaction: the sealed package is deliberately durable before DB COMMIT, with a pending label until verified; operator reconciles it on failure. No key is regenerated to guess whether a previous commit succeeded.

## Secret-store transfer and cleanup

Temporary encrypted packages live only in `%LOCALAPPDATA%\WellBeingHub-ChatbotProvisioning\pending-*.dpapi`, readable by the creating Windows user/SYSTEM. They contain the chatbot URL, 64-character lowercase hex key (32 decoded bytes), context=false and website URL; no operator URL. The private folder/DPAPI must work before any mutation. Secure strings/JS buffers still exist transiently in process memory; this is not a memory-forensics protection claim.

Do not send DPAPI files to the mobile developer: another Windows account cannot decrypt them. The owner must use an approved secret-manager import process under the creating account: decrypt in memory, set FastAPI secrets through that manager's private API/UI, verify server access and then delete the corresponding DPAPI file with `Remove-Item -LiteralPath <exact encrypted file>`. Never print decoded JSON, copy it into chat, put it in repository/.env shared with developers, or export a plaintext intermediate file. If no approved secret manager/transfer channel exists, **secure transfer is blocked**; keep the encrypted file until one is available. Do not delete the only key copy before successful transfer and reconciliation. Deletion is not a claim of forensic erasure from backups.

## Validation executed

- 14 runner/selection/notice unit tests PASS: safe default, authorization/recovery/target rejection, existing-config/ACL drift, invalid existing credential, key length, sealing failure, success ordering, actual CLI error redaction, commit uncertainty, postcheck failure, explicit choice/no fallback and 90-day notice.
- 7 affected consent runtime tests PASS.
- 6 Stage10C SQL fixture tests PASS including new runner metadata-query compatibility and actual rollback in isolated PGlite. Fixture expanded with empty synthetic assessment_answers and academic-period tables; initial missing-table failure was corrected in fixture, not hosted.
- 6 browser consent tests PASS including fresh-status selection copy and revoke denial. No hosted grants/mutations.
- Windows PowerShell parser PASS; DACL + DPAPI round-trip SelfTest PASS with NONSECRET synthetic payload, test file removed. No existing token read.
- TypeScript, targeted ESLint, Node syntax and diff-check PASS.

These do not prove hosted provisioning privileges, actual secret-store transfer, PostgreSQL network COMMIT recovery or FastAPI/OpenAI execution. No hosted SQL was run in Phase 8A.2. Full Phase1-7 regression not repeated.

## Remaining owner/mobile actions

1. Supply actual approval reference, approved notice wording and verified recovery evidence; fill template privately, preserving duration 7776000. Metadata and owner-reported approval are not invented documentary evidence.
2. Execute runner preflight then separately authorize dormant provisioning. Review any drift/log-setting privilege failure rather than relaxing checks.
3. Import only chatbot secrets into the approved backend store; provide actual consumer evidence and implement the explicit-selection control.
4. Record actual OpenAI project retention/training settings and approved provider scope. No external assessment transmission during provisioning.
5. Review the separate controlled activation checklist below; no flags or policy enabled by this runner.

Recommended commit (not executed): `feat(chatbot): prepare dormant provisioning and explicit assessment selection`

## Preparing the exact website notice (no activation)

Copy the empty template outside Git, then edit it with the actual approved text (do not replace blanks with guesses):

```powershell
$noticePath = Join-Path $env:LOCALAPPDATA 'WellBeingHub-ChatbotProvisioning\approved-notice.json'
if (Test-Path -LiteralPath $noticePath) { throw "Existing notice: review it instead of overwriting" }
Copy-Item -LiteralPath .\deployment\hosted\chatbot-approved-notice.template.json -Destination $noticePath
notepad.exe $noticePath
```

Run only after the private directory exists; do not overwrite an existing approved notice. Preserve policyVersion `chatbot-assessment-sharing-v1` and durationSeconds `7776000`; owner fills approvalReference, recipient, processingScope, retention, withdrawal. Compare the reference/duration with provisioned DB policy before any enablement. The application schema rejects blanks or wrong duration.

In the existing development terminal (restart its dev process normally; do not start a second server):

```powershell
$env:WELLBEING_CHATBOT_APPROVED_NOTICE_JSON = Get-Content -LiteralPath $noticePath -Raw
$env:WELLBEING_CHATBOT_SHARING_ENABLED = 'false'
npm.cmd run dev
```

Do not print the configuration or rename it to NEXT_PUBLIC. Disclosure text will intentionally be rendered to its audience; this environment variable must never contain credentials. `http://localhost:3000` works for a browser on the developer computer, not as a mobile-device website origin. Mobile acceptance needs an approved reachable HTTPS website origin; deployment is not included in this phase.

---

## Diagnostic Hotfix (Phase 8A.2 Runner)

### 1. Root Cause & Remaining Uncertainty
- **Previous generic message (`PROVISIONING_STOPPED_NO_SECRET_DETAILS`)**: The earlier wrapper/runner lacked stage- and code-level sanitization, so any preflight failure emitted an undifferentiated message that looked like an uncertain provisioning commit.
- **Confirmed runner defects in the current working tree**:
  1. `scripts/invoke-chatbot-provision.ps1` wrote JSON to `$process.StandardInput.Write(...)` using the Windows PowerShell 5.1 default console encoding (not guaranteed UTF-8 no-BOM), did not pin UTF-8 on `StandardOutputEncoding`/`StandardErrorEncoding`, and collapsed `INVALID_CHILD_OUTPUT`, child timeout, and `NODE_START` failures into `POWERSHELL_WRAPPER_FAILURE`.
  2. `scripts/chatbot-provision.mjs` concatenated `process.stdin` chunks as strings (`raw += chunk`) without stripping a leading UTF-8 BOM, and used `connect_timeout: 10` (tighter than the 25–30s used by other hosted scripts).
  3. `scripts/chatbot-provision-core.mjs` rejected `postgres://` URI schemes (accepting only `postgresql:`).
  4. `scripts/chatbot-provision-diagnostics.mjs` did not inspect `error.cause.code` or map `3F000`/`42704` (`REQUIRED_OBJECT_MISSING`) and `CONNECTION_CLOSED`/`CONNECTION_ENDED` (`CONNECTION_RESET`).
- **Remaining uncertainty**: Because no hosted connection was attempted from this environment, if the original hosted preflight also encountered a network, TLS, or credential issue, the exact hosted cause will be reported safely by the updated runner on the owner's next preflight run.

### 2. Files Modified
- `scripts/invoke-chatbot-provision.ps1`
- `scripts/chatbot-provision.mjs`
- `scripts/chatbot-provision-core.mjs`
- `scripts/chatbot-provision-diagnostics.mjs`
- `tests/chatbot-provision-diagnostics.test.ts`
- `tests/chatbot-provision-runner.test.ts`
- `docs/PHASE8A2-CHATBOT-PROVISIONING.md`

### 3. Safe Diagnostic Codes
All failure outputs remain strictly allowlisted (never printing URLs, passwords, keys, driver messages, or stacks), distinguishing:
- Wrapper/Input: `INPUT_INVALID`, `NODE_START_FAILED`, `CHILD_OUTPUT_INVALID`, `CHILD_PROCESS_TIMEOUT`, `POWERSHELL_WRAPPER_FAILURE`
- URL/Target: `URL_INVALID`, `URL_ENCODING_INVALID`, `PROJECT_ENDPOINT_MISMATCH`, `DATABASE_ROLE_MISMATCH`, `DATABASE_PORT_MISMATCH`, `URL_OPTIONS_REJECTED`
- TLS/Network/Auth: `TLS_CA_UNAVAILABLE`, `TLS_CERTIFICATE_FAILED`, `DATABASE_AUTHENTICATION_FAILED`, `CONNECTION_TIMEOUT`, `DNS_LOOKUP_FAILED`, `CONNECTION_REFUSED`, `CONNECTION_RESET`, `STATEMENT_TIMEOUT`, `LOCK_TIMEOUT`
- Database/Guard Drift: `POSTGRES_VERSION_MISMATCH`, `OPERATOR_IDENTITY_MISMATCH`, `OPERATOR_PRIVILEGE_DENIED`, `REQUIRED_OBJECT_MISSING`, `REQUIRED_FUNCTION_MISSING`, `GATEWAY_OVERLOAD_DRIFT`, `GATEWAY_DRIFT`, `ROLE_DRIFT`, `RUNTIME_MEMBERSHIP_DRIFT`, `EXECUTE_ACL_DRIFT`, `TABLE_ACL_RLS_DRIFT`, `AUTHORITY_ACL_DRIFT`, `RLS_POLICY_BASELINE_MISMATCH`, `SCHEMA_DRIFT`, `PERIOD_DRIFT`, `EXISTING_CONFIGURATION`
- Preflight failures always emit `status: "PREFLIGHT_FAILED"` and `mutated: false` (never `COMMIT_UNKNOWN_STOP`).

### 4. Preserved Security Boundaries
- Default execution remains `preflight` (`READ ONLY`), generating no passwords/keys, creating no DPAPI packages, and performing no database mutations.
- TLS certificate verification (`rejectUnauthorized: true` with `deployment/hosted/supabase-prod-ca-2021.crt`) and URL option allowlisting remain enforced.
- All role, ACL, gateway hash, RLS policy baseline, and academic period guards remain fail-closed.

### 5. Next PowerShell Command for Owner
Run the read-only preflight from the repository root:

```powershell
powershell.exe -NoProfile -File .\scripts\invoke-chatbot-provision.ps1
```

---

## RLS Policy Baseline Mismatch Diagnostics (Phase 8A.2)

### 1. Investigation Findings
- **Confirmed schema-type divergence in baseline generation**: `deployment/hosted/chatbot-policy-baseline.json` was generated from the local PGlite Stage 10C fixture (`tests/chatbot-hosted-candidate-stage10c.test.ts`), where `public.users.role` is declared as `text`. Consequently, `wb_chatbot_reader_user_read` and `wb_chatbot_reader_user_lock` recorded `(role = 'PARTICIPANT'::text)` in the baseline JSON, whereas hosted PostgreSQL 17.11 uses the Prisma `public."Role"` enum type.
- **Potential additional hosted policies**: The runner snapshot query (`scripts/chatbot-provision-core.mjs`) also selects policies on `public.users`, `public.assessment_sessions`, `public.assessment_scores`, and `public.reports` where `roles && ARRAY['public','wb_chatbot_reader','wb_chatbot_writer']::name[]`. Any hosted `{public}` policy on those tables not present in the 20-policy Stage 10C baseline will also trigger `RLS_POLICY_BASELINE_MISMATCH`.
- **Fail-closed approach**: Rather than guessing or blindly regenerating `chatbot-policy-baseline.json`, safe metadata-only policy diff diagnostics were added first so the exact hosted diff can be inspected and classified.

### 2. Files Modified
- `scripts/chatbot-provision-core.mjs`: Added `diffPolicies()` distinguishing `POLICY_SET_MISMATCH`, `ROLE_MISMATCH`, `COMMAND_MISMATCH`, `PERMISSIVE_MISMATCH`, `USING_EXPRESSION_MISMATCH`, `WITH_CHECK_EXPRESSION_MISMATCH`, and `POLICY_ORDERING_MISMATCH` with truncated SHA-256 hashes only.
- `scripts/chatbot-provision-diagnostics.mjs`: Added `sanitizePolicyDiff()` to attach metadata-only `policyDiff` on `RLS_POLICY_BASELINE_MISMATCH` without exposing expressions, credentials, or clinical data.
- `scripts/invoke-chatbot-provision.ps1`: Preserved sanitized `policyDiff` on `PREFLIGHT_FAILED` (`RLS_POLICY_BASELINE_MISMATCH`) in `Write-SafeResult`.
- `tests/chatbot-provision-diagnostics.test.ts`: Added unit tests for ordering, missing, unexpected `{public}`, role, command, permissive, `USING`, `WITH CHECK`, and redaction.
- `docs/PHASE8A2-CHATBOT-PROVISIONING.md`: Documented findings and next owner commands.

### 3. Security Boundaries Preserved
- Baseline comparison remains strictly fail-closed (`badPolicies` still fails preflight with `mutated: false`).
- No policy expressions, credentials, URLs, keys, or clinical data are emitted in `policyDiff` (only schema, table, policy name, mismatch kind/category, and 12-char SHA-256 metadata hashes).
- No hosted database, RLS, grant, role, or academic period changes were made.

### 4. Exact Next Owner Commands (Read-Only Only)
Run the preflight wrapper again to obtain the sanitized `policyDiff`:

```powershell
powershell.exe -NoProfile -File .\scripts\invoke-chatbot-provision.ps1
```

If exact hosted policy definitions are needed to classify the diff, run this single `READ ONLY` query via your verified `psql` operator connection:

```sql
BEGIN READ ONLY;
SELECT schemaname, tablename, policyname, permissive, roles::text AS roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'wb_chatbot'
   OR (schemaname = 'public' AND (
         policyname LIKE 'wb_chatbot_%'
      OR (tablename IN ('users', 'assessment_sessions', 'assessment_scores', 'reports')
          AND roles && ARRAY['public', 'wb_chatbot_reader', 'wb_chatbot_writer']::name[])
   ))
ORDER BY schemaname, tablename, policyname;
ROLLBACK;
```

---

## Final RLS Baseline Correction (Phase 8A.2)

### 1. Confirmed Mismatch Cause
- Hosted preflight diagnostics confirmed `missingCount: 0`, `unexpectedCount: 0`, `orderingMismatch: false`, and `changedCount: 2` (`wb_chatbot_reader_user_lock` and `wb_chatbot_reader_user_read` `qual` only).
- The hosted PostgreSQL 17.11 schema defines `public.users.role` using the Prisma enum `public."Role"` (`PARTICIPANT`, `PSYCHOLOGIST`, `SUPERADMIN`), so PostgreSQL compiles `(role = 'PARTICIPANT'::"Role")` (`58f9611c98b3`), whereas the local Stage 10C PGlite fixture had declared `role text NOT NULL`, producing `(role = 'PARTICIPANT'::text)` (`26f1c985aa9f`).

### 2. Schema-Faithful Fixture & Baseline Changes
- `tests/chatbot-hosted-candidate-stage10c.test.ts`: Added `CREATE TYPE public."Role" AS ENUM ('PARTICIPANT', 'PSYCHOLOGIST', 'SUPERADMIN');` and changed `public.users.role` to `public."Role" NOT NULL`.
- `deployment/hosted/chatbot-policy-baseline.json`: Updated only the `qual` field of `wb_chatbot_reader_user_lock` and `wb_chatbot_reader_user_read` from `'PARTICIPANT'::text` (`26f1c985aa9f`) to `'PARTICIPANT'::"Role"` (`58f9611c98b3`). All 18 other policy entries and all other fields remain unchanged.
- `tests/chatbot-provision-diagnostics.test.ts`: Added an explicit regression test confirming `'PARTICIPANT'::"Role"` (`58f9611c98b3`) passes while `'PARTICIPANT'::text` (`26f1c985aa9f`) and weakened expressions fail closed.

### 3. Security Boundaries Preserved
- No generic cast-stripping or expression normalization was added to `diffPolicies()` / `policiesMatch()`.
- Missing policies, unexpected policies, broadened `USING`, altered `WITH CHECK`, role drift, command drift, and permissive/restrictive changes remain strictly fail-closed.
- No hosted database mutations, privilege changes, key/password generation, or feature activations were performed.

### 4. Exact Next PowerShell Command for the Owner
Run the read-only hosted preflight from the repository root:

```powershell
powershell.exe -NoProfile -File .\scripts\invoke-chatbot-provision.ps1
```

> **SUPERSEDED - 10 December 2026:**
> Historical procedure. Do not execute its provisioning
> or activation commands against the current hosted database.
> Current specification:
> [CHATBOT-INTEGRATION-CURRENT.md](CHATBOT-INTEGRATION-CURRENT.md).

# Controlled activation - separate owner approval required

Preparation only. Neither runner nor Phase 8A.2 executes this procedure. Do not enable policy/flags merely because dormant provisioning succeeded.

## Entry evidence

- Actual project bofoowyzlnfhwcstlmgp verified, recovery evidence current, dormant provisioning COMMITTED and separately verified. No drift in owner-reviewed gateway/RLS/ACL.
- Exactly one 32-byte key, exactly one disabled policy, duration 7776000, actual approval reference. Verify metadata/length only; never output key.
- Website notice JSON valid against consent-contract.ts, exact policyVersion chatbot-assessment-sharing-v1, 7776000 seconds, reference matches database, all recipient/processing/retention/withdrawal wording signed off. No blank/template words. Owner decision is OpenAI API; actual project data controls documented, no assumed ZDR.
- Existing website_runtime and dedicated chatbot_app credentials tested without unnecessary rotation. Backend key imported through approved secret store; no local temporary package is the only remaining copy.
- FastAPI **actual code and tests**, mobile explicit-selection control, exact-pair retrieval/no fallback, confirmed identity, commit-before-inference, context minimization and no persistent score history reviewed. Installed latest gateway is not part of consumer flow.
- Legitimate approved synthetic account/report; no instrument reseed, synthetic clinical records or shared period changes. Original instrument approval/licence reviewed independently of publication metadata.
- Named owner authorization, operator, both teams, window start/end and stop contact. Release policy is global: it is not an account allowlist. If isolation from real participants cannot be assured during acceptance, do not enable; obtain an approved deployment/access restriction plan first, not a false synthetic-only claim.

## Reviewed sequence (manual, no automatic retries)

1. Keep backend context=false and website sharing=false. Stage exact approved notice in server-side configuration. Leave STATUS/REVOKE routes functional.
2. Operator starts bounded transaction (lock_timeout 3s, statement_timeout 15s). Re-read expected singleton/reference/duration with row lock. Parameterized update: `UPDATE wb_chatbot.release_policy SET enabled=true WHERE singleton AND NOT enabled AND consent_duration_seconds=7776000 AND approval_reference=$1 RETURNING enabled`. Require exactly one row and successful COMMIT. Bind actual reference from verified notice; no key/password anywhere in SQL. Zero/multiple/timeout/uncertain commit => stop and reconcile, never blindly retry.
3. Verify committed enabled=true on fresh connection. Then enable backend context for coordinated acceptance, followed by website sharing. Both teams confirm actual deployed configuration, not just local environment files. This is an explicit manual enablement action outside dormant provisioning authorization.
4. Run joint synthetic scenario: choose website report, consent90days, copy selected pair, same-identity mobile request, validated read_assessment_v1 with committed audit, no raw scores in mobile. Revoke then request same pair: denied/generic without fallback. To use an older valid report user must explicitly select it.
5. Verify external OpenAI processing only if separately approved; database/context retrieval acceptance can run without provider transmission. Do not send clinical context to test an unverified retention setting.
6. At agreed window end or first failure, disable via the emergency sequence below unless explicit continued operation approved. Preserve audit/grants; document exact observed result, not only HTTP200.

## Emergency disable and verification

1. Operator executes bounded transaction: `UPDATE wb_chatbot.release_policy SET enabled=false WHERE singleton RETURNING enabled`; exactly one row expected. COMMIT then verify fresh `SELECT enabled FROM wb_chatbot.release_policy WHERE singleton` is false. Handle unknown COMMIT as unknown until reconciled.
2. Backend context=false, website sharing=false; backend must discard cached/in-flight unused assessment context and use generic support. Do not remove STATUS/REVOKE panel or routes.
3. Authorized synthetic checks: new read_assessment_v1 rejected; new GRANT rejected; STATUS still readable; REVOKE existing exact grant works and remains revoked after restart. No deletion of audit/history or broad grants.
4. Already committed retrievals/inference cannot be retroactively undone. Per-request consent reduces future use but is not hard cancellation of all in-flight work. Evaluate downstream/history retention per approved policy.
5. Before restart, obtain approval considering unexpired existing grants; disabling policy does not revoke them. Do not rotate keys, change policies, restore shared backup or erase history automatically.

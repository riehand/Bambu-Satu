> **Update 6 Desember 2026 ? Phase 8A.1:** bagian historis di bawah bukan status aktivasi terkini. Restricted metadata mengonfirmasi manage/read/latest gateway installed dengan body hash sesuai Stage 10D/10F. Tidak perlu replay. Website kini memisahkan grant gate dari status/revoke dan tetap memasang panel saat suspension. Approval notice wajib untuk grant; key/policy contents belum diverifikasi operator. FastAPI actual consumer dan keputusan fallback latest belum terkonfirmasi. Lihat [hasil terkini](PHASE8A-CHATBOT-INTEGRATION.md) dan [runbook](CHATBOT-ACTIVATION-RUNBOOK.md). Tidak ada release activation pada fase ini.

# Stage 10A — application wiring candidate (disabled)

Stage 7–9 local tests passed on the developer machine. This package is additive. It introduces a server-only consent adapter, a same-origin participant website route, and a connected UI candidate. The website route is **not** a REST handoff to the mobile team; mobile continues using a restricted database gateway. The route is disabled by default and does not use the fixture functions. No production gateway or secrets are installed. No existing results page is modified.

- `consent-runtime.ts` uses the existing signed DAL transaction and participant assertion. It expects the proposed production function `wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)`; that function does not exist yet. No fallback to a privileged client.
- `/api/chatbot/consent`: GET status; POST explicit grant or exact-ID revoke; no caller-supplied subject ID. Reuses appointmentApi authentication, private response headers and same-origin mutation protection. No successful response is assumed by UI until returned by server.
- `chatbot-consent-connected.tsx`: actual HTTP wiring within the website, not mounted; draft notice must be approved and expanded with actual duration, recipient/LLM processing, retention and privacy policy before release. `policyVersion` must match the approved notice and SQL; currently a proposed v1 constant. Do not enable the environment flag now.

## Local checks

Run `npx tsc --noEmit` and `npx eslint src/lib/integrations/chatbot/consent-runtime.ts src/app/api/chatbot/consent/route.ts src/components/participant/chatbot-consent-connected.tsx`. The newly added route should return 404 with CHATBOT_SHARING_DISABLED when the flag is unset. Existing website routes must remain unchanged. No hosted fixture execution.

## Remaining Stage 10 work

1. Obtain institutional approval of DASS/WEMWBS digital presentation, actual consent notice/version, duration, downstream LLM and retention/deletion policy. Revoke prevents subsequent reads; not deletion of copies. Establish backend ownership and verification of Supabase JWT, separate server-only signing key, transaction-bound claims. No credentials in Flutter.
2. Prepare new approved migration with composite FK/constraints, reader/writer roles, restrictive RLS, schema ownership and ACL restoration, separate hosted signer key and approved policy. Do not copy synthetic fixture guard, identity stubs, test key, or one-hour policy into production. Ensure user lock then grant lock; verify real concurrent read/revoke. Hosted function must enforce same policy version on grant and read. Keep runtime EXECUTE withheld until authorized.
3. Verify hosted TLS path and use reviewed operator. Perform preflight, dry run and backups, then apply approved migration. Execute acceptance with real restricted runtimes on approved synthetic data, not participant health data.
4. Review current local results page and mount ChatbotConsentConnected with owned session/report IDs behind server-side chatbotSharingEnabled(). The exact modified page was not included in the review ZIP; don't replace the local page with an old GitHub copy. Only enable after approval and acceptance. Validate browser consent, error state, expiry, revoke, and cross-user denial. Provide chatbot team exact contract and separate server-only credential provisioning through a secure channel.

No claim that hosted integration, UI placement, policy approval or acceptance is complete.

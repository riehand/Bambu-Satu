# Internal completed assessment result reader — stage 3

**Status: source-only prototype / not deployed / no external sharing.**

The website already has a strict V1 assessment-result contract. This patch adds a read-only, server-only helper that selects only the stored completed assessment score and report metadata of the *current authenticated participant*, then transforms them into the V1 contract.

New function: `readMyCompletedAssessmentResultV1(sessionId)` in `src/lib/integrations/chatbot/owned-assessment-reader.ts`.

- Validates session UUID with the existing assessment validator.
- Enters `withApplicationDatabase` and requires `requireApiRole("PARTICIPANT")`; actor ID comes from the verified session.
- Looks up `assessment_sessions` by `id + participant_id + status=COMPLETED` with a minimal Prisma `select` for score/report metadata.
- Returns 404 on missing/not-owned sessions, 409 on missing completed result metadata. Rejects malformed data instead of producing fake scores.
- Uses the existing `projectChatbotAssessmentResultV1` and its strict category/range checks.
- Does **not** load raw answers, contact information, user profile, Storage object paths, PDF bytes or a privileged credential.
- Creates **no HTTP route, GraphQL endpoint, SQL view, migration, Storage grant or public access**. It does **not** check chatbot-sharing consent, therefore must **not** be exposed to the chatbot yet.

## Install without overwriting Antigravity's uncommitted work

Download the ZIP, then from repository root in PowerShell:

```powershell
git status --short
Expand-Archive -LiteralPath "C:\\Users\\hp\\Downloads\\WellBeingHub_Assessment_Reader_Stage3.zip" -DestinationPath "."
git status --short
npx vitest run tests/chatbot-owned-assessment-reader.test.ts tests/chatbot-assessment-result-contract.test.ts tests/report-pdf.test.ts
npx tsc --noEmit
npx eslint src/lib/integrations/chatbot/owned-assessment-reader.ts tests/chatbot-owned-assessment-reader.test.ts
git diff --check
```

All tests mock database/auth; they are not hosted acceptance. If the exact ZIP already exists locally, `Expand-Archive` without `-Force` will stop instead of overwriting files.

## Next steps that still require separate security and institutional approval

1. Both teams agree which results are needed, purpose, latest vs history, retention and explicit revocable chatbot-sharing consent.
2. Design a restricted, trusted read boundary with fresh identity and consent verification on each access. No direct Flutter SQL credentials, no broad RLS policy, and no `service_role`/`postgres` fallback.
3. Obtain approved DASS-21 and WEMWBS content/reference/licensing, activate an appropriate period in a reviewed procedure, and test a real completed assessment.
4. Finish hosted PDF-worker revocation acceptance and run the real PDF generation/download flow.

The current production tables `academic_periods` and `assessment_question_sets` were observed empty. This patch does not fill either or expose a way to bypass publication restrictions.

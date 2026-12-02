# Candidate Assessment Result Contract v1 — WellBeing Hub ↔ Chatbot

**Status: DRAFT / NON-PRODUCTION. No data-sharing approval or permissions are implied.**

This is a versioned JSON payload specification that both Next.js and Flutter can understand. The TypeScript implementation merely validates and projects data from an authoritative completed assessment. No new API, database view, SQL grant, RLS policy or external sharing has been created.

## Existing sources (already implemented)

| Field | WellBeing Hub persisted source |
|---|---|
| `subjectUserId` | `assessment_sessions.participant_id` = canonical `auth.users.id` |
| `assessmentSessionId` | `assessment_sessions.id` |
| `completedAt` | `assessment_sessions.completed_at` |
| `scores.dass21.*` | `assessment_scores` fields (`*_score`, `*_category`) |
| `scores.wemwbs.totalScore` | `assessment_scores.wemwbs_score` |
| `report.reportId` | `reports.id` |
| `report.status` | `reports.status` (`PENDING` or `GENERATED`) |

The consumer must not recalculate scores with an LLM. DASS-21 results are each 0–42 (multiplication by 2 is already applied), and categories are based on the scoring implementation. WEMWBS total is 14–70 with no diagnostic category.

`PENDING` means PDF not ready; it DOES NOT invalidate a completed assessment score. `GENERATED` reports that a verified PDF has been finalized. The payload intentionally does not include a PDF download URL, storage bucket/key, raw answers, NIM/NIP, email, phone number, psychologist notes or a diagnostic recommendation.

## Example

See `docs/CHATBOT-ASSESSMENT-RESULT-EXAMPLE-V1.json`. It contains **synthetic test data**, aligned with the existing PDF unit test. Never treat it as a real participant record.

## How to install in existing repository

Copy the files into the matching paths in `Bambu-Satu` (preserve any existing uncommitted Antigravity changes):

- `src/lib/integrations/chatbot/assessment-result-contract.ts`
- `tests/chatbot-assessment-result-contract.test.ts`
- `docs/CHATBOT-ASSESSMENT-RESULT-CONTRACT-V1.md`
- `docs/CHATBOT-ASSESSMENT-RESULT-EXAMPLE-V1.json`

Run from the repository root in PowerShell:

```powershell
git status --short
npx vitest run tests/chatbot-assessment-result-contract.test.ts tests/report-pdf.test.ts
npx tsc --noEmit
npx eslint src/lib/integrations/chatbot/assessment-result-contract.ts tests/chatbot-assessment-result-contract.test.ts
git diff --stat
```

These tests are local/offline and require existing `node_modules`. None of them writes to hosted Supabase.

## Crucial access boundary

1. The existing assessment-processing consent is **not** consent for sharing with Chatbot.
2. A future reviewer-approved consent must identify purpose, recipient, fields, duration, expiry, and revocation.
3. A **server-side authorization boundary** (or separately reviewed restricted database read mechanism) must verify the current authenticated subject and approved consent **on every retrieval**; never use `service_role` or `postgres` credentials inside Flutter.
4. The contract does **not** grant a Flutter client direct access to `assessment_scores`, `assessment_answers`, `reports`, private Storage, or other participant rows.
5. Both applications share Supabase Auth UUIDs, not identity by email/NIM. A matching UUID alone is insufficient proof of sharing authorization.
6. No new SQL view, function, Data API exposure, database migration, Edge endpoint or hosted mutation should be added without a reviewed plan signed off by both teams and the data owner.
7. The PDF is an independent presentation of the same authoritative scores; Chatbot should consume authorized structured data instead of parsing the PDF.
8. This contract cannot compensate for the **empty `academic_periods` and `assessment_question_sets` tables** seen in hosted production. Real assessment completion still depends on approved period and questionnaire publication.

## Next coordination decisions

Confirm with the Chatbot team: Does the chatbot need only the latest completed assessment or historical results? Are all four scores necessary or can fewer be shared? Where and how will the participant grant and revoke consent? Is the chatbot run through a trusted backend? What retention period is approved?

Until those are answered, this deliverable remains a draft contract, not a production sharing mechanism.

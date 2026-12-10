import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  evaluateAuditedChatbotDisclosureStage6,
  type Stage6DisclosureAdapter,
  type Stage6DisclosureTransaction,
  type Stage6VerifiedContext,
} from "@/lib/integrations/chatbot/disclosure-service-stage6";
import type { ChatbotConsentPersistenceRow } from "@/lib/integrations/chatbot/consent-persistence-mapper";
import type { StoredAssessmentResultSource } from "@/lib/integrations/chatbot/assessment-result-contract";
import {
  CHATBOT_SHARING_POLICY_VERSION,
  CHATBOT_SHARING_PURPOSE,
  CHATBOT_SHARING_RECIPIENT,
  CHATBOT_SHARING_SCOPE,
} from "@/lib/integrations/chatbot/sharing-consent-policy";

// All IDs and scores below are synthetic; no patient records or credentials.
const participant = "00000000-0000-4000-8000-000000000703";
const other = "00000000-0000-4000-8000-000000000704";
const sessionId = "00000000-0000-4000-8000-000000000702";
const reportId = "00000000-0000-4000-8000-000000000701";
const grantId = "00000000-0000-4000-8000-000000000706";
const grantNext = "00000000-0000-4000-8000-000000000707";
const grantedAt = "2026-11-01T00:00:00.000Z";
const expiresAt = "2026-11-08T00:00:00.000Z";
const nowIso = "2026-11-02T13:00:00.000Z";

let db: PGlite;
let context: Stage6VerifiedContext;
let scoreReads: number;
let grantReads: number;
let forceAuditFailure: boolean;

type ResultRow = {
  id: string;
  participant_id: string;
  status: string;
  completed_at: string | Date | null;
  report_id: string;
  report_status: string;
  depression_score: number;
  depression_category: string;
  anxiety_score: number;
  anxiety_category: string;
  stress_score: number;
  stress_category: string;
  wemwbs_score: number;
};

function adapter(): Stage6DisclosureAdapter {
  return {
    // Simulates a trustworthy server-verified context, NOT actual Supabase Auth.
    resolveVerifiedContext: async () => context,
    withTransaction: async work => {
      await db.exec("BEGIN");
      try {
        const tx: Stage6DisclosureTransaction = {
          async findOpenGrantForUpdate(input) {
            grantReads++;
            const { rows } = await db.query<ChatbotConsentPersistenceRow>(`
              SELECT * FROM stage5_chatbot_fixture.grants
              WHERE participant_id=$1 AND assessment_session_id=$2
                AND recipient=$3 AND revoked_at IS NULL AND expired_at IS NULL
              ORDER BY granted_at DESC LIMIT 1 FOR UPDATE`,
            [input.participantId, input.assessmentSessionId, input.recipient]);
            return rows[0] ?? null;
          },
          async findCompletedAssessment(input): Promise<StoredAssessmentResultSource | null> {
            scoreReads++;
            const { rows } = await db.query<ResultRow>(`
              SELECT * FROM stage6_chatbot_fixture.completed_results
              WHERE id=$1 AND participant_id=$2 AND status='COMPLETED'`,
            [input.assessmentSessionId, input.participantId]);
            const row = rows[0];
            if (!row) return null;
            return {
              id: row.id,
              participantId: row.participant_id,
              status: row.status,
              completedAt: row.completed_at === null ? null : new Date(row.completed_at),
              score: {
                depressionScore: row.depression_score,
                depressionCategory: row.depression_category,
                anxietyScore: row.anxiety_score,
                anxietyCategory: row.anxiety_category,
                stressScore: row.stress_score,
                stressCategory: row.stress_category,
                wemwbsScore: row.wemwbs_score,
              },
              report: { id: row.report_id, status: row.report_status },
            };
          },
          async appendAudit(event) {
            if (forceAuditFailure) throw new Error("AUDIT_STORAGE_UNAVAILABLE");
            await db.query(`
              INSERT INTO stage6_chatbot_fixture.disclosure_audit
                (participant_id,assessment_session_id,consent_id,recipient,
                 purpose,decision,reason,occurred_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [event.participantId,event.assessmentSessionId,event.consentId,
              event.recipient,event.purpose,event.decision,event.reason,
              event.occurredAt.toISOString()]);
          },
        };
        const result = await work(tx);
        await db.exec("COMMIT");
        return result;
      } catch (error) {
        await db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

async function seedGrant(id = grantId, start = grantedAt, end = expiresAt) {
  await db.query(`INSERT INTO stage5_chatbot_fixture.grants
      (id,participant_id,assessment_session_id,report_id,recipient,
       purpose,scope,policy_version,granted_at,expires_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id,participant,sessionId,reportId,CHATBOT_SHARING_RECIPIENT,
      CHATBOT_SHARING_PURPOSE,CHATBOT_SHARING_SCOPE,
      CHATBOT_SHARING_POLICY_VERSION,start,end]);
}

async function auditRows() {
  const { rows } = await db.query<{
    participant_id: string;
    consent_id: string | null;
    decision: string;
    reason: string;
  }>(`SELECT participant_id, consent_id, decision, reason
      FROM stage6_chatbot_fixture.disclosure_audit ORDER BY id`);
  return rows;
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/fixtures/chatbot-consent-persistence-stage5.sql", "utf8"));
  await db.exec(readFileSync("tests/fixtures/chatbot-disclosure-stage6.sql", "utf8"));
  await db.query(`INSERT INTO stage6_chatbot_fixture.completed_results
    (id,participant_id,status,completed_at,report_id,report_status,
     depression_score,depression_category,anxiety_score,anxiety_category,
     stress_score,stress_category,wemwbs_score)
    VALUES($1,$2,'COMPLETED',$3,$4,'PENDING',8,'NORMAL',10,'MODERATE',18,'MILD',49)`,
    [sessionId,participant,"2026-10-31T17:00:00.000Z",reportId]);
  await seedGrant();
  context = {
    participantId: participant,
    recipient: CHATBOT_SHARING_RECIPIENT,
    purpose: CHATBOT_SHARING_PURPOSE,
    now: new Date(nowIso),
  };
  scoreReads = 0;
  grantReads = 0;
  forceAuditFailure = false;
});
afterEach(async () => { await db?.close(); });

describe("Stage 6 — audited disclosure using ephemeral PostgreSQL only", () => {
  it("permits the verified participant, current grant and matching completed result", async () => {
    const decision = await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter());
    expect(decision).toMatchObject({
      allowed: true,
      result: {
        subjectUserId: participant,
        assessmentSessionId: sessionId,
        scores: { dass21: { anxiety: { score: 10, category: "MODERATE" } }, wemwbs: { totalScore: 49 } },
        report: { reportId, status: "PENDING" },
      },
    });
    expect(scoreReads).toBe(1);
    expect(await auditRows()).toEqual([{participant_id:participant,consent_id:grantId,decision:"ALLOWED",reason:"ALLOWED"}]);
    expect(JSON.stringify(decision)).not.toMatch(/answers|email|phone|institutional|objectKey|storagePath/i);
  });

  it("denies and audits missing grant WITHOUT reading scores", async () => {
    await db.query("UPDATE stage5_chatbot_fixture.grants SET revoked_at=$2 WHERE id=$1", [grantId,"2026-11-02T12:00:00Z"]);
    const decision = await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter());
    expect(decision).toEqual({allowed:false,code:"DENIED"});
    expect(scoreReads).toBe(0);
    expect(await auditRows()).toEqual([{participant_id:participant,consent_id:null,decision:"DENIED",reason:"NO_ACTIVE_GRANT"}]);
  });

  it("fails closed for a different user and does not touch scores", async () => {
    context.participantId = other;
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect(scoreReads).toBe(0);
    expect((await auditRows())[0]?.participant_id).toBe(other);
  });

  it("denies expired grants at boundary without any score read", async () => {
    context.now = new Date(expiresAt);
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect(scoreReads).toBe(0);
    expect((await auditRows())[0]?.reason).toBe("INVALID_GRANT");
  });

  it("denies a grant not yet in effect without a score read", async () => {
    context.now = new Date("2026-10-31T23:59:59.000Z");
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect(scoreReads).toBe(0);
  });

  it("rejects an unverified or unexpected backend identity before database reads", async () => {
    context.recipient = "FLUTTER_PUBLIC_CLIENT";
    await expect(evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .rejects.toThrow("UNTRUSTED_DISCLOSURE_CONTEXT");
    expect(grantReads).toBe(0);
    expect(scoreReads).toBe(0);
    expect(await auditRows()).toEqual([]);
  });

  it("rejects untrusted purpose and malformed subject before database reads", async () => {
    context.purpose = "MODEL_TRAINING";
    await expect(evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .rejects.toThrow("UNTRUSTED_DISCLOSURE_CONTEXT");
    context.purpose = CHATBOT_SHARING_PURPOSE;
    context.participantId = "not-a-uuid";
    await expect(evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .rejects.toThrow("UNTRUSTED_DISCLOSURE_CONTEXT");
    expect(scoreReads).toBe(0);
  });

  it("does not read grants for malformed session identifiers", async () => {
    await expect(evaluateAuditedChatbotDisclosureStage6("bad-id",adapter()))
      .rejects.toThrow("INVALID_ASSESSMENT_SESSION_ID");
    expect(grantReads).toBe(0);
  });

  it("denies a result whose PDF report differs from consent scope", async () => {
    await db.query("UPDATE stage6_chatbot_fixture.completed_results SET report_id=$2 WHERE id=$1",
      [sessionId,"00000000-0000-4000-8000-000000000709"]);
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect((await auditRows())[0]).toMatchObject({decision:"DENIED",reason:"POLICY_DENIED"});
  });

  it("does not return inconsistent scoring/category metadata", async () => {
    await db.query("UPDATE stage6_chatbot_fixture.completed_results SET depression_category='SEVERE' WHERE id=$1", [sessionId]);
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect((await auditRows())[0]).toMatchObject({decision:"DENIED",reason:"RESULT_UNAVAILABLE"});
  });

  it("denies an incomplete session even when consent still exists", async () => {
    await db.query("UPDATE stage6_chatbot_fixture.completed_results SET status='IN_PROGRESS' WHERE id=$1", [sessionId]);
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect((await auditRows())[0]?.reason).toBe("RESULT_UNAVAILABLE");
  });

  it("fails closed rather than disclosing scores when the audit write fails", async () => {
    forceAuditFailure = true;
    await expect(evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .rejects.toThrow("AUDIT_STORAGE_UNAVAILABLE");
    expect(await auditRows()).toEqual([]);
  });

  it("a subsequent request is denied after revocation, even if previously allowed", async () => {
    expect((await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter())).allowed).toBe(true);
    await db.query("SELECT stage5_chatbot_fixture.test_only_revoke($1::uuid,$2::uuid,$3::timestamptz)",
      [grantId,participant,"2026-11-02T12:00:00.000Z"]);
    expect(await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter()))
      .toEqual({allowed:false,code:"DENIED"});
    expect((await auditRows()).map(r=>r.decision)).toEqual(["ALLOWED","DENIED"]);
  });

  it("can use a new explicit grant after previous grant was revoked", async () => {
    await db.query("SELECT stage5_chatbot_fixture.test_only_revoke($1::uuid,$2::uuid,$3::timestamptz)",
      [grantId,participant,"2026-11-02T12:00:00.000Z"]);
    await seedGrant(grantNext);
    expect((await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter())).allowed).toBe(true);
    expect((await auditRows())[0]?.consent_id).toBe(grantNext);
  });

  it("audit is append-only; public/mobile roles have no SQL read rights", async () => {
    await evaluateAuditedChatbotDisclosureStage6(sessionId, adapter());
    await expect(db.query("DELETE FROM stage6_chatbot_fixture.disclosure_audit")).rejects.toThrow(/STAGE6_AUDIT_APPEND_ONLY/);
    for (const role of ["anon","authenticated","chatbot_mobile"]) {
      const { rows } = await db.query<{ permitted: boolean }>(
        `SELECT has_table_privilege('${role}','stage6_chatbot_fixture.completed_results','SELECT') AS permitted`);
      expect(rows[0]?.permitted).toBe(false);
    }
  });
});

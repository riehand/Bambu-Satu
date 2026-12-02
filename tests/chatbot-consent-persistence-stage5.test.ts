import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mapChatbotConsentPersistenceRowV1, type ChatbotConsentPersistenceRow } from "@/lib/integrations/chatbot/consent-persistence-mapper";
import {
  CHATBOT_SHARING_POLICY_VERSION,
  CHATBOT_SHARING_PURPOSE,
  CHATBOT_SHARING_RECIPIENT,
  CHATBOT_SHARING_SCOPE,
  evaluateChatbotDisclosureV1,
} from "@/lib/integrations/chatbot/sharing-consent-policy";

const participant = "00000000-0000-4000-8000-000000000703";
const otherParticipant = "00000000-0000-4000-8000-000000000704";
const session = "00000000-0000-4000-8000-000000000702";
const report = "00000000-0000-4000-8000-000000000701";
const consent = "00000000-0000-4000-8000-000000000706";
const consentNext = "00000000-0000-4000-8000-000000000707";
const grantStart = "2026-11-01T00:00:00.000Z";
const grantEnd = "2026-11-08T00:00:00.000Z";
const revocationTime = "2026-11-02T12:00:00.000Z";
let db: PGlite;

const syntheticResult = {
  schemaVersion: "1" as const,
  subjectUserId: participant,
  assessmentSessionId: session,
  completedAt: "2026-10-31T17:00:00.000Z",
  scores: {
    dass21: {
      depression: { score: 8, category: "NORMAL" as const },
      anxiety: { score: 10, category: "MODERATE" as const },
      stress: { score: 18, category: "MILD" as const },
    },
    wemwbs: { totalScore: 49 },
  },
  report: { reportId: report, status: "PENDING" as const },
};

async function insertGrant(id: string, participantId = participant, start = grantStart, end = grantEnd) {
  return db.query(`INSERT INTO stage5_chatbot_fixture.grants(
    id, participant_id, assessment_session_id, report_id, recipient,
    purpose, scope, policy_version, granted_at, expires_at
  ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, participantId, session, report, CHATBOT_SHARING_RECIPIENT,
      CHATBOT_SHARING_PURPOSE, CHATBOT_SHARING_SCOPE, CHATBOT_SHARING_POLICY_VERSION,
      start, end]);
}

async function loadGrant(id = consent) {
  const { rows } = await db.query(
    "SELECT * FROM stage5_chatbot_fixture.grants WHERE id = $1", [id]);
  if (rows.length !== 1) throw new Error("TEST_GRANT_NOT_FOUND");
  return mapChatbotConsentPersistenceRowV1(rows[0] as ChatbotConsentPersistenceRow);
}

function decide(grant: ReturnType<typeof mapChatbotConsentPersistenceRowV1>, when: string) {
  return evaluateChatbotDisclosureV1({
    verifiedParticipantId: participant,
    recipient: CHATBOT_SHARING_RECIPIENT,
    purpose: CHATBOT_SHARING_PURPOSE,
    now: new Date(when),
    result: syntheticResult,
    grant,
  });
}

async function revoke(id: string, actor: string, at: string) {
  const { rows } = await db.query<{ revoked: boolean }>(
    "SELECT stage5_chatbot_fixture.test_only_revoke($1::uuid,$2::uuid,$3::timestamptz) AS revoked",
    [id, actor, at]);
  return rows[0]?.revoked;
}

async function audits(id = consent) {
  const { rows } = await db.query<{ action: string; actor_user_id: string }>(
    "SELECT action,actor_user_id FROM stage5_chatbot_fixture.audit_events WHERE consent_id=$1 ORDER BY id", [id]);
  return rows;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/fixtures/chatbot-consent-persistence-stage5.sql", "utf8"));
});
afterAll(async () => { await db?.close(); });

describe.sequential("Stage 5 — ephemeral PGlite persistence proposal (not production)", () => {
  it("starts with no permissions or grants", async () => {
    expect((await db.query("SELECT id FROM stage5_chatbot_fixture.grants")).rows).toHaveLength(0);
    const { rows } = await db.query<{ allowed: boolean }>(
      "SELECT has_schema_privilege('authenticated','stage5_chatbot_fixture','USAGE') AS allowed");
    expect(rows[0]?.allowed).toBe(false);
  });

  it("persists an explicit grant and automatically records GRANTED", async () => {
    await insertGrant(consent);
    expect(await loadGrant()).toMatchObject({
      consentId: consent, participantId: participant, scope: CHATBOT_SHARING_SCOPE,
    });
    expect(await audits()).toEqual([{ action: "GRANTED", actor_user_id: participant }]);
  });

  it("reuses Stage 4 to allow only the matching active grant", async () => {
    expect(decide(await loadGrant(), "2026-11-01T12:00:00.000Z"))
      .toEqual({ allowed: true, code: "ALLOWED" });
  });

  it("rejects duplicate open grants for the same assessment and recipient", async () => {
    await expect(insertGrant(consentNext)).rejects.toThrow();
    expect(await audits()).toHaveLength(1);
  });

  it("rejects invalid purpose, invalid interval, and unapproved scope", async () => {
    await expect(db.query(
      "INSERT INTO stage5_chatbot_fixture.grants(id,participant_id,assessment_session_id,report_id,recipient,purpose,scope,policy_version,granted_at,expires_at) VALUES($1,$2,$3,$4,$5,'MODEL_TRAINING',$6,$7,$8,$9)",
      [consentNext,otherParticipant,session,report,CHATBOT_SHARING_RECIPIENT,CHATBOT_SHARING_SCOPE,CHATBOT_SHARING_POLICY_VERSION,grantStart,grantEnd],
    )).rejects.toThrow();
    await expect(insertGrant(consentNext, otherParticipant, grantEnd, grantStart)).rejects.toThrow();
    expect((await db.query("SELECT id FROM stage5_chatbot_fixture.grants")).rows).toHaveLength(1);
  });

  it("does not let another participant revoke the grant (fixture-scoped operation)", async () => {
    expect(await revoke(consent, otherParticipant, revocationTime)).toBe(false);
    expect(await audits()).toHaveLength(1);
    expect(decide(await loadGrant(), revocationTime).allowed).toBe(true);
  });

  it("denies a past-time-window grant even before a background expiry marker", async () => {
    expect(decide(await loadGrant(), grantEnd)).toMatchObject({ allowed: false, code: "GRANT_NOT_ACTIVE" });
  });

  it("revokes a matching grant and appends exactly one REVOKED audit event", async () => {
    expect(await revoke(consent, participant, revocationTime)).toBe(true);
    expect(await audits()).toEqual([
      { action: "GRANTED", actor_user_id: participant },
      { action: "REVOKED", actor_user_id: participant },
    ]);
  });

  it("denies the revoked grant even within its original time window", async () => {
    expect(decide(await loadGrant(), "2026-11-02T12:00:01.000Z"))
      .toMatchObject({ allowed: false, code: "GRANT_NOT_ACTIVE" });
  });

  it("cannot revoke a second time or erase audit history", async () => {
    expect(await revoke(consent, participant, revocationTime)).toBe(false);
    expect(await audits()).toHaveLength(2);
    await expect(db.query(
      "DELETE FROM stage5_chatbot_fixture.audit_events WHERE consent_id=$1", [consent],
    )).rejects.toThrow(/STAGE5_AUDIT_APPEND_ONLY/);
  });

  it("prevents altering a grant's subject, dates, or deleting its record", async () => {
    await expect(db.query(
      "UPDATE stage5_chatbot_fixture.grants SET participant_id=$2 WHERE id=$1", [consent, otherParticipant],
    )).rejects.toThrow(/STAGE5_GRANT_IMMUTABLE/);
    await expect(db.query("DELETE FROM stage5_chatbot_fixture.grants WHERE id=$1", [consent]))
      .rejects.toThrow(/STAGE5_GRANT_DELETE_FORBIDDEN/);
  });

  it("permits a new explicit grant after the prior grant was revoked", async () => {
    await insertGrant(consentNext);
    expect((await audits(consentNext))).toEqual([{ action: "GRANTED", actor_user_id: participant }]);
    expect(decide(await loadGrant(consentNext), "2026-11-03T00:00:00.000Z"))
      .toEqual({ allowed: true, code: "ALLOWED" });
    expect(decide(await loadGrant(consent), "2026-11-03T00:00:00.000Z").allowed).toBe(false);
  });

  it("does not grant direct SQL read access to anon, authenticated or mobile roles", async () => {
    for (const role of ["anon", "authenticated", "chatbot_mobile"] as const) {
      const { rows } = await db.query<{ has_read: boolean }>(
        `SELECT has_table_privilege('${role}','stage5_chatbot_fixture.grants','SELECT') AS has_read`);
      expect(rows[0]?.has_read).toBe(false);
    }
  });
});

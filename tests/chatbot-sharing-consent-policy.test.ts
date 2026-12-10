import { describe, expect, it } from "vitest";
import {
  CHATBOT_SHARING_POLICY_VERSION,
  CHATBOT_SHARING_PURPOSE,
  CHATBOT_SHARING_RECIPIENT,
  CHATBOT_SHARING_SCOPE,
  chatbotSharingGrantV1Schema,
  evaluateChatbotDisclosureV1,
  type ChatbotDisclosureCheck,
} from "@/lib/integrations/chatbot/sharing-consent-policy";

const participantId = "00000000-0000-4000-8000-000000000703";
const otherParticipant = "00000000-0000-4000-8000-000000000704";
const sessionId = "00000000-0000-4000-8000-000000000702";
const reportId = "00000000-0000-4000-8000-000000000701";
const otherReport = "00000000-0000-4000-8000-000000000705";
const now = new Date("2026-11-01T12:00:00.000Z");

const result = {
  schemaVersion: "1" as const,
  subjectUserId: participantId,
  assessmentSessionId: sessionId,
  completedAt: "2026-10-31T17:00:00.000Z",
  scores: {
    dass21: {
      depression: { score: 8, category: "NORMAL" as const },
      anxiety: { score: 10, category: "MODERATE" as const },
      stress: { score: 18, category: "MILD" as const },
    },
    wemwbs: { totalScore: 49 },
  },
  report: { reportId, status: "PENDING" as const },
};
const grant = {
  consentId: "00000000-0000-4000-8000-000000000706",
  participantId,
  assessmentSessionId: sessionId,
  reportId,
  recipient: CHATBOT_SHARING_RECIPIENT,
  purpose: CHATBOT_SHARING_PURPOSE,
  scope: CHATBOT_SHARING_SCOPE,
  policyVersion: CHATBOT_SHARING_POLICY_VERSION,
  grantedAt: "2026-11-01T00:00:00.000Z",
  expiresAt: "2026-11-08T00:00:00.000Z",
  revokedAt: null,
  expiredAt: null,
};
const context: ChatbotDisclosureCheck = {
  verifiedParticipantId: participantId,
  recipient: CHATBOT_SHARING_RECIPIENT,
  purpose: CHATBOT_SHARING_PURPOSE,
  now,
  result,
  grant,
};

const deny = (changes: Partial<ChatbotDisclosureCheck>) => {
  const outcome = evaluateChatbotDisclosureV1({ ...context, ...changes });
  expect(outcome.allowed).toBe(false);
  return outcome.code;
};

describe("candidate chatbot assessment sharing consent policy", () => {
  it("defaults to denial without a stored, explicit grant", () => {
    expect(deny({ grant: null })).toBe("NO_VALID_GRANT");
  });

  it("allows a matching, active, single-assessment grant (policy unit test only)", () => {
    expect(evaluateChatbotDisclosureV1(context)).toEqual({ allowed: true, code: "ALLOWED" });
  });

  it("does not require a GENERATED PDF to allow sharing only scores and PDF status", () => {
    const generated = { ...result, report: { ...result.report, status: "GENERATED" } };
    expect(evaluateChatbotDisclosureV1({ ...context, result: generated }).allowed).toBe(true);
  });

  it("denies disclosure of another participant's result even with a seemingly valid grant", () => {
    expect(deny({ verifiedParticipantId: otherParticipant })).toBe("SUBJECT_MISMATCH");
    expect(deny({ grant: { ...grant, participantId: otherParticipant } })).toBe("SUBJECT_MISMATCH");
  });

  it("binds the grant to both the selected assessment and its report", () => {
    expect(deny({ grant: { ...grant, assessmentSessionId: otherReport } })).toBe("RESOURCE_MISMATCH");
    expect(deny({ grant: { ...grant, reportId: otherReport } })).toBe("RESOURCE_MISMATCH");
  });

  it("denies revoked grants even if the report and result remain available", () => {
    expect(deny({ grant: { ...grant, revokedAt: "2026-11-01T11:59:00.000Z" } })).toBe("GRANT_NOT_ACTIVE");
    expect(deny({ grant: { ...grant, revokedAt: "2026-11-09T00:00:00.000Z" } })).toBe("GRANT_NOT_ACTIVE");
  });

  it("denies expired grants and expiry at the exact boundary", () => {
    expect(deny({ grant: { ...grant, expiredAt: "2026-11-01T10:00:00.000Z" } })).toBe("GRANT_NOT_ACTIVE");
    expect(deny({ now: new Date(grant.expiresAt) })).toBe("GRANT_NOT_ACTIVE");
    expect(deny({ now: new Date("2026-11-09T00:00:00.000Z") })).toBe("GRANT_NOT_ACTIVE");
  });

  it("denies grants that begin in the future or have an invalid time window", () => {
    expect(deny({ now: new Date("2026-10-31T00:00:00.000Z") })).toBe("GRANT_NOT_ACTIVE");
    expect(deny({ grant: { ...grant, expiresAt: grant.grantedAt } })).toBe("GRANT_NOT_ACTIVE");
  });

  it("denies incorrect service recipient or purpose", () => {
    expect(deny({ recipient: "UNVERIFIED_FLUTTER_CLIENT" })).toBe("UNTRUSTED_CONTEXT");
    expect(deny({ purpose: "MODEL_TRAINING" })).toBe("UNTRUSTED_CONTEXT");
    expect(deny({ grant: { ...grant, recipient: "OTHER_RECIPIENT" } })).toBe("NO_VALID_GRANT");
    expect(deny({ grant: { ...grant, purpose: "MODEL_TRAINING" } })).toBe("NO_VALID_GRANT");
  });

  it("rejects scope or policy version substitution", () => {
    expect(deny({ grant: { ...grant, scope: "RAW_ANSWERS" } })).toBe("NO_VALID_GRANT");
    expect(deny({ grant: { ...grant, policyVersion: "old-policy" } })).toBe("NO_VALID_GRANT");
  });

  it("rejects malformed or additional grant data and never accepts a missing expiry", () => {
    expect(chatbotSharingGrantV1Schema.safeParse({ ...grant, rawAnswers: [] }).success).toBe(false);
    expect(deny({ grant: { ...grant, rawAnswers: [] } })).toBe("NO_VALID_GRANT");
    expect(deny({ grant: { ...grant, expiresAt: null } })).toBe("NO_VALID_GRANT");
  });

  it("rejects inconsistent scoring values or extra sensitive fields", () => {
    expect(deny({ result: { ...result, scores: { ...result.scores, wemwbs: { totalScore: 71 } } } })).toBe("RESULT_INVALID");
    expect(deny({ result: { ...result, rawAnswers: [] } })).toBe("RESULT_INVALID");
  });

  it("fails closed when the server clock or verified participant context is invalid", () => {
    expect(deny({ now: new Date("invalid") })).toBe("UNTRUSTED_CONTEXT");
    expect(deny({ verifiedParticipantId: "NOT-A-UUID" })).toBe("UNTRUSTED_CONTEXT");
  });
});

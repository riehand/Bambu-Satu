import { describe, expect, it } from "vitest";
import {
  chatbotAssessmentResultV1Schema,
  projectChatbotAssessmentResultV1,
  type StoredAssessmentResultSource,
} from "@/lib/integrations/chatbot/assessment-result-contract";

const stored: StoredAssessmentResultSource = {
  id: "00000000-0000-4000-8000-000000000702",
  participantId: "00000000-0000-4000-8000-000000000703",
  status: "COMPLETED",
  completedAt: new Date("2026-10-31T17:00:00.000Z"),
  score: {
    depressionScore: 8,
    depressionCategory: "NORMAL",
    anxietyScore: 10,
    anxietyCategory: "MODERATE",
    stressScore: 18,
    stressCategory: "MILD",
    wemwbsScore: 49,
  },
  report: {
    id: "00000000-0000-4000-8000-000000000701",
    status: "PENDING",
  },
};

describe("candidate chatbot assessment result contract v1", () => {
  it("projects stored scores matching the existing synthetic PDF fixture", () => {
    const result = projectChatbotAssessmentResultV1(stored);
    expect(result).toEqual({
      schemaVersion: "1",
      subjectUserId: stored.participantId,
      assessmentSessionId: stored.id,
      completedAt: "2026-10-31T17:00:00.000Z",
      scores: {
        dass21: {
          depression: { score: 8, category: "NORMAL" },
          anxiety: { score: 10, category: "MODERATE" },
          stress: { score: 18, category: "MILD" },
        },
        wemwbs: { totalScore: 49 },
      },
      report: { reportId: stored.report!.id, status: "PENDING" },
    });
  });

  it("can represent a generated PDF without exposing an object key or URL", () => {
    const result = projectChatbotAssessmentResultV1({
      ...stored,
      report: { ...stored.report!, status: "GENERATED" },
    });
    expect(result.report.status).toBe("GENERATED");
    expect(JSON.stringify(result)).not.toMatch(/storage|bucket|objectKey|password|phone|email|answers/i);
  });

  it("rejects incomplete or noncompleted assessments", () => {
    expect(() => projectChatbotAssessmentResultV1({
      ...stored, status: "IN_PROGRESS",
    })).toThrow("ASSESSMENT_RESULT_NOT_READY");
    expect(() => projectChatbotAssessmentResultV1({
      ...stored, score: null,
    })).toThrow("ASSESSMENT_RESULT_NOT_READY");
    expect(() => projectChatbotAssessmentResultV1({
      ...stored, report: null,
    })).toThrow("ASSESSMENT_RESULT_NOT_READY");
  });

  it("rejects score/category mismatches and invalid score ranges", () => {
    const valid = projectChatbotAssessmentResultV1(stored);
    expect(chatbotAssessmentResultV1Schema.safeParse({
      ...valid,
      scores: {
        ...valid.scores,
        dass21: {
          ...valid.scores.dass21,
          depression: { score: 12, category: "NORMAL" },
        },
      },
    }).success).toBe(false);
    expect(chatbotAssessmentResultV1Schema.safeParse({
      ...valid,
      scores: {
        ...valid.scores, wemwbs: { totalScore: 71 },
      },
    }).success).toBe(false);
    expect(chatbotAssessmentResultV1Schema.safeParse({
      ...valid,
      scores: {
        ...valid.scores,
        dass21: {
          ...valid.scores.dass21,
          stress: { score: 17, category: "MILD" },
        },
      },
    }).success).toBe(false);
  });

  it("rejects unrecognized fields such as raw answers and report URLs", () => {
    const valid = projectChatbotAssessmentResultV1(stored);
    expect(chatbotAssessmentResultV1Schema.safeParse({
      ...valid,
      rawAnswers: [{ questionId: "x", value: 3 }],
    }).success).toBe(false);
    expect(chatbotAssessmentResultV1Schema.safeParse({
      ...valid,
      report: { ...valid.report, storagePath: "reports/secret.pdf" },
    }).success).toBe(false);
  });
});

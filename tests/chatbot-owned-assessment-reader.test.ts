import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiRole: vi.fn(),
  withApplicationDatabase: vi.fn(async (work: () => Promise<unknown>) => work()),
  findFirst: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  requireApiRole: mocks.requireApiRole,
  withApplicationDatabase: mocks.withApplicationDatabase,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { assessmentSession: { findFirst: mocks.findFirst } },
}));

import { readMyCompletedAssessmentResultV1 } from "@/lib/integrations/chatbot/owned-assessment-reader";

const participantId = "00000000-0000-4000-8000-000000000703";
const sessionId = "00000000-0000-4000-8000-000000000702";
const reportId = "00000000-0000-4000-8000-000000000701";
const stored = {
  id: sessionId,
  participantId,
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
  report: { id: reportId, status: "PENDING" },
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.withApplicationDatabase.mockImplementation(async (work: () => Promise<unknown>) => work());
  mocks.requireApiRole.mockResolvedValue({ id: participantId, role: "PARTICIPANT", isActive: true });
  mocks.findFirst.mockResolvedValue(stored);
});

describe("internal participant-owned assessment result reader", () => {
  it("requires verified PARTICIPANT role and queries only the owner's completed session", async () => {
    const result = await readMyCompletedAssessmentResultV1(sessionId);
    expect(mocks.requireApiRole).toHaveBeenCalledTimes(1);
    expect(mocks.requireApiRole).toHaveBeenCalledWith("PARTICIPANT");
    expect(mocks.withApplicationDatabase).toHaveBeenCalledOnce();
    expect(mocks.findFirst).toHaveBeenCalledOnce();
    const query = mocks.findFirst.mock.calls[0][0];
    expect(query.where).toEqual({ id: sessionId, participantId, status: "COMPLETED" });
    expect(query.select.score.select).toEqual({
      depressionScore: true, depressionCategory: true,
      anxietyScore: true, anxietyCategory: true,
      stressScore: true, stressCategory: true,
      wemwbsScore: true,
    });
    expect(query.select).not.toHaveProperty("answers");
    expect(query.select).not.toHaveProperty("participant");
    expect(result).toMatchObject({
      schemaVersion: "1", subjectUserId: participantId,
      assessmentSessionId: sessionId,
      scores: { dass21: { anxiety: { score: 10, category: "MODERATE" } },
        wemwbs: { totalScore: 49 } },
      report: { reportId, status: "PENDING" },
    });
    expect(JSON.stringify(result)).not.toMatch(/phone|email|institutionalId|rawAnswers|storagePath|filePath/i);
  });

  it("accepts finalized PDF metadata without disclosing Storage paths or bytes", async () => {
    mocks.findFirst.mockResolvedValue({ ...stored, report: { id: reportId, status: "GENERATED" } });
    const result = await readMyCompletedAssessmentResultV1(sessionId);
    expect(result.report).toEqual({ reportId, status: "GENERATED" });
    expect(result.report).not.toHaveProperty("filePathOrObjectKey");
  });

  it("rejects invalid session IDs before any identity or database read", async () => {
    await expect(readMyCompletedAssessmentResultV1("invalid-id")).rejects.toThrow();
    expect(mocks.requireApiRole).not.toHaveBeenCalled();
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated or non-participant callers without querying scores", async () => {
    mocks.requireApiRole.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(readMyCompletedAssessmentResultV1(sessionId)).rejects.toThrow("FORBIDDEN");
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("returns the same 404 for a missing session or unexpected cross-user row", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(readMyCompletedAssessmentResultV1(sessionId)).rejects.toMatchObject({
      code: "RESOURCE_NOT_FOUND", httpStatus: 404,
    });
    mocks.findFirst.mockResolvedValue({
      ...stored, participantId: "00000000-0000-4000-8000-000000000704",
    });
    await expect(readMyCompletedAssessmentResultV1(sessionId)).rejects.toMatchObject({
      code: "RESOURCE_NOT_FOUND", httpStatus: 404,
    });
  });

  it("rejects incomplete result metadata rather than inventing scores or PDF status", async () => {
    for (const field of ["score", "report", "completedAt"] as const) {
      mocks.findFirst.mockResolvedValue({ ...stored, [field]: null });
      await expect(readMyCompletedAssessmentResultV1(sessionId)).rejects.toMatchObject({
        code: "ASSESSMENT_RESULT_NOT_READY", httpStatus: 409,
      });
    }
  });

  it("rejects a source inconsistent with completed status", async () => {
    mocks.findFirst.mockResolvedValue({ ...stored, status: "IN_PROGRESS" });
    await expect(readMyCompletedAssessmentResultV1(sessionId)).rejects.toMatchObject({
      code: "RESOURCE_NOT_FOUND", httpStatus: 404,
    });
  });
});

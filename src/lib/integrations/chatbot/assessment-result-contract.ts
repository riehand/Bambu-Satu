/**
 * Candidate data-only contract for WellBeing Hub -> Chatbot coordination.
 *
 * This is NOT a sharing endpoint, SQL grant, or authorization mechanism.
 * Build it only from a server-verified, participant-owned COMPLETED session.
 * Chatbot access still requires separately approved purpose-specific consent.
 */
import { z } from "zod";
import {
  categorizeAnxiety,
  categorizeDepression,
  categorizeStress,
} from "@/lib/assessment/scoring/dass21";

const dassCategory = z.enum([
  "NORMAL", "MILD", "MODERATE", "SEVERE", "EXTREMELY_SEVERE",
]);
const dassDimension = z.object({
  score: z.number().int().min(0).max(42).refine(value => value % 2 === 0, {
    message: "DASS-21 standardized scores must be even (raw subtotal multiplied by 2).",
  }),
  category: dassCategory,
}).strict();

export const chatbotAssessmentResultV1Schema = z.object({
  schemaVersion: z.literal("1"),
  // Canonical auth.users.id, never institutional ID or email.
  subjectUserId: z.string().uuid(),
  assessmentSessionId: z.string().uuid(),
  completedAt: z.string().datetime({ offset: true }),
  scores: z.object({
    dass21: z.object({
      depression: dassDimension,
      anxiety: dassDimension,
      stress: dassDimension,
    }).strict(),
    wemwbs: z.object({
      totalScore: z.number().int().min(14).max(70),
    }).strict(),
  }).strict(),
  report: z.object({
    reportId: z.string().uuid(),
    status: z.enum(["PENDING", "GENERATED"]),
  }).strict(),
}).strict().superRefine((value, context) => {
  const checks = [
    ["depression", categorizeDepression],
    ["anxiety", categorizeAnxiety],
    ["stress", categorizeStress],
  ] as const;
  for (const [name, classify] of checks) {
    const result = value.scores.dass21[name];
    if (classify(result.score) !== result.category) {
      context.addIssue({
        code: "custom",
        path: ["scores", "dass21", name, "category"],
        message: `DASS-21 ${name} category does not match its score.`,
      });
    }
  }
});

export type ChatbotAssessmentResultV1 = z.infer<typeof chatbotAssessmentResultV1Schema>;

/**
 * The input shape matches persisted Prisma assessment session + score + report
 * metadata. It deliberately includes only the properties needed for the DTO.
 */
export type StoredAssessmentResultSource = {
  id: string;
  participantId: string;
  status: string;
  completedAt: Date | null;
  score: null | {
    depressionScore: number;
    depressionCategory: string;
    anxietyScore: number;
    anxietyCategory: string;
    stressScore: number;
    stressCategory: string;
    wemwbsScore: number;
  };
  report: null | {
    id: string;
    status: string;
  };
};

/**
 * Pure projection. Does not query DB, check a consent grant, or share data.
 * The caller MUST already have verified subject ownership and sharing policy.
 */
export function projectChatbotAssessmentResultV1(
  source: StoredAssessmentResultSource,
): ChatbotAssessmentResultV1 {
  if (source.status !== "COMPLETED" ||
      source.completedAt === null ||
      source.score === null ||
      source.report === null) {
    throw new Error("ASSESSMENT_RESULT_NOT_READY");
  }

  return chatbotAssessmentResultV1Schema.parse({
    schemaVersion: "1",
    subjectUserId: source.participantId,
    assessmentSessionId: source.id,
    completedAt: source.completedAt.toISOString(),
    scores: {
      dass21: {
        depression: {
          score: source.score.depressionScore,
          category: source.score.depressionCategory,
        },
        anxiety: {
          score: source.score.anxietyScore,
          category: source.score.anxietyCategory,
        },
        stress: {
          score: source.score.stressScore,
          category: source.score.stressCategory,
        },
      },
      wemwbs: { totalScore: source.score.wemwbsScore },
    },
    report: {
      reportId: source.report.id,
      status: source.report.status,
    },
  });
}

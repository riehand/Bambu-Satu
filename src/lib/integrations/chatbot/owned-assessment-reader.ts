import "server-only";
import { requireApiRole, withApplicationDatabase } from "@/lib/auth/session";
import { AssessmentError } from "@/lib/assessment/errors";
import { sessionIdSchema } from "@/lib/validations/assessment";
import { prisma } from "@/lib/prisma";
import {
  projectChatbotAssessmentResultV1,
  type ChatbotAssessmentResultV1,
} from "./assessment-result-contract";

/**
 * INTERNAL website-side read only. NOT a chatbot sharing endpoint or consent check.
 * Caller must execute in a verified request; identity is always derived from
 * Supabase Auth and the active PARTICIPANT profile, never from caller JSON.
 */
export async function readMyCompletedAssessmentResultV1(
  assessmentSessionId: string,
): Promise<ChatbotAssessmentResultV1> {
  const validatedId = sessionIdSchema.parse(assessmentSessionId);

  return withApplicationDatabase(async () => {
    const actor = await requireApiRole("PARTICIPANT");
    const source = await prisma.assessmentSession.findFirst({
      where: {
        id: validatedId,
        participantId: actor.id,
        status: "COMPLETED",
      },
      select: {
        id: true,
        participantId: true,
        status: true,
        completedAt: true,
        score: {
          select: {
            depressionScore: true,
            depressionCategory: true,
            anxietyScore: true,
            anxietyCategory: true,
            stressScore: true,
            stressCategory: true,
            wemwbsScore: true,
          },
        },
        report: { select: { id: true, status: true } },
      },
    });

    // Do not distinguish a non-existent session from another person's session.
    if (!source || source.participantId !== actor.id || source.status !== "COMPLETED") {
      throw new AssessmentError("RESOURCE_NOT_FOUND", "Sesi asesmen tidak ditemukan.", 404);
    }
    if (!source.completedAt || !source.score || !source.report) {
      throw new AssessmentError("ASSESSMENT_RESULT_NOT_READY", "Hasil asesmen belum lengkap.", 409);
    }

    // Pure, strict, versioned projection. No raw answers, profile, or PDF bytes.
    return projectChatbotAssessmentResultV1(source);
  });
}

import { z } from "zod";

const category = z.enum(["NORMAL", "MILD", "MODERATE", "SEVERE", "EXTREMELY_SEVERE"]);
const dass = z.number().int().min(0).max(42);
// Validate persisted results; never calculate or invent scores in the reader.
export const persistedWebScores = z.object({
  depressionScore: dass, depressionCategory: category,
  anxietyScore: dass, anxietyCategory: category,
  stressScore: dass, stressCategory: category,
  wemwbsScore: z.number().int().min(14).max(70),
});
export function hasValidWebScores(score: unknown): score is z.infer<typeof persistedWebScores> {
  return persistedWebScores.safeParse(score).success;
}

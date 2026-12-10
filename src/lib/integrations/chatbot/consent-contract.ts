import { z } from "zod";

export const chatbotConsentResultSchema = z.strictObject({
  grantId: z.uuid().nullable(),
  status: z.enum(["NONE", "ACTIVE", "REVOKED", "EXPIRED", "UNAVAILABLE"]),
  expiresAt: z.iso.datetime().nullable(),
}).superRefine((value, ctx) => {
  const absent = value.grantId === null && value.expiresAt === null;
  const present = value.grantId !== null && value.expiresAt !== null;
  if (!(value.status === "NONE" ? absent : value.status === "UNAVAILABLE" ? absent || present : present)) {
    ctx.addIssue({ code: "custom", message: "Invalid consent state" });
  }
});
export type ChatbotConsent = z.infer<typeof chatbotConsentResultSchema>;

// Configuration is approved public disclosure, never a credential. Missing evidence blocks new grants.
export const chatbotNoticeSchema = z.strictObject({
  policyVersion: z.literal("chatbot-assessment-sharing-v1"),
  approvalReference: z.string().trim().min(1).max(500),
  recipient: z.string().trim().min(1).max(1000),
  processingScope: z.string().trim().min(1).max(2000),
  durationSeconds: z.literal(7776000),
  retention: z.string().trim().min(1).max(2000),
  withdrawal: z.string().trim().min(1).max(2000),
});
export type ChatbotNotice = z.infer<typeof chatbotNoticeSchema>;

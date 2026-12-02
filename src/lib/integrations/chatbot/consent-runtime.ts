import "server-only";
import { z } from "zod";
import { assertDatabaseActor, databaseTransaction, gatewayMode } from "@/lib/dal/context";

// Release gate: keep unset until approved gateway, signer, policy and acceptance exist.
export function chatbotSharingEnabled() {
  return process.env.WELLBEING_CHATBOT_SHARING_ENABLED === "true" && gatewayMode() && process.env.WELLBEING_RUNTIME === "hosted";
}
export const chatbotConsentTarget = z.strictObject({ sessionId: z.uuid(), reportId: z.uuid() });
export const chatbotConsentMutation = z.discriminatedUnion("operation", [
  chatbotConsentTarget.extend({ operation: z.literal("GRANT"), affirmative: z.literal(true), policyVersion: z.literal("chatbot-assessment-sharing-v1") }),
  chatbotConsentTarget.extend({ operation: z.literal("REVOKE"), expectedGrantId: z.uuid() }),
]);
const resultSchema = z.strictObject({ grantId: z.uuid().nullable(), status: z.enum(["NONE", "ACTIVE", "REVOKED", "EXPIRED", "UNAVAILABLE"]), expiresAt: z.iso.datetime().nullable() }).superRefine((v, ctx) => {
  if (v.status === "NONE" ? v.grantId !== null || v.expiresAt !== null : !v.grantId || !v.expiresAt) ctx.addIssue({ code: "custom", message: "Invalid consent state" });
});
type Target = z.infer<typeof chatbotConsentTarget>;
type Command = z.infer<typeof chatbotConsentMutation> | (Target & { operation: "STATUS" });
export async function manageChatbotConsent(actorId: string, input: Command) {
  if (!chatbotSharingEnabled()) throw new Error("CHATBOT_SHARING_DISABLED");
  return databaseTransaction(async (tx) => {
    assertDatabaseActor(actorId, "PARTICIPANT");
    const affirmative = input.operation === "GRANT" && input.affirmative;
    const expected = input.operation === "REVOKE" ? input.expectedGrantId : null;
    // Intended hosted function; not yet installed. No fallback to owner Prisma or fixtures.
    const rows = await tx.$queryRaw<Array<{ result: unknown }>>`SELECT wb_chatbot.manage_consent_v1(${input.operation}::text, ${input.sessionId}::uuid, ${input.reportId}::uuid, ${affirmative}::boolean, ${expected}::uuid) AS result`;
    if (rows.length !== 1) throw new Error("CHATBOT_CONSENT_UNAVAILABLE");
    return resultSchema.parse(rows[0].result);
  });
}

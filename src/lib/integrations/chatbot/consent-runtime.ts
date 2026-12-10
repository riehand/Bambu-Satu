import "server-only";
import { z } from "zod";
import { chatbotConsentResultSchema, chatbotNoticeSchema } from "./consent-contract";
import { AppointmentError } from "@/lib/appointments/service";
import { assertDatabaseActor, databaseTransaction, gatewayMode } from "@/lib/dal/context";

export function chatbotApprovedNotice() {
  try { return chatbotNoticeSchema.parse(JSON.parse(process.env.WELLBEING_CHATBOT_APPROVED_NOTICE_JSON ?? "null")); }
  catch { return null; }
}
// New grants only. STATUS and REVOKE must survive emergency suspension.
export function chatbotSharingEnabled() {
  return process.env.WELLBEING_CHATBOT_SHARING_ENABLED === "true" && gatewayMode() && process.env.WELLBEING_RUNTIME === "hosted" && chatbotApprovedNotice() !== null;
}
export const chatbotConsentTarget = z.strictObject({ sessionId: z.uuid(), reportId: z.uuid() });
export const chatbotConsentMutation = z.discriminatedUnion("operation", [
  chatbotConsentTarget.extend({ operation: z.literal("GRANT"), affirmative: z.literal(true), policyVersion: z.literal("chatbot-assessment-sharing-v1") }),
  chatbotConsentTarget.extend({ operation: z.literal("REVOKE"), expectedGrantId: z.uuid() }),
]);
type Target = z.infer<typeof chatbotConsentTarget>;
type Command = z.infer<typeof chatbotConsentMutation> | (Target & { operation: "STATUS" });
export async function manageChatbotConsent(actorId: string, input: Command) {
  if (input.operation === "GRANT" && !chatbotSharingEnabled()) throw new AppointmentError("CHATBOT_SHARING_DISABLED", "Pemberian izin baru sedang dinonaktifkan. Status dan pencabutan izin tetap tersedia.", 403);
  return databaseTransaction(async (tx) => {
    assertDatabaseActor(actorId, "PARTICIPANT");
    const affirmative = input.operation === "GRANT" && input.affirmative;
    const expected = input.operation === "REVOKE" ? input.expectedGrantId : null;
    // Database policy independently authorizes grants. No owner or fixture fallback.
    const rows = await tx.$queryRaw<Array<{ result: unknown }>>`SELECT wb_chatbot.manage_consent_v1(${input.operation}::text, ${input.sessionId}::uuid, ${input.reportId}::uuid, ${affirmative}::boolean, ${expected}::uuid) AS result`;
    if (rows.length !== 1) throw new Error("CHATBOT_CONSENT_UNAVAILABLE");
    return chatbotConsentResultSchema.parse(rows[0].result);
  });
}

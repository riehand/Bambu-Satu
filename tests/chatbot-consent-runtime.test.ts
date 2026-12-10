import { beforeEach, afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), actor: vi.fn(), transaction: vi.fn(), gateway: vi.fn(() => true) }));
vi.mock("@/lib/dal/context", () => ({ gatewayMode: mocks.gateway, assertDatabaseActor: mocks.actor, databaseTransaction: mocks.transaction }));
vi.mock("@/lib/appointments/service", () => ({ AppointmentError: class extends Error { constructor(public code: string, message: string, public status: number) { super(message); } } }));
import { manageChatbotConsent, chatbotSharingEnabled } from "@/lib/integrations/chatbot/consent-runtime";
import { chatbotConsentResultSchema } from "@/lib/integrations/chatbot/consent-contract";
const id = "00000000-0000-4000-8000-000000000001";
const target = { sessionId: id, reportId: id };
const active = { grantId: id, expiresAt: "2030-01-01T00:00:00Z", status: "ACTIVE" };
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("WELLBEING_CHATBOT_SHARING_ENABLED", "false"); vi.stubEnv("WELLBEING_RUNTIME", "hosted"); vi.stubEnv("WELLBEING_CHATBOT_APPROVED_NOTICE_JSON", ""); mocks.transaction.mockImplementation(async work => work({ $queryRaw: mocks.query })); mocks.query.mockResolvedValue([{ result: active }]); });
afterEach(() => vi.unstubAllEnvs());
it("STATUS still uses signed participant transaction when sharing disabled", async () => { expect(await manageChatbotConsent(id, { ...target, operation: "STATUS" })).toEqual(active); expect(mocks.actor).toHaveBeenCalledWith(id, "PARTICIPANT"); });
it("REVOKE preserves exact expected grant while disabled", async () => { await manageChatbotConsent(id, { ...target, operation: "REVOKE", expectedGrantId: id }); expect(mocks.query.mock.calls[0].slice(1)).toEqual(["REVOKE", id, id, false, id]); });
it("GRANT disabled before database mutation", async () => { await expect(manageChatbotConsent(id, { ...target, operation: "GRANT", affirmative: true, policyVersion: "chatbot-assessment-sharing-v1" })).rejects.toMatchObject({ code: "CHATBOT_SHARING_DISABLED" }); expect(mocks.transaction).not.toHaveBeenCalled(); });
it("flag alone cannot activate unapproved disclosure", () => { vi.stubEnv("WELLBEING_CHATBOT_SHARING_ENABLED", "true"); expect(chatbotSharingEnabled()).toBe(false); });
it("unavailable remains unavailable with absent or complete grant metadata", () => { for (const value of [{ grantId: null, expiresAt: null }, active]) expect(chatbotConsentResultSchema.parse({ ...value, status: "UNAVAILABLE" }).status).toBe("UNAVAILABLE"); expect(chatbotConsentResultSchema.safeParse({ ...active, grantId: null }).success).toBe(false); });
it("missing gateway and transaction commit failure never return success", async () => { mocks.query.mockRejectedValueOnce(new Error("missing gateway")); await expect(manageChatbotConsent(id, { ...target, operation: "STATUS" })).rejects.toThrow(); mocks.transaction.mockImplementationOnce(async work => { await work({ $queryRaw: mocks.query }); throw new Error("commit failed"); }); await expect(manageChatbotConsent(id, { ...target, operation: "REVOKE", expectedGrantId: id })).rejects.toThrow("commit failed"); });

it("approved website configuration still delegates authoritative release denial to database", async () => {
 vi.stubEnv("WELLBEING_CHATBOT_SHARING_ENABLED", "true");
 vi.stubEnv("WELLBEING_CHATBOT_APPROVED_NOTICE_JSON", JSON.stringify({policyVersion:"chatbot-assessment-sharing-v1",approvalReference:"LOCAL TEST ONLY",recipient:"Synthetic recipient",processingScope:"Synthetic test scope",durationSeconds:7776000,retention:"Synthetic test notice",withdrawal:"Synthetic test withdrawal"}));
 expect(chatbotSharingEnabled()).toBe(true);
 mocks.query.mockRejectedValueOnce(new Error("CHATBOT_CONSENT_DISABLED"));
 await expect(manageChatbotConsent(id,{...target,operation:"GRANT",affirmative:true,policyVersion:"chatbot-assessment-sharing-v1"})).rejects.toThrow("CHATBOT_CONSENT_DISABLED");
 expect(mocks.actor).toHaveBeenCalledWith(id,"PARTICIPANT");
});

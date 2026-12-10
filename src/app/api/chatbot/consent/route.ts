import { appointmentApi, readAppointmentJson } from "@/lib/appointments/http";
import { chatbotConsentTarget, chatbotConsentMutation, manageChatbotConsent } from "@/lib/integrations/chatbot/consent-runtime";

export async function GET(request: Request) {
  return appointmentApi("PARTICIPANT", ({ id }) => {
    const p = new URL(request.url).searchParams;
    const target = chatbotConsentTarget.parse({ sessionId: p.get("sessionId"), reportId: p.get("reportId") });
    return manageChatbotConsent(id, { ...target, operation: "STATUS" });
  });
}
export async function POST(request: Request) {
  return appointmentApi("PARTICIPANT", async ({ id }) => {
    const input = chatbotConsentMutation.parse(await readAppointmentJson(request));
    return manageChatbotConsent(id, input);
  }, request, true);
}

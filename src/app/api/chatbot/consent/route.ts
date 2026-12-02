import { NextResponse } from "next/server";
import { privateHeaders } from "@/lib/auth/http";
import { appointmentApi, readAppointmentJson } from "@/lib/appointments/http";
import { chatbotSharingEnabled, chatbotConsentTarget, chatbotConsentMutation, manageChatbotConsent } from "@/lib/integrations/chatbot/consent-runtime";

function disabled() {
  return NextResponse.json({ success: false, error: { code: "CHATBOT_SHARING_DISABLED", message: "Fitur berbagi hasil belum tersedia." } }, { status: 404, headers: privateHeaders });
}
export async function GET(request: Request) {
  if (!chatbotSharingEnabled()) return disabled();
  return appointmentApi("PARTICIPANT", ({ id }) => {
    const p = new URL(request.url).searchParams;
    const target = chatbotConsentTarget.parse({ sessionId: p.get("sessionId"), reportId: p.get("reportId") });
    return manageChatbotConsent(id, { ...target, operation: "STATUS" });
  });
}
export async function POST(request: Request) {
  if (!chatbotSharingEnabled()) return disabled();
  return appointmentApi("PARTICIPANT", async ({ id }) => {
    const input = chatbotConsentMutation.parse(await readAppointmentJson(request));
    return manageChatbotConsent(id, input);
  }, request, true);
}

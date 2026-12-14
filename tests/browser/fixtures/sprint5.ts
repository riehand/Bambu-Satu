import type { Page } from "@playwright/test";

// Phase 9 Sprint 5 (P9-07): synthetic API fixtures so every harness view can be
// captured in a populated, realistic state. No database, no hosted services and no
// real user data; names and identifiers are fictional.
export const ok = (data: unknown) => ({ success: true, data });
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ids = { psychologist: id(902), session: id(903), report: id(904), appointment: id(905), appointment2: id(908), consent: id(906), grant: id(1) };

const appointment = (appointmentId: string, status: string, start: string, end: string, name: string) => ({
  appointmentId, status, scheduledStartAt: start, scheduledEndAt: end,
  psychologist: { id: ids.psychologist, fullName: name }, sessionType: "MORNING", reportId: ids.report, canReconsent: true,
  canCancel: true, cancelDeadline: "2030-01-07T02:00:00Z",
});
const consultationRow = {
  appointmentId: id(991), appointmentStatus: "CONFIRMED", counterpartName: "Nadia Pramesti (sintetis)",
  scheduledStartAt: "2030-01-01T02:00:00Z", scheduledEndAt: "2030-01-01T04:00:00Z", sessionStatus: "SCHEDULED", effectiveStatus: "SCHEDULED",
  participantCheckedInAt: null, psychologistCheckedInAt: null, startedAt: null, endedAt: null, endedBy: null, endReason: null, history: false,
  actions: { checkIn: { allowed: true, code: null, reason: null }, start: { allowed: false, code: "CHECK_IN_REQUIRED", reason: "Kedua pihak perlu check-in." }, end: { allowed: false, code: null, reason: null } },
};
const historyRow = { ...consultationRow, appointmentId: id(992), appointmentStatus: "COMPLETED", sessionStatus: "COMPLETED", effectiveStatus: "COMPLETED",
  scheduledStartAt: "2029-12-01T02:00:00Z", scheduledEndAt: "2029-12-01T04:00:00Z", participantCheckedInAt: "2029-12-01T02:00:00Z", psychologistCheckedInAt: "2029-12-01T02:01:00Z",
  startedAt: "2029-12-01T02:02:00Z", endedAt: "2029-12-01T03:40:00Z", endedBy: "PSYCHOLOGIST", history: true,
  actions: { checkIn: { allowed: false, code: null, reason: null }, start: { allowed: false, code: null, reason: null }, end: { allowed: false, code: null, reason: null } } };
const period = { id: id(2), name: "Semester Genap 2029/2030", startDate: "2030-01-01", endDate: "2030-06-30", assessmentLimit: 3, status: "ACTIVE" };

export type ChatbotMode = "NONE" | "ACTIVE" | "REVOKED" | "EXPIRED" | "UNAVAILABLE" | "loading";

/** Routes every API the harness views call to synthetic data. */
export async function mockAll(page: Page, options: { chatbot?: ChatbotMode } = {}) {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.route("**/api/**", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname, method = request.method();
    if (path.startsWith("/api/chatbot/consent")) {
      const mode = options.chatbot ?? "NONE";
      if (mode === "loading") return; // never answers: loading state
      return route.fulfill({ json: ok({ status: mode, grantId: mode === "NONE" ? null : ids.grant, expiresAt: mode === "NONE" ? null : "2030-02-01T03:00:00Z" }) });
    }
    if (method !== "GET") return route.fulfill({ status: 503, json: { success: false, error: { code: "UNAVAILABLE", message: "Layanan sintetis." } } });
    if (path === "/api/appointments/booking-context") return route.fulfill({ json: ok({ canBook: true, latestAssessment: { assessmentSessionId: ids.session, completedAt: "2029-12-01T03:00:00Z", reportId: ids.report, reportStatus: "GENERATED" } }) });
    if (path === "/api/appointments") return route.fulfill({ json: ok([appointment(ids.appointment, "CONFIRMED", "2030-01-08T09:00:00+07:00", "2030-01-08T11:00:00+07:00", "Dr. Maya Lestari, M.Psi. (sintetis)"), appointment(ids.appointment2, "PENDING", "2030-01-15T13:00:00+07:00", "2030-01-15T15:00:00+07:00", "Raka Aditya, M.Psi. (sintetis)")]) });
    if (path.match(/^\/api\/appointments\/[^/]+$/)) return route.fulfill({ json: ok({ ...appointment(ids.appointment, "CONFIRMED", "2030-01-08T09:00:00+07:00", "2030-01-08T11:00:00+07:00", "Dr. Maya Lestari, M.Psi. (sintetis)"), participantNote: null, consultationSession: null, cancelledAt: null }) });
    if (path === "/api/consents") return route.fulfill({ json: ok([{ consentId: ids.consent, consentType: "APPOINTMENT_REPORT_ACCESS", reportId: ids.report, targetUserId: ids.psychologist, appointmentId: ids.appointment, grantedAt: "2029-12-01T03:00:00Z", expiresAt: "2030-01-08T11:00:00+07:00", expiredAt: null, revokedAt: null, active: true }]) });
    if (path.match(/^\/api\/psychologists\/[^/]+\/availability$/)) return route.fulfill({ json: ok([
      { availabilityId: id(951), date: url.searchParams.get("date") ?? "2030-01-01", sessionType: "MORNING", startTime: "09:00", endTime: "11:00", status: "AVAILABLE" },
      { availabilityId: id(952), date: url.searchParams.get("date") ?? "2030-01-01", sessionType: "AFTERNOON", startTime: "13:00", endTime: "15:00", status: "AVAILABLE" }]) });
    if (path === "/api/psychologists") return route.fulfill({ json: ok([{ id: ids.psychologist, fullName: "Dr. Maya Lestari, M.Psi. (sintetis)" }]) });
    if (path === "/api/consultations") return route.fulfill({ json: ok({ items: [consultationRow, historyRow], serverNow: "2030-01-01T02:00:00.000Z", policyNotice: null }) });
    if (path.match(/^\/api\/consultations\/[^/]+\/messages$/)) return route.fulfill({ json: ok({ items: [], nextCursor: null, latestCursor: null, canSend: true, serverNow: "2030-01-01T02:00:00.000Z", scheduledEndAt: "2030-01-01T04:00:00.000Z" }) });
    if (path === "/api/psychologist/appointments") return route.fulfill({ json: ok([
      { appointmentId: ids.appointment, status: "PENDING", scheduledStartAt: "2030-01-08T02:00:00Z", scheduledEndAt: "2030-01-08T04:00:00Z", sessionType: "MORNING", participant: { fullName: "Nadia Pramesti (sintetis)", userType: "STUDENT" }, reportId: ids.report, participantNote: "Ingin membahas manajemen stres menjelang ujian.", reportAccess: { active: true, expiresAt: "2030-01-08T04:00:00Z" }, canAccept: true, canReject: true, canCancel: false },
      { appointmentId: ids.appointment2, status: "CONFIRMED", scheduledStartAt: "2030-01-09T06:00:00Z", scheduledEndAt: "2030-01-09T08:00:00Z", sessionType: "AFTERNOON", participant: { fullName: "Bima Saputra (sintetis)", userType: "LECTURER" }, reportId: ids.report, participantNote: null, reportAccess: { active: false, expiresAt: null }, canAccept: false, canReject: false, canCancel: true }]) });
    if (path === "/api/psychologist/availability") return route.fulfill({ json: ok([
      { availabilityId: id(961), date: url.searchParams.get("date") ?? "2030-01-01", sessionType: "MORNING", status: "AVAILABLE" },
      { availabilityId: id(962), date: url.searchParams.get("date") ?? "2030-01-01", sessionType: "AFTERNOON", status: "BOOKED" }]) });
    if (path.startsWith("/api/admin/")) {
      if (path.endsWith("overview")) return route.fulfill({ json: ok({ totalParticipants: 1240, students: 1100, lecturers: 140, activeParticipants: 318, activePsychologists: 6, assessmentsStarted: 412, assessmentsCompleted: 377,
        appointments: [{ status: "PENDING", count: 9 }, { status: "CONFIRMED", count: 21 }, { status: "COMPLETED", count: 64 }], consultations: [{ status: "SCHEDULED", count: 18 }, { status: "IN_PROGRESS", count: 2 }, { status: "COMPLETED", count: 61 }],
        availability: [{ status: "AVAILABLE", count: 44 }, { status: "BOOKED", count: 30 }, { status: "UNAVAILABLE", count: 6 }], activePeriod: period, clinicalIndicatorsEnabled: false }) });
      if (path.endsWith("periods")) return route.fulfill({ json: ok({ items: [period, { ...period, id: id(3), name: "Semester Ganjil 2029/2030", startDate: "2029-08-01", endDate: "2029-12-31", status: "CLOSED" }], nextCursor: null, canCreate: true, activePeriod: period }) });
      if (path.endsWith("psychologists")) return route.fulfill({ json: ok({ items: [{ id: ids.psychologist, name: "Dr. Maya Lestari, M.Psi. (sintetis)", active: true, profile: { professionalTitle: "Psikolog Klinis" }, availability: [{ status: "AVAILABLE", count: 8 }, { status: "BOOKED", count: 5 }, { status: "UNAVAILABLE", count: 1 }] }], nextCursor: null }) });
      if (path.endsWith("appointments")) return route.fulfill({ json: ok({ items: [{ status: "CONFIRMED", scheduledStartAt: "2030-01-08T02:00:00.000Z", scheduledEndAt: "2030-01-08T04:00:00.000Z", psychologistName: "Dr. Maya Lestari, M.Psi. (sintetis)", consultationStatus: "SCHEDULED" }], nextCursor: null }) });
      if (path.endsWith("users")) return route.fulfill({ json: ok({ items: [{ id: id(4), fullName: "Nadia Pramesti (sintetis)", email: "nadia@example.test", role: "PARTICIPANT", userType: "STUDENT", active: true, createdAt: "2029-08-10T02:00:00Z" }], nextCursor: null }) });
      if (path.endsWith("audit-logs")) return route.fulfill({ json: ok({ items: [{ id: id(5), action: "ACCOUNT_STATUS_CHANGED", actorUserId: id(6), targetType: "USER", targetId: id(4), createdAt: "2030-01-02T03:04:00Z", previousValue: { active: true }, newValue: { active: false } }], nextCursor: null }) });
    }
    return route.fulfill({ status: 503, json: { success: false, error: { code: "UNAVAILABLE", message: "Layanan sintetis." } } });
  });
}

/** Every view that is audited and captured, with the harness URL. */
export const views: { name: string; url: string; chatbot?: ChatbotMode }[] = [
  { name: "landing", url: "/?view=landing" },
  { name: "login", url: "/?view=login" },
  { name: "register", url: "/?view=register" },
  { name: "help", url: "/?view=help" },
  { name: "public-privacy", url: "/?view=public-privacy" },
  { name: "dashboard", url: "/?view=dashboard&state=populated" },
  { name: "introduction", url: "/?view=introduction&state=populated" },
  { name: "questionnaire-dass", url: "/?view=questionnaire&state=dass-last" },
  { name: "questionnaire-wemwbs", url: "/?view=questionnaire&state=wemwbs-partial" },
  { name: "questionnaire-review", url: "/?view=questionnaire&state=review" },
  { name: "results", url: "/?view=results&consent=approved-synthetic" },
  { name: "history", url: "/?view=history&state=populated" },
  { name: "chatbot-consent", url: "/?view=chatbot-consent&state=approved-synthetic", chatbot: "NONE" },
  { name: "chatbot-consent-active", url: "/?view=chatbot-consent&state=approved-synthetic", chatbot: "ACTIVE" },
  { name: "chatbot-consent-suspended", url: "/?view=chatbot-consent", chatbot: "ACTIVE" },
  { name: "directory", url: "/participant/psychologists" },
  { name: "booking", url: "/?view=availability" },
  { name: "appointments", url: "/?view=appointments" },
  { name: "privacy", url: "/?view=privacy" },
  { name: "consultations", url: "/?view=consultations&role=participant" },
  { name: "psychologist-dashboard", url: "/?view=psychologist-dashboard" },
  { name: "psychologist-profile", url: "/?view=psychologist-profile&state=complete" },
  { name: "psychologist-consultations", url: "/?view=consultations&role=psychologist" },
  { name: "admin", url: "/?view=admin-full" },
];

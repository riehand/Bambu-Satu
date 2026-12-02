/**
 * Candidate, pure chatbot-sharing consent rules. LOCAL ONLY; not deployed.
 *
 * This file does not authenticate requests, store grants, implement revocation,
 * authorize a Supabase role, or expose any data to Chatbot. The caller of a
 * future approved service MUST supply trusted, freshly verified identities,
 * an authoritative grant, and an authoritative assessment result.
 */
import { z } from "zod";
import { chatbotAssessmentResultV1Schema } from "./assessment-result-contract";

export const CHATBOT_SHARING_POLICY_VERSION = "chatbot-assessment-sharing-v1" as const;
export const CHATBOT_SHARING_RECIPIENT = "WELLBEING_CHATBOT_BACKEND" as const;
export const CHATBOT_SHARING_PURPOSE = "PERSONAL_WELLBEING_SUPPORT" as const;
export const CHATBOT_SHARING_SCOPE = "ASSESSMENT_RESULT_V1" as const;

// These are explanatory draft words, not institutional approval or actual UI consent.
export const CHATBOT_SHARING_CONSENT_TEXT =
  "Saya mengizinkan layanan chatbot WellBeing Hub membaca skor dan kategori DASS-21, " +
  "skor WEMWBS, tanggal asesmen, serta status laporan dari asesmen yang saya pilih " +
  "untuk mendukung percakapan kesejahteraan pribadi. Izin ini tidak mencakup " +
  "jawaban kuesioner, berkas PDF, atau informasi kontak saya. " +
  "Saya dapat mencabut izin untuk akses berikutnya. Chatbot bukan alat diagnosis.";

/**
 * Future approved backend would persist an equivalent purpose-specific record.
 * Not the existing psychologist-scoped Prisma `Consent` record.
 */
export const chatbotSharingGrantV1Schema = z.strictObject({
  consentId: z.string().uuid(),
  participantId: z.string().uuid(),
  assessmentSessionId: z.string().uuid(),
  reportId: z.string().uuid(),
  recipient: z.literal(CHATBOT_SHARING_RECIPIENT),
  purpose: z.literal(CHATBOT_SHARING_PURPOSE),
  scope: z.literal(CHATBOT_SHARING_SCOPE),
  policyVersion: z.literal(CHATBOT_SHARING_POLICY_VERSION),
  grantedAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
  revokedAt: z.string().datetime({ offset: true }).nullable(),
  expiredAt: z.string().datetime({ offset: true }).nullable(),
});

export type ChatbotSharingGrantV1 = z.infer<typeof chatbotSharingGrantV1Schema>;

export type ChatbotDisclosureDecision =
  | { allowed: true; code: "ALLOWED" }
  | {
      allowed: false;
      code:
        | "UNTRUSTED_CONTEXT"
        | "RESULT_INVALID"
        | "NO_VALID_GRANT"
        | "SUBJECT_MISMATCH"
        | "RESOURCE_MISMATCH"
        | "GRANT_NOT_ACTIVE";
    };

export type ChatbotDisclosureCheck = {
  /** From the verified Supabase request, NEVER from a client-supplied user ID. */
  verifiedParticipantId: string;
  /** From the verified recipient service identity, not from JSON input. */
  recipient: string;
  purpose: string;
  /** Server clock. */
  now: Date;
  /** Result returned by an authorized, participant-scoped server reader. */
  result: unknown;
  /** Fresh, trusted backend read of a purpose-specific grant; null by default. */
  grant: unknown | null;
};

/** Pure decision only; NOT sufficient to authorize any real API/database access. */
export function evaluateChatbotDisclosureV1(
  input: ChatbotDisclosureCheck,
): ChatbotDisclosureDecision {
  if (!z.string().uuid().safeParse(input.verifiedParticipantId).success ||
      input.recipient !== CHATBOT_SHARING_RECIPIENT ||
      input.purpose !== CHATBOT_SHARING_PURPOSE ||
      !(input.now instanceof Date) || !Number.isFinite(input.now.getTime())) {
    return { allowed: false, code: "UNTRUSTED_CONTEXT" };
  }

  const parsedResult = chatbotAssessmentResultV1Schema.safeParse(input.result);
  if (!parsedResult.success) return { allowed: false, code: "RESULT_INVALID" };
  const result = parsedResult.data;
  if (result.subjectUserId !== input.verifiedParticipantId) {
    return { allowed: false, code: "SUBJECT_MISMATCH" };
  }

  const parsedGrant = chatbotSharingGrantV1Schema.safeParse(input.grant);
  if (!parsedGrant.success) return { allowed: false, code: "NO_VALID_GRANT" };
  const grant = parsedGrant.data;
  if (grant.participantId !== result.subjectUserId) {
    return { allowed: false, code: "SUBJECT_MISMATCH" };
  }
  if (grant.assessmentSessionId !== result.assessmentSessionId ||
      grant.reportId !== result.report.reportId) {
    return { allowed: false, code: "RESOURCE_MISMATCH" };
  }

  const grantedAt = Date.parse(grant.grantedAt);
  const expiresAt = Date.parse(grant.expiresAt);
  const now = input.now.getTime();
  // Revoke/expire markers deny regardless of timestamp to fail closed if
  // upstream clock data or sequencing is unexpectedly inconsistent.
  if (expiresAt <= grantedAt || grantedAt > now || now >= expiresAt ||
      grant.revokedAt !== null || grant.expiredAt !== null) {
    return { allowed: false, code: "GRANT_NOT_ACTIVE" };
  }
  return { allowed: true, code: "ALLOWED" };
}

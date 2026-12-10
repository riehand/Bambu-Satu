import "server-only";
import { z } from "zod";
import {
  projectChatbotAssessmentResultV1,
  type ChatbotAssessmentResultV1,
  type StoredAssessmentResultSource,
} from "./assessment-result-contract";
import {
  mapChatbotConsentPersistenceRowV1,
  type ChatbotConsentPersistenceRow,
} from "./consent-persistence-mapper";
import {
  CHATBOT_SHARING_PURPOSE,
  CHATBOT_SHARING_RECIPIENT,
  evaluateChatbotDisclosureV1,
} from "./sharing-consent-policy";

/**
 * STAGE 6 LOCAL REFERENCE ONLY. Not connected to a route, production DB,
 * Supabase Auth, a machine principal or the Flutter application.
 *
 * The future adapter MUST provide a verified subject and verified backend
 * recipient from server-side authentication, NEVER from request JSON.
 */
export type Stage6VerifiedContext = {
  participantId: string;
  recipient: string;
  purpose: string;
  now: Date;
};

export type Stage6AuditDecision = "ALLOWED" | "DENIED";
export type Stage6AuditReason =
  | "ALLOWED"
  | "NO_ACTIVE_GRANT"
  | "INVALID_GRANT"
  | "RESULT_UNAVAILABLE"
  | "POLICY_DENIED";

export type Stage6DisclosureAudit = {
  participantId: string;
  assessmentSessionId: string;
  consentId: string | null;
  recipient: typeof CHATBOT_SHARING_RECIPIENT;
  purpose: typeof CHATBOT_SHARING_PURPOSE;
  decision: Stage6AuditDecision;
  reason: Stage6AuditReason;
  occurredAt: Date;
};

export type Stage6DisclosureTransaction = {
  /** Must read the current grant and lock it until the transaction commits. */
  findOpenGrantForUpdate(input: {
    participantId: string;
    assessmentSessionId: string;
    recipient: typeof CHATBOT_SHARING_RECIPIENT;
  }): Promise<ChatbotConsentPersistenceRow | null>;

  /** Must query by BOTH participantId and assessmentSessionId, status COMPLETED. */
  findCompletedAssessment(input: {
    participantId: string;
    assessmentSessionId: string;
  }): Promise<StoredAssessmentResultSource | null>;

  /** Audit failures MUST reject/rollback the entire transaction. */
  appendAudit(event: Stage6DisclosureAudit): Promise<void>;
};

export type Stage6DisclosureAdapter = {
  /** Trusted server-side identity adapter, not parameters from a client. */
  resolveVerifiedContext(): Promise<Stage6VerifiedContext>;
  /** Must BEGIN/COMMIT/ROLLBACK and keep row lock through audit + commit. */
  withTransaction<T>(work: (tx: Stage6DisclosureTransaction) => Promise<T>): Promise<T>;
};

export type Stage6DisclosureResponse =
  | { allowed: true; result: ChatbotAssessmentResultV1 }
  | { allowed: false; code: "DENIED" };

/**
 * Minimal reference flow: verify server actor -> lock grant -> read owned result
 * -> evaluate existing Stage 4 policy -> audit decision -> commit -> return.
 * Never expose this function to Flutter without a separately reviewed adapter.
 */
export async function evaluateAuditedChatbotDisclosureStage6(
  assessmentSessionId: string,
  adapter: Stage6DisclosureAdapter,
): Promise<Stage6DisclosureResponse> {
  if (!z.string().uuid().safeParse(assessmentSessionId).success) {
    throw new Error("INVALID_ASSESSMENT_SESSION_ID");
  }

  const context = await adapter.resolveVerifiedContext();
  if (!z.string().uuid().safeParse(context.participantId).success ||
      context.recipient !== CHATBOT_SHARING_RECIPIENT ||
      context.purpose !== CHATBOT_SHARING_PURPOSE ||
      !(context.now instanceof Date) || !Number.isFinite(context.now.getTime())) {
    // No trustworthy subject exists for a subject-scoped disclosure audit.
    // A future gateway must log authentication failures separately.
    throw new Error("UNTRUSTED_DISCLOSURE_CONTEXT");
  }

  return adapter.withTransaction(async tx => {
    const record = {
      participantId: context.participantId,
      assessmentSessionId,
      recipient: CHATBOT_SHARING_RECIPIENT,
      purpose: CHATBOT_SHARING_PURPOSE,
      occurredAt: context.now,
    } as const;

    async function denied(reason: Exclude<Stage6AuditReason, "ALLOWED">, consentId: string | null): Promise<Stage6DisclosureResponse> {
      await tx.appendAudit({ ...record, consentId, decision: "DENIED", reason });
      return { allowed: false, code: "DENIED" };
    }

    // A missing/withdrawn grant MUST NOT trigger a score read.
    const row = await tx.findOpenGrantForUpdate({
      participantId: context.participantId,
      assessmentSessionId,
      recipient: CHATBOT_SHARING_RECIPIENT,
    });
    if (!row) return denied("NO_ACTIVE_GRANT", null);

    let grant;
    try {
      grant = mapChatbotConsentPersistenceRowV1(row);
    } catch {
      return denied("INVALID_GRANT", z.string().uuid().safeParse(row.id).success ? row.id : null);
    }

    // Block expired, future or terminal grants before reading any scores.
    const now = context.now.getTime();
    if (grant.participantId !== context.participantId ||
        grant.assessmentSessionId !== assessmentSessionId ||
        Date.parse(grant.grantedAt) > now ||
        Date.parse(grant.expiresAt) <= now ||
        grant.revokedAt !== null || grant.expiredAt !== null) {
      return denied("INVALID_GRANT", grant.consentId);
    }

    const source = await tx.findCompletedAssessment({
      participantId: context.participantId,
      assessmentSessionId,
    });
    if (!source || source.participantId !== context.participantId ||
        source.id !== assessmentSessionId) {
      return denied("RESULT_UNAVAILABLE", grant.consentId);
    }

    let result: ChatbotAssessmentResultV1;
    try {
      result = projectChatbotAssessmentResultV1(source);
    } catch {
      return denied("RESULT_UNAVAILABLE", grant.consentId);
    }

    const decision = evaluateChatbotDisclosureV1({
      verifiedParticipantId: context.participantId,
      recipient: context.recipient,
      purpose: context.purpose,
      now: context.now,
      result,
      grant,
    });
    if (!decision.allowed) return denied("POLICY_DENIED", grant.consentId);

    // Audit must succeed before any score is returned. Adapter commits prior
    // to resolving this transaction. Never cache a result across revocation.
    await tx.appendAudit({ ...record, consentId: grant.consentId, decision: "ALLOWED", reason: "ALLOWED" });
    return { allowed: true, result };
  });
}

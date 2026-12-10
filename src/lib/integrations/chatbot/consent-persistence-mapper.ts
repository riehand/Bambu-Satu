/**
 * STAGE 5 PROTOTYPE ONLY. Maps a narrowly selected, trusted PostgreSQL row
 * to the Stage 4 grant schema. Does not access a database or authorize a user.
 *
 * Do not call this from Flutter, a public handler, or an untrusted client.
 * A future approved server must perform identity verification, a fresh
 * participant-scoped DB read and a revocation check for every disclosure.
 */
import {
  chatbotSharingGrantV1Schema,
  type ChatbotSharingGrantV1,
} from "./sharing-consent-policy";

type StoredTime = Date | string | null;

export type ChatbotConsentPersistenceRow = {
  id: string;
  participant_id: string;
  assessment_session_id: string;
  report_id: string;
  recipient: string;
  purpose: string;
  scope: string;
  policy_version: string;
  granted_at: StoredTime;
  expires_at: StoredTime;
  revoked_at: StoredTime;
  expired_at: StoredTime;
};

function asIsoTimestamp(time: StoredTime): string | null {
  if (time === null) return null;
  if (time instanceof Date) {
    if (!Number.isFinite(time.getTime())) throw new Error("CONSENT_TIMESTAMP_INVALID");
    return time.toISOString();
  }
  if (typeof time === "string") return time;
  throw new Error("CONSENT_TIMESTAMP_INVALID");
}

/**
 * Must receive a specific stored row from a trusted service boundary.
 * All fields are validated strictly by the existing Stage 4 schema.
 * NOTE: mapping does not constitute authentication or authorization.
 */
export function mapChatbotConsentPersistenceRowV1(
  row: ChatbotConsentPersistenceRow,
): ChatbotSharingGrantV1 {
  return chatbotSharingGrantV1Schema.parse({
    consentId: row.id,
    participantId: row.participant_id,
    assessmentSessionId: row.assessment_session_id,
    reportId: row.report_id,
    recipient: row.recipient,
    purpose: row.purpose,
    scope: row.scope,
    policyVersion: row.policy_version,
    grantedAt: asIsoTimestamp(row.granted_at),
    expiresAt: asIsoTimestamp(row.expires_at),
    revokedAt: asIsoTimestamp(row.revoked_at),
    expiredAt: asIsoTimestamp(row.expired_at),
  });
}

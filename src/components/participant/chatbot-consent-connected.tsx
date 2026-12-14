"use client";
import { useEffect, useId, useState, useRef } from "react";

import { useI18n } from "@/components/preferences/preference-provider";
import { formatDate } from "@/lib/i18n/format";
import { chatbotConsentResultSchema, type ChatbotConsent as Consent, type ChatbotNotice } from "@/lib/integrations/chatbot/consent-contract";
type Status = Consent["status"];
type Props = { sessionId: string; reportId: string; sharingEnabled?: boolean; notice?: ChatbotNotice | null };
const STATUSES: readonly Status[] = ["NONE", "ACTIVE", "REVOKED", "EXPIRED", "UNAVAILABLE"];
const endpoint = "/api/chatbot/consent";
async function requestConsent(url: string, options: RequestInit): Promise<Consent> {
  const response = await fetch(url, { ...options, cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("CONSENT_UNAVAILABLE");
  const body = await response.json();
  if (!body?.success || !STATUSES.includes(body.data?.status)) throw new Error("CONSENT_UNAVAILABLE");
  return chatbotConsentResultSchema.parse(body.data);
}
// Always accessible for withdrawal, including during suspension.
export function ChatbotConsentConnected(props: Props) {
  return <ConsentPanel key={`${props.sessionId}:${props.reportId}`} {...props} />;
}
function ConsentPanel({ sessionId, reportId, sharingEnabled = false, notice = null }: Props) {
  // Interface labels are localized. The disclosure paragraphs and the consent
  // statement belong to policy chatbot-assessment-sharing-v1 and the approved
  // notice values come from configuration: both are rendered verbatim. Every
  // disclosure stays visible before the consent controls; nothing is collapsed.
  const { t, locale } = useI18n();
  const c = t.participant.chatbot;
  const headingId = useId();
  const [state, setState] = useState<Consent | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const requestLock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const p = new URLSearchParams({ sessionId, reportId });
    requestConsent(`${endpoint}?${p}`, { signal: controller.signal }).then((v) => { if (!controller.signal.aborted) { setState(v); setFailed(false); } }).catch(() => { if (!controller.signal.aborted) { setState(null); setFailed(true); } });
    return () => controller.abort();
  }, [sessionId, reportId, refresh]);
  async function mutate(operation: "GRANT" | "REVOKE") {
    if (requestLock.current || !state) return;
    if (operation === "GRANT" && (!sharingEnabled || !notice || !confirmed || !["NONE", "EXPIRED", "REVOKED"].includes(state.status))) return;
    if (operation === "REVOKE" && (!["ACTIVE", "UNAVAILABLE"].includes(state.status) || !state.grantId)) return;
    requestLock.current = true; setBusy(true); setFailed(false);
    const body = operation === "GRANT" ? { operation, sessionId, reportId, affirmative: true, policyVersion: "chatbot-assessment-sharing-v1" } : { operation, sessionId, reportId, expectedGrantId: state.grantId };
    try { setState(await requestConsent(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })); }
    catch { setState(null); setFailed(true); }
    finally { setConfirmed(false); setBusy(false); requestLock.current = false; }
  }
  const tone = state ? state.status : failed ? "UNAVAILABLE" : "LOADING";
  const canGrant = sharingEnabled && notice && state && ["NONE", "EXPIRED", "REVOKED"].includes(state.status);
  const canRevoke = (state?.status === "ACTIVE" || state?.status === "UNAVAILABLE") && state.grantId;
  return <section className="wb-card wb-chatbot" aria-labelledby={headingId}>
    <div className="wb-chatbot-head">
      <div>
        <span className="wb-eyebrow">{c.optional}</span>
        <h2 id={headingId} lang="id">Bagikan hasil asesmen ke chatbot</h2>
      </div>
      <div className="wb-chatbot-state">
        <p className="wb-consent-status" data-status={tone} role="status"><span aria-hidden="true"/>{c.status}: <strong>{state ? c.statuses[state.status] : failed ? c.unavailable : c.loading}</strong></p>
        {state?.expiresAt && <p className="wb-chatbot-expiry">{c.validUntil}: <time dateTime={state.expiresAt}>{formatDate(state.expiresAt, locale, { dateStyle: "medium", timeStyle: "short" })} WIB</time></p>}
      </div>
    </div>
    {locale !== "id" && <p className="wb-chatbot-note" role="note">{c.approvedWording}</p>}
    <div className="wb-chatbot-disclosure" lang="id">
      <p>Izin bersifat opsional dan hanya untuk asesmen ini. Chatbot dapat menerima skor DASS-21 dan kategorinya, skor WEMWBS, identitas akun internal, waktu asesmen serta referensi laporan untuk dukungan kesejahteraan pribadi.</p>
      <p>Jawaban mentah, PDF, dan catatan psikolog tidak dibagikan. Pencabutan menghentikan akses baru; salinan yang sudah diterima tidak otomatis dihapus.</p>
    </div>
    {notice && <dl className="wb-chatbot-terms" aria-label={c.termsTitle}>
      <div><dt>{c.recipient}</dt><dd>{notice.recipient}</dd></div>
      <div><dt>{c.scope}</dt><dd>{notice.processingScope}</dd></div>
      <div><dt>{c.durationLabel}</dt><dd>{c.durationValue(notice.durationSeconds / 86400)}</dd></div>
      <div><dt>{c.retention}</dt><dd>{notice.retention}</dd></div>
      <div><dt>{c.withdrawal}</dt><dd>{notice.withdrawal}</dd></div>
      <div><dt>{c.reference}</dt><dd>{notice.approvalReference}</dd></div>
    </dl>}
    <p className="wb-chatbot-separate" lang="id">Izin ini terpisah dari persetujuan pemrosesan asesmen dan berbagi dengan psikolog. Chatbot menggunakan asesmen terbaru yang masih memiliki izin aktif secara otomatis. Pencabutan izin asesmen ini tidak mencabut izin asesmen lainnya. Chatbot masih dapat menggunakan asesmen sebelumnya apabila izinnya masih aktif.</p>
    {(!sharingEnabled || !notice) && <p className="wb-chatbot-disabled">{c.disabled}</p>}
    {canGrant && <div className="wb-chatbot-action">
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> <span lang="id">Saya memahami dan menyetujui tujuan serta ruang lingkup berbagi hasil asesmen.</span></label>
      <button type="button" className="wb-button" disabled={!confirmed || busy} onClick={() => void mutate("GRANT")}>{c.grant}</button>
    </div>}
    {failed && <p className="wb-error" role="alert">{c.failed}</p>}
    <div className="wb-chatbot-foot">
      {canRevoke && <button type="button" className="wb-button secondary" disabled={busy} onClick={() => void mutate("REVOKE")}>{c.revoke}</button>}
      <button type="button" className="wb-link-button" disabled={busy} onClick={() => { setState(null); setConfirmed(false); setRefresh((v) => v + 1); }}>{c.reload}</button>
    </div>
  </section>;
}

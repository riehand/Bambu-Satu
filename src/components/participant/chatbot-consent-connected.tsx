"use client";
import { useEffect, useState, useRef } from "react";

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
  // notice values come from configuration: both are rendered verbatim.
  const { t, locale } = useI18n();
  const c = t.participant.chatbot;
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
  return <section className="space-y-4 rounded-xl border p-5" aria-label={c.region}>
    <h2 className="text-lg font-semibold" lang="id">Bagikan hasil asesmen ke chatbot</h2>
    {locale !== "id" && <p className="text-sm" role="note">{c.approvedWording}</p>}
    <p className="text-sm" lang="id">Izin bersifat opsional dan hanya untuk asesmen ini. Chatbot dapat menerima skor DASS-21 dan kategorinya, skor WEMWBS, identitas akun internal, waktu asesmen serta referensi laporan untuk dukungan kesejahteraan pribadi.</p>
    <p className="text-sm" lang="id">Jawaban mentah, PDF, dan catatan psikolog tidak dibagikan. Pencabutan menghentikan akses baru; salinan yang sudah diterima tidak otomatis dihapus.</p>
    {notice && <div className="space-y-2 text-sm"><p>{c.recipient}: {notice.recipient}</p><p>{c.scope}: {notice.processingScope}</p><p>{c.duration(notice.durationSeconds / 86400)}</p><p>{c.retention}: {notice.retention}</p><p>{c.withdrawal}: {notice.withdrawal}</p><p>{c.reference}: {notice.approvalReference}</p></div>}
    {(!sharingEnabled || !notice) && <p className="text-sm">{c.disabled}</p>}
    <p className="text-sm" lang="id">Izin ini terpisah dari persetujuan pemrosesan asesmen dan berbagi dengan psikolog. Chatbot menggunakan asesmen terbaru yang masih memiliki izin aktif secara otomatis. Pencabutan izin asesmen ini tidak mencabut izin asesmen lainnya. Chatbot masih dapat menggunakan asesmen sebelumnya apabila izinnya masih aktif.</p>
    <p className="text-sm" role="status">{c.status}: {state ? c.statuses[state.status] : failed ? c.unavailable : c.loading}</p>
    {state?.expiresAt && <p className="text-sm">{c.validUntil}: <time dateTime={state.expiresAt}>{formatDate(state.expiresAt, locale, { dateStyle: "medium", timeStyle: "medium" })} WIB</time></p>}
    {sharingEnabled && notice && state && ["NONE", "EXPIRED", "REVOKED"].includes(state.status) && <><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> <span lang="id">Saya memahami dan menyetujui tujuan serta ruang lingkup berbagi hasil asesmen.</span></label><button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={!confirmed || busy} onClick={() => void mutate("GRANT")}>{c.grant}</button></>}
    {(state?.status === "ACTIVE" || state?.status === "UNAVAILABLE") && state.grantId && <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={busy} onClick={() => void mutate("REVOKE")}>{c.revoke}</button>}
    {failed && <p className="text-sm" role="alert">{c.failed}</p>}
    <button type="button" className="block text-sm underline disabled:opacity-50" disabled={busy} onClick={() => { setState(null); setConfirmed(false); setRefresh((v) => v + 1); }}>{c.reload}</button>
  </section>;
}

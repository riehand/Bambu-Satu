"use client";
import { useEffect, useState, useRef } from "react";

import { chatbotConsentResultSchema, type ChatbotConsent as Consent, type ChatbotNotice } from "@/lib/integrations/chatbot/consent-contract";
import { encodeChatbotSelection } from "@/lib/integrations/chatbot/explicit-selection";
type Status = Consent["status"];
type Props = { sessionId: string; reportId: string; sharingEnabled?: boolean; notice?: ChatbotNotice | null };
const labels: Record<Status, string> = { NONE: "Belum diberikan", ACTIVE: "Aktif", REVOKED: "Dicabut", EXPIRED: "Kedaluwarsa", UNAVAILABLE: "Tidak tersedia" };
const endpoint = "/api/chatbot/consent";
async function requestConsent(url: string, options: RequestInit): Promise<Consent> {
  const response = await fetch(url, { ...options, cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("CONSENT_UNAVAILABLE");
  const body = await response.json();
  if (!body?.success || !Object.hasOwn(labels, body.data?.status ?? "")) throw new Error("CONSENT_UNAVAILABLE");
  return chatbotConsentResultSchema.parse(body.data);
}
// Always accessible for withdrawal, including during suspension.
export function ChatbotConsentConnected(props: Props) {
  return <ConsentPanel key={`${props.sessionId}:${props.reportId}`} {...props} />;
}
function ConsentPanel({ sessionId, reportId, sharingEnabled = false, notice = null }: Props) {
  const [state, setState] = useState<Consent | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const requestLock = useRef(false);
  const selectionRequest = useRef<AbortController | null>(null);
  const [selectionFeedback, setSelectionFeedback] = useState("");
  useEffect(() => () => selectionRequest.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const p = new URLSearchParams({ sessionId, reportId });
    requestConsent(`${endpoint}?${p}`, { signal: controller.signal }).then((v) => { if (!controller.signal.aborted) { setState(v); setFailed(false); } }).catch(() => { if (!controller.signal.aborted) { setState(null); setFailed(true); } });
    return () => controller.abort();
  }, [sessionId, reportId, refresh]);
  async function copySelection() {
    if(requestLock.current || !sharingEnabled || !notice || state?.status!=="ACTIVE")return;
    requestLock.current=true;setBusy(true);setSelectionFeedback("");
    const controller=new AbortController();selectionRequest.current=controller;
    try {
      const fresh=await requestConsent(`${endpoint}?${new URLSearchParams({sessionId,reportId})}`,{signal:controller.signal});
      if(controller.signal.aborted)return;
      setState(fresh);
      if(fresh.status!=="ACTIVE")throw Error("SELECTION_UNAVAILABLE");
      await navigator.clipboard.writeText(encodeChatbotSelection(sessionId,reportId));
      if(!controller.signal.aborted)setSelectionFeedback("Referensi asesmen ini disalin. Tempel pada pemilih asesmen di aplikasi chatbot; referensi tidak berisi skor dan bukan izin akses.");
    } catch {if(!controller.signal.aborted)setSelectionFeedback("Referensi tidak dapat disalin. Muat ulang status izin dan coba lagi; tidak ada asesmen lain yang dipilih.");}
    finally {requestLock.current=false;if(!controller.signal.aborted)setBusy(false);}
  }
  async function mutate(operation: "GRANT" | "REVOKE") {
    if (requestLock.current || !state) return;
    if (operation === "GRANT" && (!sharingEnabled || !notice || !confirmed || !["NONE", "EXPIRED", "REVOKED"].includes(state.status))) return;
    if (operation === "REVOKE" && (!["ACTIVE", "UNAVAILABLE"].includes(state.status) || !state.grantId)) return;
    requestLock.current = true; setBusy(true); setFailed(false); setSelectionFeedback("");
    const body = operation === "GRANT" ? { operation, sessionId, reportId, affirmative: true, policyVersion: "chatbot-assessment-sharing-v1" } : { operation, sessionId, reportId, expectedGrantId: state.grantId };
    try { setState(await requestConsent(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })); }
    catch { setState(null); setFailed(true); }
    finally { setConfirmed(false); setBusy(false); requestLock.current = false; }
  }
  return <section className="space-y-4 rounded-xl border p-5" aria-label="Izin berbagi hasil asesmen">
    <h2 className="text-lg font-semibold">Bagikan hasil asesmen ke chatbot</h2>
    <p className="text-sm">Izin bersifat opsional dan hanya untuk asesmen ini. Chatbot dapat menerima skor DASS-21 dan kategorinya, skor WEMWBS, identitas akun internal, waktu asesmen serta referensi laporan untuk dukungan kesejahteraan pribadi.</p>
    <p className="text-sm">Jawaban mentah, PDF, dan catatan psikolog tidak dibagikan. Pencabutan menghentikan akses baru; salinan yang sudah diterima tidak otomatis dihapus.</p>
    {notice && <div className="space-y-2 text-sm"><p>Penerima: {notice.recipient}</p><p>Ruang lingkup pemrosesan: {notice.processingScope}</p><p>Durasi izin baru: {notice.durationSeconds} detik sejak pemberian izin.</p><p>Retensi: {notice.retention}</p><p>Ketentuan pencabutan: {notice.withdrawal}</p><p>Referensi persetujuan: {notice.approvalReference}</p></div>}
    {(!sharingEnabled || !notice) && <p className="text-sm">Pemberian izin baru dinonaktifkan. Status dan pencabutan izin tetap tersedia. Pengelola harus menyetujui penerima, pemrosesan, durasi, serta retensi sebelum membuka berbagi. Penghentian akses chatbot secara menyeluruh juga memerlukan penonaktifan kebijakan database oleh pengelola.</p>}
    <p className="text-sm">Izin ini terpisah dari persetujuan pemrosesan asesmen dan berbagi dengan psikolog. Pencabutan berlaku untuk asesmen ini; izin asesmen lain tidak ikut dicabut.</p>
    <p className="text-sm" role="status">Status: {state ? labels[state.status] : failed ? "Tidak tersedia" : "Memuat..."}</p>
    {state?.expiresAt && <p className="text-sm">Berlaku hingga: <time dateTime={state.expiresAt}>{new Date(state.expiresAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</time></p>}
    {sharingEnabled && notice && state && ["NONE", "EXPIRED", "REVOKED"].includes(state.status) && <><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> Saya memahami dan menyetujui tujuan serta ruang lingkup berbagi hasil asesmen.</label><button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={!confirmed || busy} onClick={() => void mutate("GRANT")}>Berikan izin</button></>}
    {(state?.status === "ACTIVE" || state?.status === "UNAVAILABLE") && state.grantId && <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={busy} onClick={() => void mutate("REVOKE")}>Cabut izin</button>}
    {sharingEnabled && notice && state?.status === "ACTIVE" && <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={busy} onClick={() => void copySelection()}>Salin referensi asesmen ini untuk chatbot</button>}
    {selectionFeedback && <p className="text-sm" role="status">{selectionFeedback}</p>}
    {failed && <p className="text-sm" role="alert">Status izin tidak dapat dikonfirmasi. Muat ulang status sebelum mencoba lagi.</p>}
    <button type="button" className="block text-sm underline disabled:opacity-50" disabled={busy} onClick={() => { setState(null); setConfirmed(false); setRefresh((v) => v + 1); }}>Muat ulang status</button>
  </section>;
}

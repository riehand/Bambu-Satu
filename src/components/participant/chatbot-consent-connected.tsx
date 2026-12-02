"use client";
import { useEffect, useState, useRef } from "react";

type Status = "NONE" | "ACTIVE" | "REVOKED" | "EXPIRED" | "UNAVAILABLE";
type Consent = { grantId: string | null; status: Status; expiresAt: string | null };
type Props = { sessionId: string; reportId: string };
const labels: Record<Status, string> = { NONE: "Belum diberikan", ACTIVE: "Aktif", REVOKED: "Dicabut", EXPIRED: "Kedaluwarsa", UNAVAILABLE: "Tidak tersedia" };
const endpoint = "/api/chatbot/consent";
async function requestConsent(url: string, options: RequestInit): Promise<Consent> {
  const response = await fetch(url, { ...options, cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("CONSENT_UNAVAILABLE");
  const body = await response.json();
  if (!body?.success || !Object.hasOwn(labels, body.data?.status ?? "")) throw new Error("CONSENT_UNAVAILABLE");
  return body.data as Consent;
}
// Mount only behind server-side chatbotSharingEnabled(), after approved notice review.
export function ChatbotConsentConnected(props: Props) {
  return <ConsentPanel key={`${props.sessionId}:${props.reportId}`} {...props} />;
}
function ConsentPanel({ sessionId, reportId }: Props) {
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
    if (operation === "GRANT" && (!confirmed || !["NONE", "EXPIRED", "REVOKED"].includes(state.status))) return;
    if (operation === "REVOKE" && (state.status !== "ACTIVE" || !state.grantId)) return;
    requestLock.current = true; setBusy(true); setFailed(false);
    const body = operation === "GRANT" ? { operation, sessionId, reportId, affirmative: true, policyVersion: "chatbot-assessment-sharing-v1" } : { operation, sessionId, reportId, expectedGrantId: state.grantId };
    try { setState(await requestConsent(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })); }
    catch { setState(null); setFailed(true); }
    finally { setConfirmed(false); setBusy(false); requestLock.current = false; }
  }
  return <section className="space-y-4 rounded-xl border p-5" aria-label="Izin berbagi hasil asesmen">
    <h2 className="text-lg font-semibold">Bagikan hasil asesmen ke chatbot</h2>
    <p className="text-sm">Izin bersifat opsional dan hanya untuk asesmen ini. Chatbot dapat menerima skor DASS-21 dan kategorinya, skor WEMWBS, identitas akun internal, waktu asesmen serta referensi laporan untuk dukungan kesejahteraan pribadi.</p>
    <p className="text-sm">Jawaban mentah, PDF, dan catatan psikolog tidak dibagikan. Pencabutan menghentikan akses baru; salinan yang sudah diterima tidak otomatis dihapus.</p>
    <p className="text-sm" role="status">Status: {state ? labels[state.status] : failed ? "Tidak tersedia" : "Memuat..."}</p>
    {state?.expiresAt && <p className="text-sm">Berlaku hingga: <time dateTime={state.expiresAt}>{new Date(state.expiresAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</time></p>}
    {state && ["NONE", "EXPIRED", "REVOKED"].includes(state.status) && <><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> Saya memahami dan menyetujui tujuan serta ruang lingkup berbagi hasil asesmen.</label><button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={!confirmed || busy} onClick={() => void mutate("GRANT")}>Berikan izin</button></>}
    {state?.status === "ACTIVE" && <button type="button" className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={busy} onClick={() => void mutate("REVOKE")}>Cabut izin</button>}
    {failed && <p className="text-sm" role="alert">Status izin tidak dapat dikonfirmasi. Muat ulang status sebelum mencoba lagi.</p>}
    <button type="button" className="block text-sm underline disabled:opacity-50" disabled={busy} onClick={() => { setState(null); setConfirmed(false); setRefresh((v) => v + 1); }}>Muat ulang status</button>
  </section>;
}

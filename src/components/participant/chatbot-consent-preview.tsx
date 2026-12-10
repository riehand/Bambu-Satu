"use client";

import { useState } from "react";

// Local design candidate only. Do not mount on production routes or bind to a
// hosted mutation until the institution approves the disclosure and duration.
export type ChatbotConsentPreviewState = {
  grantId: string | null;
  status: "NONE" | "ACTIVE" | "REVOKED" | "EXPIRED" | "UNAVAILABLE";
  expiresAt: string | null;
};
type Props = {
  state: ChatbotConsentPreviewState;
  onGrant: () => Promise<void>;
  onRevoke: (expectedGrantId: string) => Promise<void>;
};
export function ChatbotConsentPreview({ state, onGrant, onRevoke }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = state.status === "ACTIVE";
  const canGrant = ["NONE", "REVOKED", "EXPIRED"].includes(state.status);
  async function change(operation: "grant" | "revoke") {
    if (busy || (operation === "grant" && (!confirmed || !canGrant)) ||
      (operation === "revoke" && (!active || !state.grantId))) return;
    setBusy(true);
    setFailed(false);
    try {
      if (operation === "grant") await onGrant();
      else if (state.grantId) await onRevoke(state.grantId);
    } catch {
      setFailed(true);
    } finally {
      setConfirmed(false);
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border p-5" aria-label="Pratinjau izin berbagi hasil asesmen">
      <p className="text-xs font-medium">Pratinjau lokal — belum disetujui untuk penggunaan nyata</p>
      <h2 className="text-lg font-semibold">Bagikan hasil asesmen ke chatbot</h2>
      <p className="text-sm">Izin ini hanya untuk hasil asesmen yang dipilih. Chatbot dapat menerima skor DASS-21, kategori skornya, skor WEMWBS, identitas akun internal, waktu asesmen, dan referensi laporan untuk dukungan kesejahteraan pribadi.</p>
      <p className="text-sm">Jawaban mentah dan PDF tidak dibagikan. Hasil ini bukan diagnosis klinis. Izin dapat dicabut untuk menghentikan akses baru; pencabutan tidak otomatis menghapus salinan yang sudah diterima.</p>
      <p className="text-sm">Durasi simulasi: 1 jam. Kebijakan retensi dan pemrosesan sebenarnya masih memerlukan persetujuan.</p>
      <p role="status" className="text-sm font-medium">Status: {({NONE:"Belum diberikan",ACTIVE:"Aktif",REVOKED:"Dicabut",EXPIRED:"Kedaluwarsa",UNAVAILABLE:"Tidak tersedia"})[state.status]}</p>
      {state.expiresAt && <p className="text-sm">Berlaku hingga: <time dateTime={state.expiresAt}>{new Date(state.expiresAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</time></p>}
      {canGrant && <>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} /> Saya memahami tujuan dan ruang lingkup izin simulasi ini.</label>
        <button type="button" disabled={busy || !confirmed} onClick={() => void change("grant")} className="rounded-lg border px-4 py-2 font-medium disabled:opacity-50">Berikan izin (simulasi)</button>
      </>}
      {active && <button type="button" disabled={busy || !state.grantId} onClick={() => void change("revoke")} className="rounded-lg border px-4 py-2 font-medium disabled:opacity-50">Cabut izin (simulasi)</button>}
      {failed && <p role="alert" className="text-sm">Perubahan belum terkonfirmasi. Perbarui status sebelum mencoba lagi.</p>}
    </section>
  );
}

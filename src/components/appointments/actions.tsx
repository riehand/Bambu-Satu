"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AppointmentView } from "@/lib/appointments/runtime";

type Item = Pick<AppointmentView, "appointmentId" | "status" | "canCancel" | "canAccept" | "canReject" | "cancelDeadline" | "cancellationReason">;
export function AppointmentActions({ item, role, psychologistId, onUpdated }: { item: Item; role: "PARTICIPANT" | "PSYCHOLOGIST"; psychologistId?: string; onUpdated: (item: AppointmentView) => void }) {
 const [operation, setOperation] = useState<"ACCEPT" | "REJECT" | "CANCEL" | "RESCHEDULE" | null>(null);
 const [reason, setReason] = useState("");
 const [pending, setPending] = useState(false);
 const [error, setError] = useState("");
 const [message, setMessage] = useState("");
 const router = useRouter();
 const busy = useRef(false);
 const dialog = useRef<HTMLDialogElement>(null);
 useEffect(() => { if (operation) dialog.current?.showModal(); else dialog.current?.close(); }, [operation]);
 const open = (action: NonNullable<typeof operation>) => { setReason(""); setError(""); setOperation(action); };
 async function submit() {
  if (busy.current || !operation) return;
  if (role === "PSYCHOLOGIST" && operation === "CANCEL" && !reason.trim()) { setError("Alasan pembatalan wajib diisi."); return; }
  busy.current = true; setPending(true); setError(""); setMessage("");
  try {
   const response = await fetch(`/api/appointments/${item.appointmentId}/action`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: operation === "RESCHEDULE" ? "CANCEL" : operation, reason: reason.trim() || undefined }) });
   const result = await response.json();
   if (!response.ok || !result.success || result.data?.appointmentId !== item.appointmentId) {
    const code = result.error?.code;
    throw new Error(code === "CANCELLATION_DEADLINE_PASSED" ? "Batas waktu tindakan telah lewat. Muat ulang janji." : code === "APPOINTMENT_STATE_CONFLICT" ? "Status janji sudah berubah. Muat ulang janji." : result.error?.message || "Perubahan belum dapat dipastikan. Muat ulang janji sebelum mencoba kembali.");
   }
   onUpdated(result.data);
   setMessage(operation === "ACCEPT" ? "Permintaan diterima. Janji dikonfirmasi." : operation === "REJECT" ? "Permintaan ditolak. Izin laporan khusus janji telah berakhir." : "Janji dibatalkan. Izin laporan khusus janji telah berakhir.");
   if (operation === "RESCHEDULE" && psychologistId) router.push(`/participant/psychologists/${psychologistId}`);
   setOperation(null);
  } catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan belum dapat dipastikan. Muat ulang janji."); }
  finally { busy.current = false; setPending(false); }
 }
 return <div>
  {item.cancellationReason && <p>Alasan pembatalan: {item.cancellationReason}</p>}
  {role === "PARTICIPANT" && item.cancelDeadline && ["PENDING", "CONFIRMED"].includes(item.status) && <p>Batas pembatalan: {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(item.cancelDeadline))} WIB. {item.canCancel === false && "Pembatalan tidak tersedia; kurang dari 24 jam sebelum sesi."}</p>}
  {item.canCancel === undefined && <p className="wb-muted">Tindakan lifecycle belum tersedia pada backend ini.</p>}
  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
   {role === "PSYCHOLOGIST" && item.canAccept && <button className="ph-button" disabled={pending} onClick={() => open("ACCEPT")}>Terima permintaan</button>}
   {role === "PSYCHOLOGIST" && item.canReject && <button className="ph-button" disabled={pending} onClick={() => open("REJECT")}>Tolak permintaan</button>}
   {item.canCancel && <button className="wb-button secondary ph-button" disabled={pending} onClick={() => open("CANCEL")}>Batalkan janji</button>}
   {role === "PARTICIPANT" && item.canCancel && <button className="wb-button secondary" disabled={pending} onClick={() => open("RESCHEDULE")}>Ubah jadwal</button>}
  </div>
  {message && <p role="status">{message}</p>}
  <dialog ref={dialog} onCancel={event => { if (pending) event.preventDefault(); else setOperation(null); }} aria-labelledby={`action-${item.appointmentId}`} style={{ maxWidth: 520, width: "calc(100% - 32px)", borderRadius: 16, padding: 24 }}>
   <form onSubmit={event => { event.preventDefault(); void submit(); }}>
    <h3 id={`action-${item.appointmentId}`}>{operation === "ACCEPT" ? "Terima permintaan ini?" : operation === "REJECT" ? "Tolak permintaan ini?" : "Batalkan janji ini?"}</h3>
    {operation !== "ACCEPT" && <p>Slot mendatang akan dibuka kembali dan izin laporan khusus janji berakhir. Izin mandiri tetap berlaku. {operation === "RESCHEDULE" && "Pembatalan tidak menjamin tersedianya jadwal pengganti."}</p>}
    {role === "PSYCHOLOGIST" && operation !== "ACCEPT" && <label>Alasan {operation === "CANCEL" ? "(wajib)" : "(opsional)"}<textarea autoFocus required={operation === "CANCEL"} maxLength={500} value={reason} disabled={pending} onChange={event => setReason(event.target.value)}/></label>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="wb-button secondary" disabled={pending} onClick={() => setOperation(null)}>Kembali</button>
    <button type="submit" className="wb-button" disabled={pending}>{pending ? "Menyimpan..." : "Ya, lanjutkan"}</button>
   </form>
  </dialog>
 </div>;
}

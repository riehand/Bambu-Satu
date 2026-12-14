"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AppointmentView } from "@/lib/appointments/runtime";
import { useI18n } from "@/components/preferences/preference-provider";
import { apiErrorMessage } from "@/lib/i18n/api-error";
import { formatDate } from "@/lib/i18n/format";

class ActionError extends Error {}

type Item = Pick<AppointmentView, "appointmentId" | "status" | "canCancel" | "canAccept" | "canReject" | "cancelDeadline" | "cancellationReason">;
export function AppointmentActions({ item, role, psychologistId, onUpdated }: { item: Item; role: "PARTICIPANT" | "PSYCHOLOGIST"; psychologistId?: string; onUpdated: (item: AppointmentView) => void }) {
 const { t, locale } = useI18n();
 const a = t.services.actions;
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
  if (role === "PSYCHOLOGIST" && operation === "CANCEL" && !reason.trim()) { setError(a.reasonRequired); return; }
  busy.current = true; setPending(true); setError(""); setMessage("");
  try {
   const response = await fetch(`/api/appointments/${item.appointmentId}/action`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: operation === "RESCHEDULE" ? "CANCEL" : operation, reason: reason.trim() || undefined }) });
   const result = await response.json();
   if (!response.ok || !result.success || result.data?.appointmentId !== item.appointmentId) {
    const code = result.error?.code;
    throw new ActionError(code === "CANCELLATION_DEADLINE_PASSED" ? a.deadlinePassed : code === "APPOINTMENT_STATE_CONFLICT" ? a.stateConflict : response.ok ? a.unconfirmed : apiErrorMessage(t, locale, result, response.status, a.unconfirmed, t.services.codes));
   }
   onUpdated(result.data);
   setMessage(operation === "ACCEPT" ? a.accepted : operation === "REJECT" ? a.rejected : a.cancelled);
   if (operation === "RESCHEDULE" && psychologistId) router.push(`/participant/psychologists/${psychologistId}`);
   setOperation(null);
  } catch (cause) { setError(cause instanceof ActionError ? cause.message : a.unconfirmed); }
  finally { busy.current = false; setPending(false); }
 }
 return <div>
  {item.cancellationReason && <p>{a.cancellationReason}: {item.cancellationReason}</p>}
  {role === "PARTICIPANT" && item.cancelDeadline && ["PENDING", "CONFIRMED"].includes(item.status) && <p>{a.cancelDeadline(formatDate(item.cancelDeadline, locale, { dateStyle: "medium", timeStyle: "short" }))} {item.canCancel === false && a.cancelUnavailable}</p>}
  {item.canCancel === undefined && <p className="wb-muted">{a.lifecycleUnavailable}</p>}
  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
   {role === "PSYCHOLOGIST" && item.canAccept && <button className="ph-button" disabled={pending} onClick={() => open("ACCEPT")}>{a.accept}</button>}
   {role === "PSYCHOLOGIST" && item.canReject && <button className="ph-button secondary" disabled={pending} onClick={() => open("REJECT")}>{a.reject}</button>}
   {item.canCancel && <button className="wb-button secondary ph-button" disabled={pending} onClick={() => open("CANCEL")}>{a.cancel}</button>}
   {role === "PARTICIPANT" && item.canCancel && <button className="wb-button secondary" disabled={pending} onClick={() => open("RESCHEDULE")}>{a.reschedule}</button>}
  </div>
  {message && <p role="status">{message}</p>}
  <dialog ref={dialog} onCancel={event => { if (pending) event.preventDefault(); else setOperation(null); }} aria-labelledby={`action-${item.appointmentId}`} style={{ maxWidth: 520, width: "calc(100% - 32px)", borderRadius: 16, padding: 24 }}>
   <form onSubmit={event => { event.preventDefault(); void submit(); }}>
    <h3 id={`action-${item.appointmentId}`}>{operation === "ACCEPT" ? a.acceptTitle : operation === "REJECT" ? a.rejectTitle : a.cancelTitle}</h3>
    {operation !== "ACCEPT" && <p>{a.effect} {operation === "RESCHEDULE" && a.rescheduleNote}</p>}
    {role === "PSYCHOLOGIST" && operation !== "ACCEPT" && <label>{a.reason} {operation === "CANCEL" ? a.required : a.optional}<textarea autoFocus required={operation === "CANCEL"} maxLength={500} value={reason} disabled={pending} onChange={event => setReason(event.target.value)}/></label>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="wb-button secondary" disabled={pending} onClick={() => setOperation(null)}>{a.back}</button>
    <button type="submit" className="wb-button" disabled={pending}>{pending ? a.saving : a.confirm}</button>
   </form>
  </dialog>
 </div>;
}

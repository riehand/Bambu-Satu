"use client";
import { BackAction } from "@/components/back-navigation";
import { useAppointmentStatus } from "./list-controls";
import { useI18n } from "@/components/preferences/preference-provider";
import { formatDate, formatTime } from "@/lib/i18n/format";
import { useRef, useState } from "react";

type Detail = { appointmentId: string; status: string; scheduledStartAt: string; scheduledEndAt: string; participantNote: string | null; consultationMethod?: string | null; participant: { fullName: string }; psychologist: { fullName: string }; consultationSession: { status: string } | null };
export function AppointmentDetails({ appointmentId }: { appointmentId: string }) {
  const { t, locale } = useI18n();
  const d = t.services.details;
  const appointmentStatus = useAppointmentStatus();
  const trigger = useRef<HTMLButtonElement>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    if (pending) return;
    setDetail(null);
    setPending(true); setError(false);
    try {
      const response = await fetch(`/api/appointments/${encodeURIComponent(appointmentId)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success || result.data?.appointmentId !== appointmentId) throw new Error("unavailable");
      setDetail(result.data);
    } catch { setError(true); } finally { setPending(false); }
  }
  return <div>
    <button ref={trigger} type="button" className="wb-button secondary ph-button" disabled={pending} aria-expanded={detail !== null} onClick={() => detail ? setDetail(null) : void load()}>{pending ? d.loading : detail ? d.close : d.open}</button>
    {error && <p role="alert">{d.failed}</p>}
    {detail && <div role="region" aria-label={d.region}>
      <BackAction onClick={() => { setDetail(null); trigger.current?.focus(); }}>{d.back}</BackAction>
      <p>{detail.participant.fullName} — {detail.psychologist.fullName}</p>
      <p>{formatDate(detail.scheduledStartAt, locale, { dateStyle: "full", timeStyle: "short" })} WIB</p>
      <p>{d.ends(formatTime(detail.scheduledEndAt, locale))}</p>
      <p>{d.status}: {appointmentStatus(detail.status)} · {d.consultation}: {detail.consultationSession ? t.services.consultationStatus[detail.consultationSession.status] ?? detail.consultationSession.status : d.notAvailable}</p>
      {detail.consultationMethod && <p>{d.method}: {detail.consultationMethod}</p>}
      {detail.participantNote && <p>{d.note}: {detail.participantNote}</p>}
    </div>}
  </div>;
}

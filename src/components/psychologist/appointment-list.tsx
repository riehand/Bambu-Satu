"use client";

import { useEffect, useState } from "react";
import type { AppointmentReportAccess } from "@/lib/reports/contracts";
import { SharedReport } from "./shared-report";
import { useAppointmentStatus, useAppointmentFilter, AppointmentPolicyNotice } from "@/components/appointments/list-controls";
import { useI18n } from "@/components/preferences/preference-provider";
import { formatDate } from "@/lib/i18n/format";
import { AppointmentActions } from "@/components/appointments/actions";
import { AppointmentDetails } from "@/components/appointments/details";

type Appointment = {
 canCancel?: boolean; canAccept?: boolean; canReject?: boolean; cancelDeadline?: string; cancellationReason?: string | null;
  appointmentId: string; status: string; scheduledStartAt: string; scheduledEndAt: string;
  participantNote: string | null; assessmentDate: string | null; sessionType: string;
  participant: { fullName: string; userType: string | null };
  reportAccess: AppointmentReportAccess;
};

function ReportAccess({ access, appointmentId }: { access: AppointmentReportAccess; appointmentId: string }) {
  const r = useI18n().t.psychologist.appointments;
  if (access.status === "AVAILABLE") return <div>
    <p>{access.consentType === "STANDALONE_REPORT_ACCESS" ? r.accessStandalone : r.accessAvailable}</p>
    <SharedReport key={`${appointmentId}:${access.reportId}`} reportId={access.reportId} appointmentId={appointmentId}/>
  </div>;
  return <p>{access.status === "CONSENT_EXPIRED" ? r.consentExpired
    : access.status === "REPORT_UNAVAILABLE" ? r.reportUnavailable
    : r.consentMissing}</p>;
}

export function PsychologistAppointmentList() {
  const { t, locale } = useI18n();
  const r = t.psychologist.appointments;
  const appointmentStatus = useAppointmentStatus();
  const [actionMessage, setActionMessage] = useState("");
  const [items, setItems] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  const { visible, controls } = useAppointmentFilter(items);

  useEffect(() => {
    let active = true;
    void fetch("/api/psychologist/appointments", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("load-failed");
      if (active) setItems(result.data as Appointment[]);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  return <section className="ph-card">
    <div className="ph-section-heading"><div><h2>{r.title}</h2><p>{r.lead}</p></div></div>
    {actionMessage && <p role="status">{actionMessage}</p>}
    <AppointmentPolicyNotice/>{controls}
    {!failed && <button type="button" className="ph-button secondary ph-reload" disabled={loading} onClick={() => { setLoading(true); setRevision(value => value + 1); }}>{r.reload}</button>}
    {failed ? <div><p className="ph-status ph-error" role="status">{r.loadFailed}</p><button className="ph-button" onClick={() => { setFailed(false); setLoading(true); setRevision(value => value + 1); }}>{t.common.retry}</button></div> : loading ? <p className="ph-status" role="status">{r.loading}</p> : visible.length ? <div className="ph-appointments">{visible.map((item) => <article className="ph-appointment" key={item.appointmentId} data-appointment-id={item.appointmentId}><div className="ph-appointment-main"><div className="ph-appointment-title"><strong>{item.participant.fullName}</strong><span className="ph-chip">{appointmentStatus(item.status)}</span></div><small>{item.participant.userType === "STUDENT" ? t.services.userType.STUDENT : item.participant.userType === "LECTURER" ? t.services.userType.LECTURER : t.services.userType.other} · {(t.psychologist.availability.sessions as Record<string, string>)[item.sessionType] ?? item.sessionType}</small><p>{formatDate(item.scheduledStartAt, locale, { dateStyle: "full", timeStyle: "short" })} WIB</p>{item.participantNote && <p>{r.note}: {item.participantNote}</p>}<ReportAccess access={item.reportAccess} appointmentId={item.appointmentId}/></div><div className="ph-appointment-tools"><AppointmentDetails key={`${item.appointmentId}:${item.status}`} appointmentId={item.appointmentId}/><AppointmentActions item={item} role="PSYCHOLOGIST" onUpdated={next => { setActionMessage(r.saved); setItems(current => current.map(row => row.appointmentId === next.appointmentId ? { ...row, ...next } : row)); }}/></div></article>)}</div> : <p className="ph-status">{r.empty}</p>}
  </section>;
}

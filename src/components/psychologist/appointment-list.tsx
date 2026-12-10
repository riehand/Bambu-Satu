"use client";

import { useEffect, useState } from "react";
import type { AppointmentReportAccess } from "@/lib/reports/contracts";
import { SharedReport } from "./shared-report";
import { appointmentStatus, useAppointmentFilter, AppointmentPolicyNotice } from "@/components/appointments/list-controls";
import { AppointmentActions } from "@/components/appointments/actions";
import { AppointmentDetails } from "@/components/appointments/details";

type Appointment = {
 canCancel?: boolean; canAccept?: boolean; canReject?: boolean; cancelDeadline?: string; cancellationReason?: string | null;
  appointmentId: string; status: string; scheduledStartAt: string; scheduledEndAt: string;
  participantNote: string | null; assessmentDate: string | null; sessionType: string;
  participant: { fullName: string; userType: string | null };
  reportAccess: AppointmentReportAccess;
};

const indonesiaTime = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));

function ReportAccess({ access, appointmentId }: { access: AppointmentReportAccess; appointmentId: string }) {
  if (access.status === "AVAILABLE") return <div>
    <p>Akses laporan tersedia{access.consentType === "STANDALONE_REPORT_ACCESS" ? " melalui persetujuan mandiri" : ""}.</p>
    <SharedReport key={`${appointmentId}:${access.reportId}`} reportId={access.reportId} appointmentId={appointmentId}/>
  </div>;
  return <p>{access.status === "CONSENT_EXPIRED" ? "Persetujuan akses laporan telah berakhir."
    : access.status === "REPORT_UNAVAILABLE" ? "Laporan belum tersedia."
    : "Persetujuan akses laporan belum tersedia atau telah dicabut."}</p>;
}

export function PsychologistAppointmentList() {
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
    <div className="ph-section-heading"><div><h2>Janji konsultasi</h2><p>Daftar janji yang ditugaskan kepada Anda. Informasi asesmen hanya dapat dibuka melalui izin laporan yang berlaku.</p></div></div>
    {actionMessage && <p role="status">{actionMessage}</p>}
    <AppointmentPolicyNotice/>{controls}
    {!failed && <button type="button" className="ph-button" disabled={loading} onClick={() => { setLoading(true); setRevision(value => value + 1); }}>Muat ulang janji</button>}
    {failed ? <div><p className="ph-status ph-error" role="status">Daftar janji belum dapat dimuat.</p><button className="ph-button" onClick={() => { setFailed(false); setLoading(true); setRevision(value => value + 1); }}>Coba lagi</button></div> : loading ? <p className="ph-status" role="status">Memuat janji...</p> : visible.length ? <div className="ph-appointments">{visible.map((item) => <article className="ph-appointment" key={item.appointmentId} data-appointment-id={item.appointmentId}><AppointmentDetails key={`${item.appointmentId}:${item.status}`} appointmentId={item.appointmentId}/><AppointmentActions item={item} role="PSYCHOLOGIST" onUpdated={next => { setActionMessage("Perubahan janji tersimpan. Janji terminal dapat dilihat pada Riwayat."); setItems(current => current.map(row => row.appointmentId === next.appointmentId ? { ...row, ...next } : row)); }}/ ><div><strong>{item.participant.fullName}</strong><small>{item.participant.userType === "STUDENT" ? "Mahasiswa" : item.participant.userType === "LECTURER" ? "Dosen" : "Peserta"} · {item.sessionType}</small><p>{indonesiaTime(item.scheduledStartAt)} WIB</p>{item.participantNote && <p>Catatan peserta: {item.participantNote}</p>}<ReportAccess access={item.reportAccess} appointmentId={item.appointmentId}/></div><span>{appointmentStatus(item.status)}</span></article>)}</div> : <p className="ph-status">Tidak ada janji pada filter ini.</p>}
  </section>;
}

"use client";

import Link from "next/link";
import { appointmentStatus, useAppointmentFilter, AppointmentPolicyNotice } from "@/components/appointments/list-controls";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppointmentActions } from "@/components/appointments/actions";
import { AppointmentDetails } from "@/components/appointments/details";

type Appointment = {
 canCancel?: boolean; canAccept?: boolean; canReject?: boolean; cancelDeadline?: string; cancellationReason?: string | null;
  appointmentId: string; status: string; scheduledStartAt: string; scheduledEndAt: string;
  psychologist: { id: string; fullName: string }; sessionType: string; reportId: string; canReconsent: boolean;
};
type Consent = {
  consentId: string; reportId: string; targetUserId: string; appointmentId: string | null;
  consentType: "APPOINTMENT_REPORT_ACCESS" | "STANDALONE_REPORT_ACCESS"; grantedAt: string;
  expiresAt: string | null; expiredAt: string | null; revokedAt: string | null; active: boolean;
};
type BookingContext = { latestAssessment: null | { assessmentSessionId: string; completedAt: string; reportId: string; reportStatus: string }; canBook: boolean };
type Psychologist = { id: string; fullName: string };

const indonesiaTime = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));

export function AppointmentCenter({ privacyOnly = false }: { privacyOnly?: boolean }) {
  const mutation = useRef(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [consents, setConsents] = useState<Consent[]>([]);
  const [context, setContext] = useState<BookingContext | null>(null);
  const [psychologists, setPsychologists] = useState<Psychologist[]>([]);
  const [psychologistId, setPsychologistId] = useState("");
  const [standaloneConsent, setStandaloneConsent] = useState(false);
  const [reconsentChecks, setReconsentChecks] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState("");
  const reading = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [optionsUnavailable, setOptionsUnavailable] = useState(false);

  const { visible, controls } = useAppointmentFilter(appointments);

  const fetchCenterData = useCallback(async () => {
    const read = async (url: string) => {
      const response = await fetch(url, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error("Data janji atau persetujuan belum dapat dimuat.");
      return body.data;
    };
    const [appointments, consents, options] = await Promise.all([
      privacyOnly ? Promise.resolve([]) : read("/api/appointments"), read("/api/consents"),
      Promise.allSettled(privacyOnly ? [read("/api/appointments/booking-context"), read("/api/psychologists?page=1&limit=50")] : [Promise.resolve(null), Promise.resolve([])]),
    ]);
    return {
      appointments: appointments as Appointment[], consents: consents as Consent[],
      context: options[0].status === "fulfilled" ? options[0].value as BookingContext : null,
      psychologists: options[1].status === "fulfilled" ? options[1].value as Psychologist[] : [],
      optionsUnavailable: options.some(result => result.status === "rejected"),
    };
  }, [privacyOnly]);

  const applyCenterData = useCallback((data: Awaited<ReturnType<typeof fetchCenterData>>) => {
    setAppointments(data.appointments);
    setConsents(data.consents);
    setContext(data.context);
    setPsychologists(data.psychologists);
    setOptionsUnavailable(data.optionsUnavailable);
    setLoaded(true);
    setError("");
  }, []);

  const refresh = useCallback(async () => {
    if (reading.current) return;
    reading.current = true; setRefreshing(true);
    try { applyCenterData(await fetchCenterData()); }
    catch (cause) { setLoaded(false); setError(cause instanceof Error ? cause.message : "Data belum dapat dimuat."); }
    finally { reading.current = false; setRefreshing(false); }
  }, [applyCenterData, fetchCenterData]);

  useEffect(() => {
    let active = true;
    reading.current = true;
    void fetchCenterData().then((data) => { if (active) applyCenterData(data); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Data belum dapat dimuat."); })
      .finally(() => { if (active) { setLoading(false); reading.current = false; } });
    return () => { active = false; };
  }, [applyCenterData, fetchCenterData]);

  async function revoke(consent: Consent) {
    if (mutation.current || reading.current) return;
    mutation.current = true;
    setPending(consent.consentId);
    setError(""); setMessage("");
    try {
      const response = await fetch(`/api/consents/${consent.consentId}/revoke`, { method: "POST" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Persetujuan belum dapat dicabut.");
      setConsents((current) => current.map((item) => item.consentId === consent.consentId ? { ...item, revokedAt: result.data.revokedAt, active: false } : item));
      setMessage("Persetujuan dicabut. Janji konsultasi tetap berjalan.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Persetujuan belum dapat dicabut."); }
    finally { mutation.current = false; setPending(""); }
  }

  async function grantStandalone() {
    if (!context?.canBook || !context.latestAssessment || !psychologistId || !standaloneConsent) return;
    if (mutation.current || reading.current) return;
    mutation.current = true;
    setPending("standalone"); setError(""); setMessage("");
    setStandaloneConsent(false);
    try {
      const response = await fetch("/api/consents/psychologist-report", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ assessmentSessionId: context.latestAssessment.assessmentSessionId, reportId: context.latestAssessment.reportId, psychologistId, consent: true }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Persetujuan belum dapat diberikan.");
      setMessage("Akses laporan mandiri diberikan kepada psikolog yang dipilih.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Persetujuan belum dapat diberikan."); }
    finally { mutation.current = false; setPending(""); }
  }

  async function reconsent(appointment: Appointment) {
    if (!reconsentChecks[appointment.appointmentId]) return;
    if (mutation.current || reading.current) return;
    mutation.current = true;
    setPending(appointment.appointmentId); setError(""); setMessage("");
    setReconsentChecks((current) => ({ ...current, [appointment.appointmentId]: false }));
    try {
      const response = await fetch(`/api/appointments/${appointment.appointmentId}/report-consent`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consent: true }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Persetujuan baru belum dapat diberikan.");
      setMessage("Persetujuan laporan baru telah dicatat.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Persetujuan baru belum dapat diberikan."); }
    finally { mutation.current = false; setPending(""); }
  }

  const isActive = (consent: Consent) => consent.active;
  if (loading) return <p className="wb-muted" role="status">Memuat janji konsultasi...</p>;
  if (!loaded) return <div><p className="wb-error" role="alert">{error || "Data janji belum dapat dimuat."}</p><button type="button" className="wb-button secondary" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "Memuat ulang janji..." : "Muat ulang janji"}</button></div>;
  return <div className="wb-appointment-center">
    {error && <p className="wb-error" role="alert">{error}</p>}
    {message && <p className="wb-success" role="status">{message}</p>}
    <button type="button" className="wb-button secondary" disabled={pending !== "" || refreshing} onClick={() => void refresh()}>{refreshing ? "Memuat ulang janji..." : "Muat ulang janji"}</button>

    {!privacyOnly && <section className="wb-card">
      <h2>Janji konsultasi</h2>
      <AppointmentPolicyNotice/>{controls}
      <p><Link href="/participant/psychologists">Cari psikolog dan jadwal</Link> ? <Link href="/participant/privacy">Kelola seluruh izin laporan</Link></p>
      {visible.length ? <div className="wb-appointment-list">{visible.map((appointment) => {
        const grants = consents.filter((item) => item.appointmentId === appointment.appointmentId && item.consentType === "APPOINTMENT_REPORT_ACCESS");
        const grant = grants.find(item => item.active) ?? grants[0];
        const active = grant ? isActive(grant) : false;
        const eligible = appointment.canReconsent;
        return <article className="wb-appointment-row" key={appointment.appointmentId} data-appointment-id={appointment.appointmentId}>
          <AppointmentDetails key={`${appointment.appointmentId}:${appointment.status}`} appointmentId={appointment.appointmentId}/>
          <AppointmentActions item={appointment} role="PARTICIPANT" psychologistId={appointment.psychologist.id} onUpdated={next => {
            setMessage("Perubahan janji tersimpan. Janji terminal dapat dilihat pada Riwayat.");
            setAppointments(current => current.map(row => row.appointmentId === next.appointmentId ? { ...row, ...next } : row));
            if (["CANCELLED", "REJECTED"].includes(next.status)) setConsents(current => current.map(row => row.appointmentId === next.appointmentId ? { ...row, active: false, expiredAt: row.expiredAt ?? next.cancelledAt ?? null } : row));
          }}/>

          <div><h3>{appointment.psychologist.fullName}</h3><p>{indonesiaTime(appointment.scheduledStartAt)} · {appointment.sessionType}</p><small>Status janji: {appointmentStatus(appointment.status)} · Akses laporan {active ? "aktif" : "tidak aktif"}</small></div>
          {grant && active ? <button className="wb-button secondary" type="button" disabled={pending !== "" || refreshing} onClick={() => void revoke(grant)}>Cabut persetujuan laporan</button> : grant && !grant.revokedAt && !grant.expiredAt ? <span className="wb-muted">Akses laporan berakhir pada waktu yang dijadwalkan.</span> : null}
          {grant?.revokedAt && eligible && <div className="wb-reconsent"><label><input type="checkbox" checked={Boolean(reconsentChecks[appointment.appointmentId])} disabled={pending !== "" || refreshing} onChange={(event) => setReconsentChecks((current) => ({ ...current, [appointment.appointmentId]: event.target.checked }))}/>Saya setuju kembali membagikan laporan ini kepada {appointment.psychologist.fullName} untuk janji ini.</label><button className="wb-button secondary" type="button" disabled={!reconsentChecks[appointment.appointmentId] || pending !== ""} onClick={() => void reconsent(appointment)}>Berikan persetujuan baru</button></div>}
        </article>;
      })}</div> : <p className="wb-muted">Tidak ada janji pada filter ini.</p>}
    </section>}

    {privacyOnly && <section className="wb-card">
      <h2>Persetujuan laporan mandiri</h2>
      <p className="wb-muted">Izin ini berdiri sendiri dan tidak membuat atau mengubah janji konsultasi.</p>
      {optionsUnavailable ? <p role="status">Pilihan laporan atau psikolog belum dapat dimuat. Gunakan muat ulang janji; persetujuan yang sudah ada tetap dapat dicabut.</p> : context?.canBook && context.latestAssessment ? <div className="wb-standalone-form">
        <label className="wb-availability-date"><span>Psikolog penerima</span><select value={psychologistId} onChange={(event) => setPsychologistId(event.target.value)}><option value="">Pilih psikolog</option>{psychologists.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select></label>
        <label className="wb-report-consent"><input type="checkbox" checked={standaloneConsent} disabled={pending !== "" || refreshing} onChange={(event) => setStandaloneConsent(event.target.checked)}/><span>Saya setuju membagikan laporan asesmen terbaru secara mandiri kepada psikolog yang dipilih. Izin ini tidak terkait janji dan tetap berlaku sampai saya mencabutnya.</span></label>
        <button className="wb-button" type="button" disabled={!psychologistId || !standaloneConsent || pending !== ""} onClick={() => void grantStandalone()}>{pending === "standalone" ? "Menyimpan..." : "Berikan akses mandiri"}</button>
      </div> : <p className="wb-muted">Laporan asesmen terbaru belum tersedia untuk dibagikan. Selesaikan asesmen yang tersedia; jika sudah selesai, hubungi pengelola layanan.</p>}
      <h3 style={{marginTop:24}}>Riwayat izin laporan</h3>{consents.length === 0 && <p className="wb-muted">Belum ada izin laporan yang dicatat.</p>}<div className="wb-consent-list">{consents.filter((item) => privacyOnly || item.consentType === "STANDALONE_REPORT_ACCESS").map((consent) => {
        const person = psychologists.find(({ id }) => id === consent.targetUserId);
        return <article className="wb-consent-row" key={consent.consentId}><div><strong>{person?.fullName ?? "Psikolog"}</strong><small>{consent.consentType === "APPOINTMENT_REPORT_ACCESS" ? "Izin janji konsultasi" : "Izin mandiri"} ? {indonesiaTime(consent.grantedAt)}</small><small>Laporan {consent.reportId} · {isActive(consent) ? "Aktif" : consent.revokedAt ? "Dicabut" : "Berakhir"}</small></div>{isActive(consent) && <button className="wb-button secondary" type="button" disabled={pending !== "" || refreshing} onClick={() => void revoke(consent)}>Cabut akses</button>}</article>;
      })}</div>
    </section>}
  </div>;
}

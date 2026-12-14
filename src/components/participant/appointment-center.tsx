"use client";

import Link from "next/link";
import { useAppointmentStatus, useAppointmentFilter, AppointmentPolicyNotice } from "@/components/appointments/list-controls";
import { useI18n } from "@/components/preferences/preference-provider";
import { LocalizedError, apiErrorText, useLocalizedText, type Message } from "@/components/preferences/localized-text";
import { formatDate } from "@/lib/i18n/format";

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
/** A failed read, rendered in the current language. */
const LOAD_FAILED: Message = t => t.booking.center.loadFailed;


export function AppointmentCenter({ privacyOnly = false }: { privacyOnly?: boolean }) {
  const { t, locale } = useI18n();
  const c = t.booking.center;
  const appointmentStatus = useAppointmentStatus();
  const scheduleTime = (value: string) => formatDate(value, locale, { dateStyle: "full", timeStyle: "short" });
  const sessionLabel = (type: string) => (t.psychologist.availability.sessions as Record<string, string>)[type] ?? type;
  const mutation = useRef(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [consents, setConsents] = useState<Consent[]>([]);
  const [context, setContext] = useState<BookingContext | null>(null);
  const [psychologists, setPsychologists] = useState<Psychologist[]>([]);
  const [psychologistId, setPsychologistId] = useState("");
  const [standaloneConsent, setStandaloneConsent] = useState(false);
  const [reconsentChecks, setReconsentChecks] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  // Messages are resolved at render time, so they follow a language switch.
  const [error, setError] = useLocalizedText();
  const [message, setMessage] = useLocalizedText();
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
      if (!response.ok || !body.success) throw new Error("load");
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
  }, [setError]);

  const refresh = useCallback(async () => {
    if (reading.current) return;
    reading.current = true; setRefreshing(true);
    try { applyCenterData(await fetchCenterData()); }
    catch { setLoaded(false); setError(LOAD_FAILED); }
    finally { reading.current = false; setRefreshing(false); }
  }, [applyCenterData, fetchCenterData, setError]);

  useEffect(() => {
    let active = true;
    reading.current = true;
    void fetchCenterData().then((data) => { if (active) applyCenterData(data); })
      .catch(() => { if (active) setError(LOAD_FAILED); })
      .finally(() => { if (active) { setLoading(false); reading.current = false; } });
    return () => { active = false; };
  }, [applyCenterData, fetchCenterData, setError]);

  async function revoke(consent: Consent) {
    if (mutation.current || reading.current) return;
    mutation.current = true;
    setPending(consent.consentId);
    setError(""); setMessage("");
    try {
      const response = await fetch(`/api/consents/${consent.consentId}/revoke`, { method: "POST" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new LocalizedError(apiErrorText(result, response.status, t => t.booking.center.revokeFailed, t => t.services.codes));
      setConsents((current) => current.map((item) => item.consentId === consent.consentId ? { ...item, revokedAt: result.data.revokedAt, active: false } : item));
      setMessage(t => t.booking.center.revoked);
    } catch (cause) { setError(cause instanceof LocalizedError ? cause.text : t => t.booking.center.revokeFailed); }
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
      if (!response.ok || !result.success) throw new LocalizedError(apiErrorText(result, response.status, t => t.booking.center.grantFailed, t => t.services.codes));
      setMessage(t => t.booking.center.granted);
      await refresh();
    } catch (cause) { setError(cause instanceof LocalizedError ? cause.text : t => t.booking.center.grantFailed); }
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
      if (!response.ok || !result.success) throw new LocalizedError(apiErrorText(result, response.status, t => t.booking.center.reconsentFailed, t => t.services.codes));
      setMessage(t => t.booking.center.reconsented);
      await refresh();
    } catch (cause) { setError(cause instanceof LocalizedError ? cause.text : t => t.booking.center.reconsentFailed); }
    finally { mutation.current = false; setPending(""); }
  }

  const isActive = (consent: Consent) => consent.active;
  if (loading) return <p className="wb-muted" role="status">{c.loading}</p>;
  if (!loaded) return <div><p className="wb-error" role="alert">{error || c.loadFailed}</p><button type="button" className="wb-button secondary" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? c.reloading : c.reload}</button></div>;
  return <div className="wb-appointment-center">
    {error && <p className="wb-error" role="alert">{error}</p>}
    {message && <p className="wb-success" role="status">{message}</p>}
    <button type="button" className="wb-button secondary" disabled={pending !== "" || refreshing} onClick={() => void refresh()}>{refreshing ? c.reloading : c.reload}</button>

    {!privacyOnly && <section className="wb-card">
      <h2>{c.title}</h2>
      <AppointmentPolicyNotice/>{controls}
      <p className="wb-text-links"><Link href="/participant/psychologists">{c.find}</Link><Link href="/participant/privacy">{c.manage}</Link></p>
      {visible.length ? <div className="wb-appointment-list">{visible.map((appointment) => {
        const grants = consents.filter((item) => item.appointmentId === appointment.appointmentId && item.consentType === "APPOINTMENT_REPORT_ACCESS");
        const grant = grants.find(item => item.active) ?? grants[0];
        const active = grant ? isActive(grant) : false;
        const eligible = appointment.canReconsent;
        // Who and when come first; the report-access control sits beside it and the
        // detail and lifecycle actions follow underneath.
        return <article className="wb-appointment-row" key={appointment.appointmentId} data-appointment-id={appointment.appointmentId}>
          <div className="wb-appointment-main"><h3>{appointment.psychologist.fullName}</h3><p>{scheduleTime(appointment.scheduledStartAt)} · {sessionLabel(appointment.sessionType)}</p><small>{c.appointmentStatus}: {appointmentStatus(appointment.status)} · {c.reportAccess} {active ? c.active : c.inactive}</small></div>
          {grant && active ? <button className="wb-button secondary" type="button" disabled={pending !== "" || refreshing} onClick={() => void revoke(grant)}>{c.revoke}</button> : grant && !grant.revokedAt && !grant.expiredAt ? <span className="wb-muted">{c.scheduledEnd}</span> : null}
          {grant?.revokedAt && eligible && <div className="wb-reconsent"><label><input type="checkbox" checked={Boolean(reconsentChecks[appointment.appointmentId])} disabled={pending !== "" || refreshing} onChange={(event) => setReconsentChecks((current) => ({ ...current, [appointment.appointmentId]: event.target.checked }))}/>{c.reconsent(appointment.psychologist.fullName)}</label><button className="wb-button secondary" type="button" disabled={!reconsentChecks[appointment.appointmentId] || pending !== ""} onClick={() => void reconsent(appointment)}>{c.reconsentAction}</button></div>}
          <div className="wb-appointment-tools">
            <AppointmentDetails key={`${appointment.appointmentId}:${appointment.status}`} appointmentId={appointment.appointmentId}/>
            <AppointmentActions item={appointment} role="PARTICIPANT" psychologistId={appointment.psychologist.id} onUpdated={next => {
              setMessage(t => t.booking.center.saved);
              setAppointments(current => current.map(row => row.appointmentId === next.appointmentId ? { ...row, ...next } : row));
              if (["CANCELLED", "REJECTED"].includes(next.status)) setConsents(current => current.map(row => row.appointmentId === next.appointmentId ? { ...row, active: false, expiredAt: row.expiredAt ?? next.cancelledAt ?? null } : row));
            }}/>
          </div>
        </article>;
      })}</div> : <p className="wb-muted">{c.empty}</p>}
    </section>}

    {privacyOnly && <section className="wb-card">
      <h2>{c.standaloneTitle}</h2>
      <p className="wb-muted">{c.standaloneLead}</p>
      {optionsUnavailable ? <p role="status">{c.optionsUnavailable}</p> : context?.canBook && context.latestAssessment ? <div className="wb-standalone-form">
        <label className="wb-availability-date"><span>{c.recipient}</span><select value={psychologistId} onChange={(event) => setPsychologistId(event.target.value)}><option value="">{c.choose}</option>{psychologists.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select></label>
        <label className="wb-report-consent"><input type="checkbox" checked={standaloneConsent} disabled={pending !== "" || refreshing} onChange={(event) => setStandaloneConsent(event.target.checked)}/><span>{c.standaloneConsent}</span></label>
        <button className="wb-button" type="button" disabled={!psychologistId || !standaloneConsent || pending !== ""} onClick={() => void grantStandalone()}>{pending === "standalone" ? c.saving : c.grant}</button>
      </div> : <p className="wb-muted">{c.noReport}</p>}
      <h3 style={{marginTop:24}}>{c.history}</h3>{consents.length === 0 && <p className="wb-muted">{c.noConsents}</p>}<div className="wb-consent-list">{consents.filter((item) => privacyOnly || item.consentType === "STANDALONE_REPORT_ACCESS").map((consent) => {
        const person = psychologists.find(({ id }) => id === consent.targetUserId);
        return <article className="wb-consent-row" key={consent.consentId}><div><strong>{person?.fullName ?? c.psychologist}</strong><small>{consent.consentType === "APPOINTMENT_REPORT_ACCESS" ? c.appointmentConsent : c.standalone} · {scheduleTime(consent.grantedAt)}</small><small>{c.report(consent.reportId)} · {isActive(consent) ? c.statusActive : consent.revokedAt ? c.statusRevoked : c.statusEnded}</small></div>{isActive(consent) && <button className="wb-button secondary" type="button" disabled={pending !== "" || refreshing} onClick={() => void revoke(consent)}>{c.revokeAccess}</button>}</article>;
      })}</div>
    </section>}
  </div>;
}

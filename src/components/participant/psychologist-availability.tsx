"use client";
import { BackAction } from "@/components/back-navigation";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { consultationSessions, sessionStartsAt, type ConsultationSessionType } from "@/lib/psychologist/availability-config";
import { useI18n } from "@/components/preferences/preference-provider";
import { LocalizedError, apiErrorText, useLocalizedText } from "@/components/preferences/localized-text";
import { formatCalendarDate, formatDate } from "@/lib/i18n/format";


type PublicSlot = { availabilityId: string; date: string; sessionType: ConsultationSessionType; startTime: string; endTime: string; status: "AVAILABLE" };
type BookingContext = {
  latestAssessment: null | { assessmentSessionId: string; completedAt: string; reportId: string; reportStatus: string };
  canBook: boolean;
};


export function PsychologistAvailability({ psychologistId, psychologistName, today }: { psychologistId: string; psychologistName: string; today: string }) {
  const { t, locale } = useI18n();
  const a = t.booking.availability;
  const dateLabel = (value: string) => formatCalendarDate(value, locale, { dateStyle: "full" });
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [context, setContext] = useState<BookingContext | null>(null);
  const [contextFailed, setContextFailed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [selected, setSelected] = useState<PublicSlot | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [note, setNote] = useState("");
  const [bookingId, setBookingId] = useState<string | null>(null);
  // Messages are resolved at render time, so they follow a language switch.
  const [message, setMessage] = useLocalizedText();
  const [error, setError] = useLocalizedText();
  const [reload, setReload] = useState(0);
  const [contextReload, setContextReload] = useState(0);
  const bookingPending = useRef(false);

  useEffect(() => {
    if (!date) return;
    let active = true;
    void fetch(`/api/psychologists/${psychologistId}/availability?date=${date}`, { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("load-failed");
      if (active) setSlots(result.data as PublicSlot[]);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, psychologistId, reload]);

  useEffect(() => {
    let active = true;
    void fetch("/api/appointments/booking-context", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("context-failed");
      if (active) setContext(result.data as BookingContext);
    }).catch(() => { if (active) setContextFailed(true); });
    return () => { active = false; };
  }, [contextReload]);

  async function book(slot: PublicSlot) {
    if (uncertain || contextFailed || bookingPending.current || loading || failed || slot.date !== date || !context?.canBook || !context.latestAssessment || !consent) return;
    bookingPending.current = true;
    setBookingId(slot.availabilityId);
    setConsent(false);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          psychologistId,
          assessmentSessionId: context.latestAssessment.assessmentSessionId,
          reportId: context.latestAssessment.reportId,
          availabilityId: slot.availabilityId,
          reportConsent: true,
          ...(note.trim() ? { participantNote: note.trim() } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new LocalizedError(apiErrorText(result, response.status, t => t.booking.availability.failed, t => t.services.codes));
      if (!result.data?.appointmentId || result.data.status !== "PENDING") throw new LocalizedError(t => t.booking.availability.unconfirmed);
      setSlots((current) => current.filter(({ availabilityId }) => availabilityId !== slot.availabilityId));
      setSelected(null);
      setMessage(t => t.booking.availability.saved);
    } catch (cause) {
      // A lost response can follow a committed transaction. Never retry POST automatically.
      setUncertain(true);
      setError(cause instanceof LocalizedError ? cause.text : t => t.booking.availability.uncertainResponse);
      try {
        const response = await fetch("/api/appointments", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) throw new Error("unavailable");
        const existing = result.data.find((item: { psychologist: { id: string }; reportId: string; scheduledStartAt: string; status: string }) =>
          item.psychologist.id === psychologistId && item.reportId === context.latestAssessment?.reportId &&
          new Date(item.scheduledStartAt).getTime() === sessionStartsAt(slot.date, slot.sessionType).getTime() &&
          ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(item.status));
        if (existing) {
          setError(""); setMessage(t => t.booking.availability.recovered);
          setSlots(current => current.filter(item => item.availabilityId !== slot.availabilityId)); setSelected(null);
        }
      } catch { /* Keep the uncertainty visible; no second mutation. */ }
    } finally {
      bookingPending.current = false;
      setBookingId(null);
    }
  }

  const available = new Map(slots.map((slot) => [slot.sessionType, slot]));
  return <section className="wb-card wb-availability" aria-labelledby="availability-title">
    <div className="wb-section-meta"><div><h2 id="availability-title">{a.title}</h2><p>{a.lead}</p></div><label className="wb-availability-date"><span>{a.date}</span><input type="date" min={today} value={date} disabled={bookingId !== null} onChange={(event) => { setSlots([]); setSelected(null); setConsent(false); setLoading(Boolean(event.target.value)); setFailed(false); setDate(event.target.value); }}/></label></div>
    <button className="wb-button secondary" type="button" disabled={!date || loading || bookingId !== null} onClick={() => { setSlots([]); setSelected(null); setConsent(false); setFailed(false); setLoading(true); setReload(value => value + 1); }}>{a.reload}</button>
    {!date ? <p role="status">{a.chooseDate}</p> : failed ? <p className="wb-muted" role="status">{a.loadFailed}</p> : loading ? <p className="wb-muted" role="status">{a.loading}</p> : <>
      <p className="wb-muted wb-availability-day">{dateLabel(date)}</p>
      <div className="wb-availability-list">{consultationSessions.map(({ type, startTime, endTime }) => {
        const slot = available.get(type);
        return <div className="wb-availability-row" key={type}><div><strong>{t.psychologist.availability.sessions[type]}</strong><small>{startTime}–{endTime} WIB</small></div>{slot ? <button className="wb-book-button" type="button" disabled={!context?.canBook || contextFailed || uncertain || bookingId !== null} aria-pressed={selected?.availabilityId === slot.availabilityId} onClick={() => { setSelected(slot); setConsent(false); setMessage(""); setError(""); }}>{selected?.availabilityId === slot.availabilityId ? a.selected : a.select}</button> : <span>{a.unavailable}</span>}</div>;
      })}</div>
    </>}
    {contextFailed ? <div><p className="wb-muted" role="status">{a.contextFailed}</p><button type="button" className="wb-button secondary" onClick={() => { setContextFailed(false); setContextReload(value => value + 1); }}>{a.contextReload}</button></div> : context?.latestAssessment && !context.canBook ? <p className="wb-notice" role="status">{a.notReady} <Link href={`/participant/assessment/${context.latestAssessment.assessmentSessionId}/results`}>{a.openResults}</Link></p> : null}
    {selected && <div className="wb-notice" role="region" aria-label={a.review}><h3>{a.review}</h3><p>{psychologistName}</p><p>{dateLabel(selected.date)} &middot; {selected.startTime}&ndash;{selected.endTime} WIB</p><p>{a.reportDate(context?.latestAssessment ? formatDate(context.latestAssessment.completedAt, locale, { dateStyle: "medium" }) : "")}</p></div>}
    {selected && context?.canBook && <label className="wb-booking-note">{a.note}<textarea maxLength={500} rows={3} value={note} disabled={bookingId !== null} onChange={event => setNote(event.target.value)} placeholder={a.notePlaceholder}/><small>{a.noteCount(note.length)}</small></label>}
    {selected && context?.canBook && context.latestAssessment && <label className="wb-report-consent"><input type="checkbox" checked={consent} disabled={bookingId !== null} onChange={(event) => setConsent(event.target.checked)}/><span>{a.consent(psychologistName)}</span></label>}
    {context && !context.latestAssessment && <p className="wb-notice">{a.needAssessment} <Link href="/participant/assessment">{a.startAssessment}</Link></p>}
    {selected && <BackAction disabled={bookingId !== null} onClick={() => { setSelected(null); setConsent(false); }}>{a.back}</BackAction>}
    {selected && <button className="wb-button" type="button" disabled={!consent || uncertain || bookingId !== null || loading || failed || contextFailed} onClick={() => void book(selected)}>{bookingId ? a.booking : a.confirm}</button>}
    {uncertain && <p className="wb-notice" role="status">{a.uncertain[0]} <Link href="/participant/appointments">{a.uncertain[1]}</Link> {a.uncertain[2]}</p>}
    {error && <p className="wb-error" role="alert">{error}</p>}
    {message && <p className="wb-success" role="status">{message} <Link href="/participant/appointments">{a.viewAppointments}</Link></p>}
  </section>;
}

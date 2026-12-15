"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ConsultationDTO, ConsultationList } from "@/lib/consultations/service";
import type { ConsultationAction, ConsultationRole, Eligibility } from "@/lib/consultations/policy";
import "./dashboard.css";
import { ConsultationChat } from "./chat-panel";

import { useI18n } from "@/components/preferences/preference-provider";
import { LocalizedError, apiErrorText, useLocalizedText } from "@/components/preferences/localized-text";
import { formatDate } from "@/lib/i18n/format";
import { dictionaries } from "@/lib/i18n";

export function ConsultationDashboard({ role }: { role: ConsultationRole }) {
  return <Dashboard key={role} role={role}/>;
}

function Dashboard({ role }: { role: ConsultationRole }) {
  const { t, locale } = useI18n();
  const c = t.services.consultation;
  const labels = t.services.consultationStatus;
  const codes = t.services.codes;
  const time = (value: string) => formatDate(value, locale, { dateStyle: "medium", timeStyle: "short" });
  // Server eligibility reasons are Indonesian; other languages map their stable code and
  // never show the raw server sentence.
  const reasonText = (eligibility: Eligibility) => locale === "id" ? eligibility.reason : (eligibility.code ? codes[eligibility.code] : undefined) ?? c.reasonUnavailable;
  // Known policy notices are matched to catalog text; any other notice is institutional
  // wording and is shown as given, marked as Indonesian, rather than guessed.
  const noticeText = (notice: string) => locale === "id" ? notice
    : notice === dictionaries.id.services.consultation.devNotice ? c.devNotice
    : notice === dictionaries.id.services.codes.CONSULTATION_POLICY_PENDING ? codes.CONSULTATION_POLICY_PENDING
    : <span lang="id">{notice}</span>;
  const [data, setData] = useState<ConsultationList | null>(null);
  const [loading, setLoading] = useState(true);
  // Messages are resolved at render time, so they follow a language switch.
  const [error, setError] = useLocalizedText();
  const [message, setMessage] = useLocalizedText();
  const [pending, setPending] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [chatAppointment, setChatAppointment] = useState<string | null>(null);
  const mounted = useRef(false);
  const busy = useRef(false);
  const sequence = useRef(0);
  const readController = useRef<AbortController | null>(null);
  const reading = useRef(false);
  const dataRef = useRef<ConsultationList | null>(null);
  const writeController = useRef<AbortController | null>(null);
  const load = useCallback(() => {
    if (reading.current) return Promise.resolve();
    reading.current = true;
    const version = ++sequence.current;
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    return fetch("/api/consultations", { cache: "no-store", signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new LocalizedError(apiErrorText(result, response.status, t => t.services.consultation.loadFailed, t => t.services.codes));
      if (mounted.current && version === sequence.current && !controller.signal.aborted) { dataRef.current = result.data; setData(result.data); setStale(false); setError(""); }
    }).catch(cause => {
      if (mounted.current && version === sequence.current && !controller.signal.aborted) {
        setStale(true); setError(cause instanceof LocalizedError ? cause.text : t => t.services.consultation.loadFailed);
      }
    }).finally(() => { if (readController.current === controller) reading.current = false; if (mounted.current && version === sequence.current && !controller.signal.aborted) setLoading(false); });
  }, [setError]);

  useEffect(() => {
    mounted.current = true;
    void load();
    const timer = setInterval(() => {
      if (!busy.current && document.visibilityState === "visible" &&
          dataRef.current?.items.some(item => !item.history)) void load();
    }, 15000);
    return () => { mounted.current = false; clearInterval(timer); readController.current?.abort(); reading.current = false; writeController.current?.abort(); };
  }, [load]);

  async function act(item: ConsultationDTO, action: ConsultationAction) {
    if (busy.current || stale || loading) return;
    if (action === "end" && !window.confirm(c.endConfirm)) return;
    busy.current = true;
    ++sequence.current; readController.current?.abort(); reading.current = false;
    const controller = new AbortController(); writeController.current = controller;
    setPending(item.appointmentId); setMessage(""); setError("");
    try {
      const response = await fetch(`/api/consultations/${item.appointmentId}/${action}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: "{}", signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new LocalizedError(apiErrorText(result, response.status, t => t.services.consultation.changed, t => t.services.codes));
      if (!mounted.current) return;
      // Only server-confirmed evidence is displayed; never optimistically invent a start/end.
      setData(current => current ? { ...current, items: current.items.map(row => row.appointmentId === item.appointmentId ? result.data : row) } : current);
      const done = result.data.endedAt && action !== "end" ? "closedByServer" : action === "end" ? "ended" : action === "start" ? "started" : "checkedIn";
      setMessage(t => t.services.consultation[done]);
      await load();
    } catch (cause) {
      if (mounted.current && !controller.signal.aborted) { setStale(true); setError(cause instanceof LocalizedError ? cause.text : t => t.services.consultation.failed); }
    } finally { busy.current = false; if (mounted.current) setPending(null); }
  }
  const buttonClass = role === "PARTICIPANT" ? "wb-button secondary" : "ph-button";
  // Refresh and chat toggles are secondary: lifecycle actions keep the primary weight.
  const quietClass = role === "PARTICIPANT" ? "wb-button secondary" : "ph-button secondary";
  const groups = [{ history: false, title: c.upcoming }, { history: true, title: c.history }];
  function actionButton(item: ConsultationDTO, action: ConsultationAction, text: string, eligibility: Eligibility) {
    const reasonId = `${item.appointmentId}-${action}-reason`;
    return <div className="consultation-action">
      <button type="button" className={buttonClass} disabled={!eligibility.allowed || loading || stale || pending !== null}
        aria-describedby={eligibility.reason ? reasonId : undefined} onClick={() => void act(item, action)}>{text}</button>
      {eligibility.reason && <small id={reasonId}>{reasonText(eligibility)}</small>}
    </div>;
  }
  return <section className={`${role === "PARTICIPANT" ? "wb-card" : "ph-card"} consultation-dashboard`} aria-label={c.region} aria-busy={loading || pending !== null}>
    <div className="consultation-heading"><h2>{c.title}</h2><button type="button" className={quietClass} disabled={loading || pending !== null} onClick={() => { setLoading(true); void load(); }}>{c.reload}</button></div>
    {data?.policyNotice && <p className="consultation-notice">{noticeText(data.policyNotice)}</p>}
    {loading && <p role="status">{c.loading}</p>}
    {pending && <p role="status">{c.saving}</p>}
    {error && <p className="wb-error" role="alert">{error} {c.retryHint}</p>}
    {message && <p role="status">{message}</p>}
    {data && groups.map(group => <div key={String(group.history)} className="consultation-group"><h3>{group.title}</h3>
      {data.items.filter(item => item.history === group.history).map(item => <article className="consultation-entry" key={item.appointmentId}>
        <h4>{item.counterpartName}</h4>
        <p>{time(item.scheduledStartAt)} – {time(item.scheduledEndAt)} WIB</p>
        <p>{c.appointment}: {labels[item.appointmentStatus] ?? item.appointmentStatus} · {c.session}: <strong>{labels[item.effectiveStatus] ?? item.effectiveStatus}</strong></p>
        {item.effectiveStatus === "WINDOW_ENDED" && <p>{c.windowEnded(labels[item.sessionStatus ?? ""] ?? c.notAvailable)}</p>}
        {!item.endedAt && item.sessionStatus === "SCHEDULED" && <p role="status">{item.participantCheckedInAt ? c.waitPsychologist : item.psychologistCheckedInAt ? c.waitParticipant : c.noneChecked}</p>}
        {item.effectiveStatus === "READY" && <p role="status">{c.ready}</p>}
        {item.effectiveStatus === "PSYCHOLOGIST_LATE" && <p role="status">{c.psychologistLate}</p>}
        {item.endedAt && <p>{c.endedBy(item.endedBy === "PSYCHOLOGIST" ? c.byPsychologist : c.bySystem)} {c.endReasons[item.endReason ?? ""] ?? c.endReasons.other}</p>}
        <dl className="consultation-times">
          <div><dt>{c.participantCheckIn}</dt><dd>{item.participantCheckedInAt ? `${time(item.participantCheckedInAt)} WIB` : c.notRecorded}</dd></div>
          <div><dt>{c.psychologistCheckIn}</dt><dd>{item.psychologistCheckedInAt ? `${time(item.psychologistCheckedInAt)} WIB` : c.notRecorded}</dd></div>
          <div><dt>{c.actualStart}</dt><dd>{item.startedAt ? `${time(item.startedAt)} WIB` : c.notStarted}</dd></div>
          <div><dt>{c.actualEnd}</dt><dd>{item.endedAt ? `${time(item.endedAt)} WIB` : c.notRecorded}</dd></div>
        </dl>
        <div className="consultation-actions">
          {actionButton(item, role === "PARTICIPANT" ? "participant-check-in" : "psychologist-check-in", c.checkIn, item.actions.checkIn)}
          {role === "PSYCHOLOGIST" && <>{actionButton(item, "start", c.start, item.actions.start)}{actionButton(item, "end", c.end, item.actions.end)}</>}
          <div className="consultation-action"><button type="button" className={quietClass} aria-expanded={chatAppointment === item.appointmentId} onClick={() => setChatAppointment(current => current === item.appointmentId ? null : item.appointmentId)}>{chatAppointment === item.appointmentId ? c.closeChat : c.openChat}</button></div>
        </div>
        {chatAppointment === item.appointmentId && <ConsultationChat appointmentId={item.appointmentId} active={item.appointmentStatus === "IN_PROGRESS" && item.effectiveStatus === "IN_PROGRESS"}/>}
      </article>)}
      {!data.items.some(item => item.history === group.history) && <p>{group.history ? c.emptyHistory : c.emptyUpcoming}</p>}
    </div>)}
  </section>;
}

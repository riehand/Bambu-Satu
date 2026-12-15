"use client";
import Link from "next/link";
import { BackLink } from "@/components/back-navigation";
import { AppointmentCenter } from "@/components/participant/appointment-center";
import { ConsultationDashboard } from "@/components/consultations/dashboard";
import { useI18n } from "@/components/preferences/preference-provider";
import { Brand } from "./icons";
import { DataError, HistoryList, Notice, PrivacyNote, type HistoryItem } from "./ui";

/* Page bodies for participant routes whose server pages only load data. */
export function HistoryPageView({ history, error, code }: { history: HistoryItem[] | null; error: string | null; code?: string }) {
  const h = useI18n().t.participant.history;
  return <><BackLink target="participant"/><div className="wb-page-heading"><h1>{h.title}</h1><p>{h.lead}</p></div>{history ? <HistoryList history={history}/> : <DataError message={error ?? ""} code={code}/>}<PrivacyNote/></>;
}

export function ParticipantPrivacyView() {
  const p = useI18n().t.participant.privacy;
  return <><BackLink target="participant"/><div className="wb-page-heading"><h1>{p.title}</h1><p>{p.lead}</p></div><Notice title={p.noticeTitle}>{p.notice}</Notice><AppointmentCenter privacyOnly/><section id="ai" className="wb-card"><span className="wb-eyebrow">{p.aiEyebrow}</span><h2>{p.aiTitle}</h2><p>{p.aiText}</p><p className="wb-footnote">{p.aiNote}</p></section><section className="wb-card"><h2>{p.rightsTitle}</h2><p>{p.rights}</p><div className="wb-actions"><Link href="/privacy" className="wb-button secondary">{p.explain}</Link><Link href="/participant/appointments" className="wb-button secondary">{p.appointments}</Link></div></section></>;
}

export function ParticipantAppointmentsView() {
  const a = useI18n().t.participant.appointments;
  return <><BackLink target="participant"/>
    <div className="wb-page-heading"><span className="wb-eyebrow">{a.eyebrow}</span><h1>{a.title}</h1><p>{a.lead}</p></div>
    <ConsultationDashboard role="PARTICIPANT"/>
    <AppointmentCenter />
  </>;
}

export function QuestionnaireUnavailable({ message, code }: { message: string; code?: string }) {
  const { t } = useI18n();
  return <><header className="wb-question-header"><Brand/><Link href="/participant/dashboard" className="wb-button secondary">{t.participant.questionnaireBack}</Link></header><main className="wb-question-main"><DataError message={message} code={code}/></main></>;
}

export function ResultUnavailable() {
  return <DataError message={useI18n().t.participant.resultUnavailable}/>;
}
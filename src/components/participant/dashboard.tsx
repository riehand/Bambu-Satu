"use client";
import Link from "next/link";
import { useI18n } from "@/components/preferences/preference-provider";
import { UpcomingAppointment } from "./upcoming-appointment";
import { Icon } from "./icons";
import { DataError, EmptyState, PrivacyNote, ScoreCards, useDateLabel, type HistoryItem } from "./ui";
export type Quota = {
  academicPeriod: { id: string; name: string }; limit: number; completed: number; remaining: number;
  inProgressSessionId: string | null;
  inProgress: { answered: number; total: number; updatedAt: string } | null;
  availability: { code: string; message: string } | null;
};
export function DashboardView({ fullName, quota, quotaError, quotaErrorCode, history, historyError, historyErrorCode }: { fullName: string; quota: Quota | null; quotaError: string | null; quotaErrorCode?: string; history: HistoryItem[] | null; historyError: string | null; historyErrorCode?: string }) {
  const { t, locale } = useI18n();
  const d = t.participant.dashboard;
  const dateLabel = useDateLabel();
  const latest = history?.[0];
  const resume = quota?.inProgressSessionId;
  const availability = quota?.availability;
  const availabilityMessage = availability && (locale === "id" ? availability.message : (t.assessment.codes as Record<string, string>)[availability.code] ?? t.assessment.unavailableTitle);
  const shortcuts = [{ name: "clipboard", copy: d.shortcuts.assessment, href: "/participant/assessment" }, { name: "chart", copy: d.shortcuts.history, href: "/participant/history" }, { name: "people", copy: d.shortcuts.psychologists, href: "/participant/psychologists" }, { name: "spark", copy: d.shortcuts.ai, href: "/participant/privacy#ai" }];
  return <>
    <div className="wb-page-heading"><h1>{d.greeting(fullName.split(" ")[0])}</h1><p>{d.welcome}</p></div>
    <section className="wb-hero"><div><span className="wb-eyebrow">{d.heroEyebrow}</span><h2>{d.heroTitle}</h2><p>{d.heroText[0]}<br/>{d.heroText[1]}</p><Link className="wb-button" href={resume ? `/participant/assessment/${resume}` : "/participant/assessment"}><Icon name="arrow"/>{resume ? d.resume : d.start}</Link></div><div className="wb-hero-art" aria-hidden="true"><svg viewBox="0 0 180 160" fill="none"><path d="M20 145h140" stroke="#b4cbb5" strokeWidth="3"/><path d="M70 112h40l-6 33H76Z" fill="#ceb99e"/><path d="M90 112V38" stroke="#718f6e" strokeWidth="3"/><path d="M89 89C51 91 43 65 51 55c25-4 40 10 38 34M91 71c34 4 45-20 37-34-25-2-39 11-37 34M89 50C66 51 60 32 65 22c18-2 27 11 24 28" fill="#a1bd97"/><path d="M132 125h20v15h-20zm20 2c15-2 13 12 0 10" stroke="#c6ac85" strokeWidth="3"/></svg></div></section>
    <div className="wb-shortcuts">{shortcuts.map(c => <Link className="wb-shortcut" href={c.href} key={c.href}><Icon name={c.name}/><div><strong>{c.copy[0]}</strong><small>{c.copy[1]}</small></div></Link>)}</div>
    {quotaError ? <DataError message={quotaError} code={quotaErrorCode}/> : quota && <section className="wb-card wb-quota" aria-label={d.quotaLabel}>
      <div><span className="wb-eyebrow">{d.activePeriod}</span><h2>{quota.academicPeriod.name}</h2><small>{d.quotaNote}</small></div>
      <dl className="wb-quota-stats"><div><dt>{d.completed}</dt><dd>{quota.completed}</dd></div><div><dt>{d.remaining}</dt><dd>{quota.remaining}<small> / {quota.limit}</small></dd></div></dl>
    </section>}
    {availabilityMessage && <DataError message={availabilityMessage}/>}
    {resume && quota?.inProgress && <section className="wb-card wb-resume" aria-label={d.savedLabel}>
      <div className="wb-section-meta"><div><span className="wb-eyebrow">{d.inProgress}</span><h2>{d.resumeTitle}</h2></div><span className="wb-progress-badge">{d.savedBadge(quota.inProgress.answered, quota.inProgress.total)}</span></div>
      <div className="wb-progress"><progress value={quota.inProgress.answered} max={quota.inProgress.total} aria-label={d.savedProgress}/></div>
      <p className="wb-footnote">{d.lastSaved(dateLabel(quota.inProgress.updatedAt))}</p>
      <div className="wb-actions">{!quota.availability && <Link className="wb-button" href={`/participant/assessment/${resume}`}>{d.resume}<Icon name="arrow"/></Link>}</div>
    </section>}
    {quota && quota.remaining === 0 && !resume && <section className="wb-notice"><Icon name="check"/><div><strong>{d.doneTitle}</strong><p>{d.doneText(quota.limit)}</p><Link href="/participant/history" className="wb-review-link">{d.viewHistory} <Icon name="arrow"/></Link></div></section>}
    <section className="wb-card"><h2>{d.latestTitle}</h2>{historyError ? <DataError message={historyError} code={historyErrorCode}/> : latest?.scores ? <><div className="wb-section-meta"><p>{latest.completedAt && dateLabel(latest.completedAt)} · DASS-21 + WEMWBS</p><span className="wb-eyebrow">{d.private}</span></div><ScoreCards scores={latest.scores}/><p className="wb-footnote" style={{marginTop:16}}>{d.latestNote}</p><div className="wb-actions"><Link className="wb-button secondary" href={`/participant/assessment/${latest.assessmentSessionId}/results`}>{d.fullResults}</Link></div></> : <EmptyState title={d.firstTitle}>{d.firstText}</EmptyState>}</section>
    <div className="wb-grid-two"><UpcomingAppointment/><section className="wb-card"><span className="wb-eyebrow">{d.reminderEyebrow}</span><h2>{d.reminderTitle}</h2><p>{d.reminderText}</p></section></div>
    <PrivacyNote/>
  </>;
}

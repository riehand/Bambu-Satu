"use client";
import { BackLink } from "@/components/back-navigation";
import Link from "next/link";
import { useI18n } from "@/components/preferences/preference-provider";
import { EmergencyNote, HistoryList, Notice, PrivacyNote, ScoreCards, useDateLabel, type HistoryItem, type Scores } from "./ui";
// followUp (the optional chatbot consent panel) is placed after the findings, their
// explanation and the next steps, and before the secondary history list.
export function ResultsView({ sessionId, completedAt, reportId, scores, history, followUp }: { sessionId: string; completedAt: string; reportId: string; scores: Scores; history: HistoryItem[]; followUp?: React.ReactNode }) {
  const { t } = useI18n();
  const r = t.assessment.results;
  const dateLabel = useDateLabel();
  const points = history.filter((h): h is HistoryItem & { scores: Scores; completedAt: string } => !!h.scores && !!h.completedAt).slice(0,8).reverse();
  return <><BackLink target="history"/><div className="wb-page-heading wb-results-heading"><span className="wb-eyebrow">{r.meta} · {r.available}</span><h1>{r.title}</h1><p>{r.completed(dateLabel(completedAt))}</p><p className="wb-report-id">{r.reference} {reportId}</p></div><ScoreCards scores={scores}/>
    <Notice title={r.notDiagnosisTitle}>{r.notDiagnosis}</Notice>
    <div className="wb-grid-two"><section className="wb-card"><h2>{r.understandTitle}</h2><p>{r.understand}</p><hr/><h3>{r.positive(scores.wemwbsScore)}</h3><p style={{marginTop:16}}>{r.positiveText}</p><details style={{marginTop:18}}><summary>{r.howTitle}</summary><p className="wb-footnote">{r.how}</p></details></section>
    <section className="wb-card"><h2>{r.trendTitle}</h2><p className="wb-footnote">{r.trendMeta}</p>{points.length >= 2 ? <><svg className="wb-chart" viewBox="0 0 480 220" role="img" aria-label={r.chartLabel}>{[14,42,70].map(v => <g key={v}><line x1="35" x2="460" y1={180-(v-14)/56*150} y2={180-(v-14)/56*150} style={{ stroke: "var(--wb-border)" }}/><text x="5" y={184-(v-14)/56*150}>{v}</text></g>)}<polyline points={points.map((p,i) => `${40+i/(points.length-1)*410},${180-(p.scores.wemwbsScore-14)/56*150}`).join(" ")} fill="none" style={{ stroke: "var(--wb-green)" }} strokeWidth="3"/>{points.map((p,i) => <g key={p.assessmentSessionId}><circle cx={40+i/(points.length-1)*410} cy={180-(p.scores.wemwbsScore-14)/56*150} r="4" style={{ fill: "var(--wb-green)" }}><title>{`${dateLabel(p.completedAt)}: ${p.scores.wemwbsScore}`}</title></circle></g>)}<text x="35" y="210">{r.earlier}</text><text x="460" y="210" textAnchor="end">{r.latest}</text></svg><p className="wb-footnote">{r.trendNote}</p></> : <div className="wb-empty"><h3>{r.trendEmptyTitle}</h3><p>{r.trendEmpty}</p></div>}</section></div>
    <section className="wb-card"><h2>{r.nextTitle}</h2><p>{r.next}</p><div className="wb-actions"><Link href="/participant/psychologists" className="wb-button">{r.choose}</Link><Link href="/participant/privacy" className="wb-button secondary">{r.consent}</Link></div><p className="wb-text-links"><Link href="/participant/dashboard">{r.keepPrivate}</Link><Link href="/participant/history">{r.allHistory}</Link></p></section><PrivacyNote/>{followUp}<HistoryList history={history.filter(h => h.assessmentSessionId === sessionId || h.completedAt)}/><EmergencyNote/>
  </>;
}

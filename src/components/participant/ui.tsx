"use client";
import Link from "next/link";
import { Icon } from "./icons";
import type { DassCategory } from "@/lib/assessment/scoring/dass21";
import { useI18n } from "@/components/preferences/preference-provider";
import { formatDateTime } from "@/lib/i18n/format";

export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="wb-notice"><Icon name="shield"/><div><strong>{title}</strong><p>{children}</p></div></div>;
}
export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="wb-empty"><span className="wb-empty-icon"><Icon name="clipboard"/></span><h3>{title}</h3><p>{children}</p></div>;
}
/** Server-provided failures pass their stable code: Indonesian keeps the curated message, English maps the code. */
export function DataError({ message: given, code }: { message: string; code?: string }) {
  const { t, locale } = useI18n();
  const message = code === undefined || locale === "id" ? given : (t.assessment.codes as Record<string, string>)[code] ?? t.assessment.codes.ASSESSMENT_UNAVAILABLE;
  return <div className="wb-notice wb-warning" role="status"><Icon name="clock"/><div><strong>{t.assessment.unavailableTitle}</strong><p>{message}</p></div></div>; }
export function EmergencyNote() { const { t } = useI18n(); return <p className="wb-footnote">{t.common.emergency}</p>; }
export function PrivacyNote() { const { t } = useI18n(); return <Notice title={t.assessment.privacyTitle}>{t.assessment.privacyText}</Notice>; }
/** Locale-aware date and time in WIB. Prefer formatDateTime with an explicit locale outside client components. */
export function useDateLabel() { const { locale } = useI18n(); return (value: string | Date) => formatDateTime(value, locale); }
export type Scores = { depressionScore: number; depressionCategory: DassCategory; anxietyScore: number; anxietyCategory: DassCategory; stressScore: number; stressCategory: DassCategory; wemwbsScore: number };
export function ScoreCards({ scores }: { scores: Scores }) {
  const { t } = useI18n();
  const s = t.assessment.scores;
  // Stored scores and enum categories are unchanged; only their labels are localized.
  const cards = [{ key: "d", title: s.depression, value: scores.depressionScore, category: scores.depressionCategory }, { key: "a", title: s.anxiety, value: scores.anxietyScore, category: scores.anxietyCategory }, { key: "s", title: s.stress, value: scores.stressScore, category: scores.stressCategory }, { key: "w", title: "WEMWBS", value: scores.wemwbsScore, category: null }];
  return <div className="wb-score-grid">{cards.map(c => <div className="wb-score" key={c.key}><h3>{c.title}</h3><p className="wb-score-number">{c.value}<span> / {c.category ? 42 : 70}</span></p><span className={`wb-category ${c.category ? c.category.toLowerCase() : "wellbeing"}`}>{c.category ? t.assessment.categories[c.category] : s.wellbeing}</span><small>{c.category ? s.raw(c.value / 2) : s.range}</small><div className="wb-score-bar"><span style={{ width: `${c.value / (c.category ? 42 : 70) * 100}%` }}/></div></div>)}</div>;
}
export type HistoryItem = { assessmentSessionId: string; completedAt: string | null; reportId: string | null; scores: Scores | null };
export function HistoryList({ history }: { history: HistoryItem[] }) {
  const { t } = useI18n();
  const h = t.assessment.history, s = t.assessment.scores;
  const dateLabel = useDateLabel();
  return <section className="wb-card"><h2>{h.title}</h2><p className="wb-muted">{h.lead}</p>{history.length ? <div className="wb-history-list">{history.map(item => <article key={item.assessmentSessionId} className="wb-history-row"><div><h3>{item.completedAt ? dateLabel(item.completedAt) : h.noDate}</h3>{item.scores && <p>{s.depression} {item.scores.depressionScore} · {s.anxiety} {item.scores.anxietyScore} · {s.stress} {item.scores.stressScore} · WEMWBS {item.scores.wemwbsScore}/70</p>}<small>{h.private}</small></div><Link className="wb-button secondary" href={`/participant/assessment/${item.assessmentSessionId}/results`}>{h.view} <Icon name="arrow"/></Link></article>)}</div> : <EmptyState title={h.emptyTitle}>{h.emptyText}</EmptyState>}</section>;
}

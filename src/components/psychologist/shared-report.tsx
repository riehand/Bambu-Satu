"use client";
import { useEffect, useRef, useState } from "react";
import { ScoreCards, useDateLabel, type Scores } from "@/components/participant/ui";
import { useI18n } from "@/components/preferences/preference-provider";

class ReportError extends Error {}
type Report = { id: string; assessmentDate: string; scores: { depression: { score: number; category: Scores["depressionCategory"] }; anxiety: { score: number; category: Scores["anxietyCategory"] }; stress: { score: number; category: Scores["stressCategory"] }; wemwbs: { score: number } } };
export function SharedReport({ reportId, appointmentId }: { reportId: string; appointmentId?: string }) {
  const r = useI18n().t.services.report;
  const dateLabel = useDateLabel();
  const [report, setReport] = useState<Report | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  function close() { current.current?.abort(); current.current = null; setReport(null); setBusy(false); setError(""); }
  async function open() {
    if (current.current) return;
    const controller = new AbortController(); current.current = controller;
    setBusy(true); setError(""); setReport(null);
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(reportId)}${appointmentId ? `?appointmentId=${encodeURIComponent(appointmentId)}` : ""}`, { cache: "no-store", signal: controller.signal });
      const body = await response.json();
      if (!response.ok || !body.success || body.data?.id !== reportId || !body.data?.scores?.wemwbs) throw new ReportError(r.accessDenied);
      if (!controller.signal.aborted) setReport(body.data);
    } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof ReportError ? cause.message : r.loadFailed); }
    finally { if (!controller.signal.aborted) { current.current = null; setBusy(false); } }
  }
  return <div className="ph-shared-report"><button type="button" className="ph-button" disabled={busy} onClick={() => report ? close() : void open()}>{busy ? r.checking : report ? r.close : r.open}</button>{error && <p role="alert">{error}</p>}{report && <section aria-label={r.region} className="wb-card"><h3>{r.title}</h3><p>{dateLabel(report.assessmentDate)}</p><ScoreCards scores={{ depressionScore: report.scores.depression.score, depressionCategory: report.scores.depression.category, anxietyScore: report.scores.anxiety.score, anxietyCategory: report.scores.anxiety.category, stressScore: report.scores.stress.score, stressCategory: report.scores.stress.category, wemwbsScore: report.scores.wemwbs.score }}/><p>{r.scope}</p><button type="button" className="ph-button" onClick={() => { close(); void open(); }}>{r.recheck}</button></section>}</div>;
}

"use client";

import Link from "next/link";
import type { Ref } from "react";
import { Icon } from "./icons";
import type { Instrument } from "@/lib/assessment/questionnaire-state";
import { useI18n } from "@/components/preferences/preference-provider";

/*
 * Interface copy for the two instrument introductions lives in the assessment
 * catalog (Phase 9 Sprint 4). Approved instrument instructions and response
 * labels are NOT translated: they come from the published question set and are
 * rendered verbatim (lang="id"), with a notice when the interface language differs.
 */
export type InstrumentIntroductionProps = {
  instrument: Instrument;
  questionCount: number;
  instructions: string;
  options: { value: number; label: string }[];
  /** Only meaningful for WEMWBS: every DASS-21 answer is server-acknowledged. */
  dassComplete?: boolean;
  dassMissing?: number;
  disabled: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  onStart: () => void;
  onBack?: () => void;
};

export function InstrumentIntroduction({ instrument, questionCount, instructions, options, dassComplete, dassMissing, disabled, headingRef, onStart, onBack }: InstrumentIntroductionProps) {
  const { t, locale } = useI18n();
  const text = t.assessment.instrument;
  const copy = text[instrument];
  const labels = text.labels;
  const values = options.map(o => o.value);
  const range = values.length ? `${Math.min(...values)}–${Math.max(...values)}` : "";
  const wemwbs = instrument === "WEMWBS";
  const id = `intro-${instrument.toLowerCase()}`;
  return <article className={`wb-intro${wemwbs ? " wb-intro-wemwbs" : ""}`} aria-labelledby={`${id}-title`}>
    <span className="wb-intro-part">{copy.part}</span>
    <h1 id={`${id}-title`} ref={headingRef} tabIndex={-1}>{copy.heading}</h1>
    {wemwbs && dassComplete && <p className="wb-intro-done"><Icon name="check"/>{text.completed}</p>}
    <p className="wb-intro-lead">{copy.lead}</p>
    {wemwbs && !dassComplete && !!dassMissing && <p className="wb-intro-warning" role="note">{text.dassIncomplete(dassMissing)}</p>}

    <dl className="wb-intro-facts">
      <div><dt>{labels.period}</dt><dd>{copy.period}</dd></div>
      <div><dt>{labels.count}</dt><dd>{text.questions(questionCount)}</dd></div>
      <div><dt>{labels.scale}</dt><dd>{range}</dd></div>
    </dl>

    <section className="wb-intro-section" aria-labelledby={`${id}-about`}>
      <h2 id={`${id}-about`}>{copy.fullName}</h2>
      <p>{copy.purpose}</p>
    </section>
    {locale !== "id" && <p className="wb-notice wb-translation-note" role="note">{t.assessment.approvedLanguage}</p>}
    <section className="wb-intro-section" aria-labelledby={`${id}-instructions`}>
      <h2 id={`${id}-instructions`}>{labels.instructions}</h2>
      <p className="wb-intro-instructions" lang="id">{instructions}</p>
    </section>
    <section className="wb-intro-section" aria-labelledby={`${id}-options`}>
      <h2 id={`${id}-options`}>{labels.options}</h2>
      <ol className="wb-intro-scale" lang="id">{options.map(o => <li key={o.value}><strong>{o.value}</strong><span>{o.label}</span></li>)}</ol>
    </section>

    <p className="wb-footnote wb-intro-note">{copy.note}{wemwbs ? ` ${text.kept}` : ""}</p>
    <div className="wb-question-actions wb-intro-actions">
      {onBack
        ? <button type="button" className="wb-button secondary" disabled={disabled} onClick={onBack}><span className="wb-back-arrow"><Icon name="arrow"/></span>{copy.back}</button>
        : <Link className="wb-button secondary" href="/participant/assessment"><span className="wb-back-arrow"><Icon name="arrow"/></span>{copy.back}</Link>}
      <button type="button" className="wb-button" disabled={disabled} onClick={onStart}>{copy.start}<Icon name="arrow"/></button>
    </div>
  </article>;
}

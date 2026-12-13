"use client";

import Link from "next/link";
import type { Ref } from "react";
import { Icon } from "./icons";
import type { Instrument } from "@/lib/assessment/questionnaire-state";

/*
 * Interface copy for the two instrument introductions. Kept in one object so a
 * later i18n sprint can move it into message catalogues. Approved instrument
 * instructions and response labels are NOT here: they come from the published
 * question set and are rendered verbatim.
 */
export const INSTRUMENT_INTRO_COPY = {
  DASS21: {
    part: "Bagian 1 dari 2",
    name: "DASS-21",
    fullName: "Depression Anxiety Stress Scales",
    heading: "Kenali perasaan Anda",
    lead: "Pada bagian ini, Anda akan menjawab pertanyaan mengenai pengalaman dan perasaan Anda selama satu minggu terakhir.",
    purpose: "DASS-21 membantu Anda merefleksikan gejala depresi, kecemasan, dan stres yang Anda alami.",
    period: "Satu minggu terakhir",
    note: "Hasil menggambarkan respons Anda, bukan diagnosis klinis.",
    start: "Mulai DASS-21",
    back: "Kembali",
  },
  WEMWBS: {
    part: "Bagian 2 dari 2",
    name: "WEMWBS",
    fullName: "Warwick–Edinburgh Mental Wellbeing Scale",
    heading: "Mari lanjut ke bagian berikutnya",
    lead: "Selanjutnya, Anda akan menjawab pertanyaan mengenai kesejahteraan dan pengalaman positif selama dua minggu terakhir.",
    completed: "Bagian DASS-21 telah selesai.",
    purpose: "WEMWBS membantu Anda merefleksikan perasaan positif dan keseharian Anda.",
    period: "Dua minggu terakhir",
    note: "Hasil menggambarkan respons Anda, bukan diagnosis klinis. Platform ini tidak memberikan kategori diagnosis untuk WEMWBS.",
    start: "Mulai WEMWBS",
    back: "Kembali ke DASS-21",
  },
  labels: { period: "Periode", count: "Jumlah", scale: "Skala jawaban", instructions: "Petunjuk pengisian", options: "Pilihan jawaban", questions: (n: number) => `${n} pertanyaan` },
  dassIncomplete: (n: number) => `Masih ada ${n} pertanyaan DASS-21 yang belum tersimpan. Lengkapi bagian tersebut sebelum mengirim asesmen.`,
  kept: "Jawaban yang sudah tersimpan tetap ada dan dapat diubah sebelum asesmen dikirim.",
} as const;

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
  const copy = INSTRUMENT_INTRO_COPY[instrument];
  const labels = INSTRUMENT_INTRO_COPY.labels;
  const values = options.map(o => o.value);
  const range = values.length ? `${Math.min(...values)}–${Math.max(...values)}` : "";
  const wemwbs = instrument === "WEMWBS";
  const id = `intro-${instrument.toLowerCase()}`;
  return <article className={`wb-intro${wemwbs ? " wb-intro-wemwbs" : ""}`} aria-labelledby={`${id}-title`}>
    <span className="wb-intro-part">{copy.part}</span>
    <h1 id={`${id}-title`} ref={headingRef} tabIndex={-1}>{copy.heading}</h1>
    {wemwbs && dassComplete && <p className="wb-intro-done"><Icon name="check"/>{INSTRUMENT_INTRO_COPY.WEMWBS.completed}</p>}
    <p className="wb-intro-lead">{copy.lead}</p>
    {wemwbs && !dassComplete && !!dassMissing && <p className="wb-intro-warning" role="note">{INSTRUMENT_INTRO_COPY.dassIncomplete(dassMissing)}</p>}

    <dl className="wb-intro-facts">
      <div><dt>{labels.period}</dt><dd>{copy.period}</dd></div>
      <div><dt>{labels.count}</dt><dd>{labels.questions(questionCount)}</dd></div>
      <div><dt>{labels.scale}</dt><dd>{range}</dd></div>
    </dl>

    <section className="wb-intro-section" aria-labelledby={`${id}-about`}>
      <h2 id={`${id}-about`}>{copy.fullName}</h2>
      <p>{copy.purpose}</p>
    </section>
    <section className="wb-intro-section" aria-labelledby={`${id}-instructions`}>
      <h2 id={`${id}-instructions`}>{labels.instructions}</h2>
      <p className="wb-intro-instructions">{instructions}</p>
    </section>
    <section className="wb-intro-section" aria-labelledby={`${id}-options`}>
      <h2 id={`${id}-options`}>{labels.options}</h2>
      <ol className="wb-intro-scale">{options.map(o => <li key={o.value}><strong>{o.value}</strong><span>{o.label}</span></li>)}</ol>
    </section>

    <p className="wb-footnote wb-intro-note">{copy.note}{wemwbs ? ` ${INSTRUMENT_INTRO_COPY.kept}` : ""}</p>
    <div className="wb-question-actions wb-intro-actions">
      {onBack
        ? <button type="button" className="wb-button secondary" disabled={disabled} onClick={onBack}><span className="wb-back-arrow"><Icon name="arrow"/></span>{copy.back}</button>
        : <Link className="wb-button secondary" href="/participant/assessment"><span className="wb-back-arrow"><Icon name="arrow"/></span>{copy.back}</Link>}
      <button type="button" className="wb-button" disabled={disabled} onClick={onStart}>{copy.start}<Icon name="arrow"/></button>
    </div>
  </article>;
}

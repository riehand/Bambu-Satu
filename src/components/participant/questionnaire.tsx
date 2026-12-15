"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Brand, Icon } from "./icons";
import { InstrumentIntroduction } from "./instrument-introduction";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";
import { LocalizedError, apiErrorText, useLocalizedText } from "@/components/preferences/localized-text";
import { firstIndexOf, initialStep, instrumentProgress, replaceAnswer, stepAfterDass, stepBefore, type Answer, type QuestionItem, type SaveStatus, type Step } from "@/lib/assessment/questionnaire-state";

export type QuestionnaireProps = {
  sessionId: string; initialRevision: number; initialAnswers: Answer[]; questions: QuestionItem[];
  dassInstructions: string; wemwbsInstructions: string;
  dassOptions: { value: number; label: string }[]; wemwbsOptions: { value: number; label: string }[];
};

function SubmissionConfirmation({ pending, onCancel, onConfirm }: {
  pending: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const c = useI18n().t.assessment.questionnaire.confirm;
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="wb-confirm-dialog" aria-labelledby="confirm-title"
    aria-describedby="confirm-description" onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}>
    <span className="wb-eyebrow">{c.eyebrow}</span>
    <h2 id="confirm-title">{c.title}</h2>
    <p id="confirm-description">{c.text}</p>
    <div className="wb-actions">
      <button ref={cancel} className="wb-button secondary" disabled={pending} onClick={onCancel}>{c.cancel}</button>
      <button className="wb-button" disabled={pending} aria-busy={pending} onClick={onConfirm}>{pending ? <><span className="wb-spinner" aria-hidden="true"/>{c.sending}</> : c.submit}</button>
    </div>
    {pending && <p role="status">{c.status}</p>}
  </dialog>;
}


export function Questionnaire(props: QuestionnaireProps) {
  const router = useRouter();
  // Interface copy only: the published items, instructions and response labels
  // in props are rendered verbatim whatever the interface language.
  const { t, locale } = useI18n();
  const q = t.assessment.questionnaire;
  const [answers, setAnswers] = useState(props.initialAnswers);
  // Answers the server has acknowledged, readable synchronously after an awaited save.
  const acknowledged = useRef(props.initialAnswers);
  const [step, setStep] = useState<Step>(() => initialStep(props.questions, props.initialAnswers));
  const [revision, setRevision] = useState(props.initialRevision);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useLocalizedText();
  const [draft, setDraft] = useState<Answer | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busy = useRef(false);
  const saving = useRef<Promise<boolean> | null>(null);
  const navigating = useRef(false);
  const [intent, setIntent] = useState<"next" | "previous" | "exit" | "review" | null>(null);
  const [notice, setNotice] = useState<"" | "dassGap" | "savedContinue">("");
  const heading = useRef<HTMLHeadingElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const restoreSubmitFocus = useRef(false);
  const intro = step.kind === "intro" ? step.instrument : null;
  const review = step.kind === "review";
  const index = step.kind === "question" ? step.index : review ? props.questions.length : firstIndexOf(props.questions, step.instrument);
  const question = step.kind === "question" ? props.questions[index] : undefined;
  const saved = question ? answers.find(a => a.questionId === question.id) : undefined;
  const selected = draft && question && draft.questionId === question.id ? draft.answerValue : saved?.answerValue;
  const isDass = intro ? intro === "DASS21" : question?.instrument === "DASS21";
  const lastDass = !!question && isDass && props.questions[index + 1]?.instrument === "WEMWBS";
  const dassProgress = instrumentProgress(props.questions, answers, "DASS21");
  const options = isDass ? props.dassOptions : props.wemwbsOptions;
  const dirty = status === "saving" || status === "error";
  const answeredCount = props.questions.filter(q => answers.some(a => a.questionId === q.id)).length;
  const missingCount = props.questions.length - answeredCount;
  const instrumentCounts = ["DASS21", "WEMWBS"].map(instrument =>
    props.questions.filter(q => q.instrument === instrument && answers.some(a => a.questionId === q.id)).length);

  useEffect(() => {
    if (!dirty && !submitting) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, submitting]);
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    // Wait until the modal is removed: the rest of the page is inert while open.
    if (!confirming && restoreSubmitFocus.current) {
      restoreSubmitFocus.current = false;
      if (!submitButton.current?.disabled) submitButton.current?.focus();
      else heading.current?.focus();
    }
  }, [confirming]);

  function save(answer: Answer): Promise<boolean> {
    if (saving.current) return saving.current;
    if (busy.current || conflict) return Promise.resolve(false);
    const request = persist(answer);
    saving.current = request;
    void request.finally(() => { if (saving.current === request) saving.current = null; });
    return request;
  }
  async function persist(answer: Answer): Promise<boolean> {
    busy.current = true; setNotice(""); setDraft(answer); setStatus("saving"); setError("");
    try {
      const response = await fetch(`/api/assessment/sessions/${props.sessionId}/answers`, {
        signal: AbortSignal.timeout(15000), method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision: revision, answers: [answer] }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.error?.code === "STALE_REVISION") setConflict(true);
        throw new LocalizedError(apiErrorText(result, response.status, t => t.assessment.questionnaire.notSaved, t => t.assessment.codes));
      }
      if (!result.success || result.data?.saved !== 1 || result.data?.revision !== revision + 1)
        throw new LocalizedError(t => t.assessment.questionnaire.unconfirmed);
      acknowledged.current = replaceAnswer(acknowledged.current, answer);
      setAnswers(acknowledged.current);
      setRevision(result.data.revision); setStatus("saved"); setDraft(null);
      return true;
    } catch (e) {
      setStatus("error"); setError(e instanceof Error && e.name === "TimeoutError" ? t => t.assessment.questionnaire.timeout
        : e instanceof LocalizedError ? e.text : t => t.assessment.questionnaire.disconnected);
      return false;
    } finally { busy.current = false; }
  }
  async function navigate(next: Step | "exit" | "after-dass") {
    if (navigating.current || submitting || conflict) return;
    navigating.current = true;
    setIntent(next === "exit" ? "exit" : next === "after-dass" ? "next" : next.kind === "review" ? "review"
      : next.kind === "question" && (next.index > index || (intro !== null && next.index >= index)) ? "next" : "previous");
    try {
      const persisted = saving.current ? await saving.current : draft ? await save(draft) : true;
      if (!persisted) return;
      if (next === "exit") { router.push("/participant/dashboard"); return; }
      // The DASS-21 -> WEMWBS boundary is decided from acknowledged answers only.
      const target = next === "after-dass" ? stepAfterDass(props.questions, acknowledged.current) : next;
      const gap = next === "after-dass" && target.kind === "question" && props.questions[target.index]?.instrument === "DASS21";
      setStep(target); setStatus("idle"); setError("");
      setNotice(gap ? "dassGap" : target.kind === "question" && (saved || draft) ? "savedContinue" : "");
    } finally {
      navigating.current = false;
      setIntent(null);
    }
  }
  function move(next: number) { void navigate({ kind: "question", index: next }); }
  function forward() {
    if (lastDass) void navigate("after-dass");
    else if (index + 1 >= props.questions.length) void navigate({ kind: "review" });
    else move(index + 1);
  }
  function startInstrument(instrument: "DASS21" | "WEMWBS") {
    // Explicit user action only; no request is made by viewing an introduction.
    move(firstIndexOf(props.questions, instrument));
  }
  function closeConfirmation() {
    restoreSubmitFocus.current = true;
    setConfirming(false);
  }
  async function submit() {
    if (busy.current || navigating.current || missingCount !== 0 || conflict) return;
    busy.current = true; setSubmitting(true); setError("");
    try {
      const response = await fetch(`/api/assessment/sessions/${props.sessionId}/submit`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision: revision }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.error?.code === "STALE_REVISION") setConflict(true);
        throw new LocalizedError(apiErrorText(result, response.status, t => t.assessment.questionnaire.submitFailed, t => t.assessment.codes));
      }
      if (!result.success || result.data?.status !== "COMPLETED") throw new LocalizedError(t => t.assessment.questionnaire.submitUnconfirmed);
      router.replace(`/participant/assessment/${props.sessionId}/results`);
    } catch (e) {
      setError(e instanceof LocalizedError ? e.text : t => t.assessment.questionnaire.submitConnection);
      setSubmitting(false); busy.current = false; closeConfirmation();
    }
  }
  function leave() {
    void navigate("exit");
  }

  return <>
    <header className="wb-question-header"><Brand/><strong>{q.header}</strong>
      <div className="wb-question-tools"><PreferenceControls compact/><button className="wb-button secondary" disabled={!!intent || submitting || conflict} aria-busy={intent === "exit"} onClick={leave}>{intent === "exit" ? <><span className="wb-spinner" aria-hidden="true"/>{q.savingProgress}</> : q.saveLater}</button></div>
    </header>
    <main className="wb-question-main" id="main-content">
      <div className={`wb-progress${!isDass && !review ? " wb-progress-wemwbs" : ""}`}>
        <div className="wb-progress-labels">
          <strong>{review ? q.review : isDass ? q.dassPart : q.wemwbsPart}</strong>
          <span>{review ? q.complete(answeredCount) : intro ? q.introLabel : q.questionOf(question!.questionNumber, isDass ? 21 : 14)}</span>
        </div>
        <progress value={answeredCount} max={35} aria-label={q.savedCount(answeredCount)}/>
        <div className="wb-progress-summary"><p>{q.savedCount(answeredCount)}</p>
          <p>DASS-21 {instrumentCounts[0]}/21 · WEMWBS {instrumentCounts[1]}/14</p></div>
      </div>
      <section className="wb-question-card">
        {intro ? <InstrumentIntroduction instrument={intro} headingRef={heading} disabled={!!intent || conflict}
          questionCount={props.questions.filter(q => q.instrument === intro).length}
          instructions={intro === "DASS21" ? props.dassInstructions : props.wemwbsInstructions}
          options={intro === "DASS21" ? props.dassOptions : props.wemwbsOptions}
          dassComplete={dassProgress.complete} dassMissing={dassProgress.total - dassProgress.saved}
          onStart={() => startInstrument(intro)}
          onBack={intro === "WEMWBS" ? () => move(firstIndexOf(props.questions, "WEMWBS") - 1) : undefined}/>
        : review ? <>
          <span className="wb-eyebrow">{q.reviewEyebrow}</span>
          <h1 ref={heading} tabIndex={-1}>{q.reviewTitle}</h1>
          <p>{q.reviewLead}</p>
          {locale !== "id" && <p className="wb-notice wb-translation-note" role="note">{t.assessment.approvedLanguage}</p>}
          {missingCount > 0 && <p role="alert" className="wb-error-text">{q.missing(missingCount)}</p>}
          {(["DASS21", "WEMWBS"] as const).map(instrument => <section className="wb-review-group" key={instrument} aria-label={q.reviewGroup(instrument === "DASS21" ? "DASS-21" : "WEMWBS")}>
            <h2>{instrument === "DASS21" ? "DASS-21" : "WEMWBS"} <small>{instrumentCounts[instrument === "DASS21" ? 0 : 1]}/{instrument === "DASS21" ? 21 : 14} {q.groupSaved}</small></h2>
            <div className="wb-review-list">{props.questions.map((item, i) => {
              if (item.instrument !== instrument) return null;
              const answer = answers.find(a => a.questionId === item.id);
              const label = (instrument === "DASS21" ? props.dassOptions : props.wemwbsOptions).find(o => o.value === answer?.answerValue)?.label;
              return <button key={item.id} disabled={submitting || !!intent || conflict} onClick={() => move(i)}>
                <span className="wb-review-copy"><strong lang="id">{item.questionNumber}. {item.questionText}</strong>
                  {answer ? <span><span>{answer.answerValue}</span> · <span lang="id">{label}</span></span> : <span>{q.unanswered}</span>}</span>
                <span className="wb-review-edit">{answer ? q.edit : q.complete2}<Icon name="arrow"/></span>
              </button>;
            })}</div>
          </section>)}
          {error && <p role="alert" className="wb-error-text">{error}</p>}
          {conflict && <button className="wb-button secondary" onClick={() => window.location.reload()}>{q.reload}</button>}
          <div className="wb-question-actions">
            <button className="wb-button secondary" disabled={submitting || !!intent || conflict} onClick={() => move(34)}>{q.back}</button>
            <button ref={submitButton} className="wb-button" disabled={submitting || missingCount !== 0 || conflict} onClick={() => setConfirming(true)}>{q.submit}<Icon name="arrow"/></button>
          </div>
        </> : <>
          <p className="wb-timeframe">{isDass ? q.dassTimeframe : q.wemwbsTimeframe}</p>
          <fieldset disabled={status === "saving" || !!intent || conflict}>
            <legend><h1 ref={heading} tabIndex={-1} lang="id">{question!.questionText}</h1></legend>
            {locale !== "id" && <p className="wb-translation-inline">{t.assessment.approvedLanguage}</p>}
            <p className="wb-question-instruction" lang="id">{isDass ? props.dassInstructions : props.wemwbsInstructions}</p>
            <div className="wb-answers">{options.map(option => <label className="wb-answer" key={`${question!.id}-${option.value}`}>
              <strong>{option.value}</strong><span lang="id">{option.label}</span>
              <input type="radio" name={question!.id} value={option.value} checked={selected === option.value}
                onChange={() => void save({ questionId: question!.id, answerValue: option.value })}/>
            </label>)}</div>
          </fieldset>
          <div className="wb-save-status" role="status" aria-live="polite">
            {(status === "saved" || (saved && status === "idle")) && <Icon name="check"/>}
            {status === "saving" && <span className="wb-spinner" aria-hidden="true"/>}
            {status === "idle" && notice ? q[notice] : q.save[saved && status === "idle" ? "saved" : status]}
          </div>
          {error && <div role="alert"><p className="wb-error-text">{error}</p>
            {conflict ? <button className="wb-button secondary" onClick={() => window.location.reload()}>{q.reload}</button>
              : <button className="wb-button secondary" disabled={status === "saving"} onClick={() => draft && void save(draft)}>{q.retrySave}</button>}
          </div>}
          <div className="wb-question-actions">
            <button className="wb-button secondary" disabled={!!intent || conflict} aria-busy={intent === "previous"} onClick={() => void navigate(stepBefore(props.questions, index))}>{intent === "previous" ? <><span className="wb-spinner" aria-hidden="true"/>{q.savingAnswer}</> : <><span className="wb-back-arrow"><Icon name="arrow"/></span>{q.previous}</>}</button>
            <button className="wb-button" disabled={selected === undefined || !!intent || conflict} aria-busy={intent === "next" || intent === "review"} onClick={forward}>
              {intent === "next" || intent === "review" ? <><span className="wb-spinner" aria-hidden="true"/>{q.savingAnswer}</> : <>{index === props.questions.length - 1 ? q.toReview : lastDass ? q.toWemwbs : q.next}<Icon name="arrow"/></>}
            </button>
          </div>
          {index !== props.questions.length - 1 && <button className="wb-review-link" disabled={!!intent || conflict} onClick={() => void navigate({ kind: "review" })}>{q.reviewAll(answeredCount)}</button>}
        </>}
      </section>
      <p className="wb-footnote">{q.footnote}</p>
      {review && <Link href="/participant/assessment" className="wb-muted" aria-disabled={submitting} onClick={e => { if (submitting) e.preventDefault(); }}>{q.about}</Link>}
    </main>
    {confirming && <SubmissionConfirmation pending={submitting} onCancel={closeConfirmation} onConfirm={() => void submit()}/>}
  </>;
}

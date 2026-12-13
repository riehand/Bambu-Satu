export type Answer = { questionId: string; answerValue: number };
export type Instrument = "DASS21" | "WEMWBS";
export type QuestionItem = { id: string; instrument: Instrument; questionNumber: number; questionText: string };
export function resumeIndex(questions: QuestionItem[], answers: Answer[]) {
  const firstMissing = questions.findIndex(q => !answers.some(a => a.questionId === q.id));
  return firstMissing < 0 ? questions.length : firstMissing;
}
export function replaceAnswer(answers: Answer[], answer: Answer) { return [...answers.filter(a => a.questionId !== answer.questionId), answer]; }
export type SaveStatus = "idle" | "saving" | "saved" | "error";
export function saveStatusLabel(status: SaveStatus) {
  return { idle: "Pilih jawaban yang paling sesuai untuk Anda.", saving: "Menyimpan jawaban…", saved: "Jawaban tersimpan di akun Anda.", error: "Jawaban belum tersimpan. Silakan coba lagi." }[status];
}

/*
 * Instrument workflow (Phase 9 Sprint 2). The introduction screens are derived
 * from the persisted answers only: no database column, no browser storage.
 * Completeness is checked per question ID, never by answer count, so
 * non-contiguous answers resolve correctly.
 */
export type Step = { kind: "intro"; instrument: Instrument } | { kind: "question"; index: number } | { kind: "review" };
const answered = (answers: Answer[], id: string) => answers.some(a => a.questionId === id);
export function instrumentProgress(questions: QuestionItem[], answers: Answer[], instrument: Instrument) {
  const items = questions.filter(q => q.instrument === instrument);
  const saved = items.filter(q => answered(answers, q.id)).length;
  return { saved, total: items.length, complete: items.length > 0 && saved === items.length };
}
export function firstIndexOf(questions: QuestionItem[], instrument: Instrument) {
  return questions.findIndex(q => q.instrument === instrument);
}
export function firstMissingIndex(questions: QuestionItem[], answers: Answer[], instrument: Instrument) {
  return questions.findIndex(q => q.instrument === instrument && !answered(answers, q.id));
}
/** Where a fresh page load (resume or refresh) starts. */
export function initialStep(questions: QuestionItem[], answers: Answer[]): Step {
  const dass = instrumentProgress(questions, answers, "DASS21");
  const wemwbs = instrumentProgress(questions, answers, "WEMWBS");
  if (dass.saved === 0) return { kind: "intro", instrument: "DASS21" };
  if (dass.complete && wemwbs.saved === 0) return { kind: "intro", instrument: "WEMWBS" };
  const index = resumeIndex(questions, answers);
  return index === questions.length ? { kind: "review" } : { kind: "question", index };
}
/**
 * Moving forward past the last DASS-21 question, using answers the server has
 * acknowledged. Missing DASS-21 answers send the participant back to the first
 * gap; the WEMWBS introduction is shown only before any WEMWBS answer exists,
 * so editing from review does not replay it.
 */
export function stepAfterDass(questions: QuestionItem[], answers: Answer[]): Step {
  const gap = firstMissingIndex(questions, answers, "DASS21");
  if (gap >= 0) return { kind: "question", index: gap };
  if (instrumentProgress(questions, answers, "WEMWBS").saved === 0) return { kind: "intro", instrument: "WEMWBS" };
  return { kind: "question", index: firstIndexOf(questions, "WEMWBS") };
}
/** Previous from the first question of an instrument returns to its introduction. */
export function stepBefore(questions: QuestionItem[], index: number): Step {
  const question = questions[index];
  if (question && firstIndexOf(questions, question.instrument) === index) return { kind: "intro", instrument: question.instrument };
  return { kind: "question", index: Math.max(0, index - 1) };
}

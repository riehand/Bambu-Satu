import { describe, expect, it } from "vitest";
import { initialStep, instrumentProgress, stepAfterDass, stepBefore, type Answer, type QuestionItem } from "@/lib/assessment/questionnaire-state";

// Synthetic placeholders only; no instrument wording.
const questions: QuestionItem[] = [
  ...Array.from({ length: 21 }, (_, i) => ({ id: `d${i}`, instrument: "DASS21" as const, questionNumber: i + 1, questionText: `Synthetic D${i + 1}` })),
  ...Array.from({ length: 14 }, (_, i) => ({ id: `w${i}`, instrument: "WEMWBS" as const, questionNumber: i + 1, questionText: `Synthetic W${i + 1}` })),
];
const at = (...indexes: number[]): Answer[] => indexes.map(i => ({ questionId: questions[i].id, answerValue: 1 }));
const span = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

describe("assessment instrument workflow", () => {
  it("starts a new assessment at the DASS-21 introduction", () => {
    expect(initialStep(questions, [])).toEqual({ kind: "intro", instrument: "DASS21" });
  });
  it("shows the DASS-21 introduction while no DASS-21 answer exists, even with WEMWBS answers", () => {
    expect(initialStep(questions, at(21, 22))).toEqual({ kind: "intro", instrument: "DASS21" });
  });
  it("resumes partial DASS-21 at the first unanswered question", () => {
    expect(initialStep(questions, at(0))).toEqual({ kind: "question", index: 1 });
    expect(initialStep(questions, at(...span(0, 21).filter(i => i !== 4)))).toEqual({ kind: "question", index: 4 });
  });
  it("resumes complete DASS-21 without WEMWBS answers at the WEMWBS introduction", () => {
    expect(initialStep(questions, at(...span(0, 21)))).toEqual({ kind: "intro", instrument: "WEMWBS" });
  });
  it("does not treat 21 answers as DASS-21 completion when one of them is WEMWBS", () => {
    const answers = at(...span(0, 20), 21);
    expect(answers).toHaveLength(21);
    expect(instrumentProgress(questions, answers, "DASS21")).toEqual({ saved: 20, total: 21, complete: false });
    expect(initialStep(questions, answers)).toEqual({ kind: "question", index: 20 });
  });
  it("resumes partial WEMWBS at the first unanswered WEMWBS question", () => {
    expect(initialStep(questions, at(...span(0, 24)))).toEqual({ kind: "question", index: 24 });
  });
  it("prefers an earlier DASS-21 gap over WEMWBS progress", () => {
    expect(initialStep(questions, at(...span(0, 35).filter(i => i !== 4)))).toEqual({ kind: "question", index: 4 });
  });
  it("opens review when all 35 answers are saved", () => {
    expect(initialStep(questions, at(...span(0, 35)))).toEqual({ kind: "review" });
  });
  it("ignores answers to unknown question IDs", () => {
    expect(initialStep(questions, [{ questionId: "foreign", answerValue: 1 }])).toEqual({ kind: "intro", instrument: "DASS21" });
  });

  it("moves from the last DASS-21 question to the WEMWBS introduction only when DASS-21 is complete", () => {
    expect(stepAfterDass(questions, at(...span(0, 21)))).toEqual({ kind: "intro", instrument: "WEMWBS" });
  });
  it("sends the participant to the first DASS-21 gap instead of claiming completion", () => {
    expect(stepAfterDass(questions, at(...span(0, 20)))).toEqual({ kind: "question", index: 20 });
    expect(stepAfterDass(questions, at(...span(1, 21)))).toEqual({ kind: "question", index: 0 });
  });
  it("does not replay the WEMWBS introduction once WEMWBS answers exist", () => {
    expect(stepAfterDass(questions, at(...span(0, 23)))).toEqual({ kind: "question", index: 21 });
  });

  it("returns from the first question of each instrument to its introduction", () => {
    expect(stepBefore(questions, 0)).toEqual({ kind: "intro", instrument: "DASS21" });
    expect(stepBefore(questions, 21)).toEqual({ kind: "intro", instrument: "WEMWBS" });
    expect(stepBefore(questions, 5)).toEqual({ kind: "question", index: 4 });
    expect(stepBefore(questions, 22)).toEqual({ kind: "question", index: 21 });
  });
});

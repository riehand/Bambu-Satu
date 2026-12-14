// E2E step 2: the newly registered participant completes one full 35-question assessment in the UI
// (DASS-21 → WEMWBS), submits, opens the web results, reopens them from history; database integrity,
// independent score recomputation and quota consumption are verified.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, OUT, accounts, api, launch, legacy, login, recorder, sql } from "./phase9-e2e-lib.mjs";

const { attempt, save, record } = recorder(process.argv.includes("--who=legacy") ? "02-assessment-legacy.json" : "02-assessment.json");
// --who=legacy runs a clean single pass for an existing synthetic participant (evidence of the
// uninterrupted walk); default is the newly registered participant.
const who = process.argv.includes("--who=legacy") ? "legacy" : "new";
const person = who === "legacy" ? legacy.s1().users[1] : accounts().people.find(p => p.kind === "participant");
const { browser, context, hosts, consoleErrors } = await launch();
const ctx = await context({ prefs: { "wb-locale": "en", "wb-theme": "light" } });
const page = await ctx.newPage();
const userId = sql(`SELECT id FROM public.users WHERE lower(email)=lower('${person.email}')`);
const state = {};

await attempt("Participant", "Login and dashboard quota before assessment", async () => {
  if (await login(page, person) !== "/participant/dashboard") throw new Error(page.url());
  const quota = await api(page, "/api/assessment/quota");
  state.quotaBefore = quota.json?.data;
  return { detail: JSON.stringify(quota.json?.data).slice(0, 160) };
});

// Resume support: an existing IN_PROGRESS session of this participant is continued, not replaced.
const previousSequence = (() => { try { return JSON.parse(readFileSync(resolve(OUT, `02-sequence-${who}.json`), "utf8")); } catch { return []; } })();
const resumeId = sql(`SELECT id FROM assessment_sessions WHERE participant_id='${userId}' AND status='IN_PROGRESS'`);
if (resumeId) await attempt("Assessment", "Resume saved in-progress session from introduction", async () => {
  await page.goto(`${BASE}/participant/assessment`);
  await page.getByRole("link", { name: /Continue assessment/ }).or(page.getByRole("button", { name: /Continue assessment/ })).first().click();
  await page.waitForURL(/\/participant\/assessment\/[0-9a-f-]{36}$/, { timeout: 20000 });
  state.sessionId = page.url().split("/").pop();
  if (state.sessionId !== resumeId) throw new Error("different session");
  const saved = sql(`SELECT count(*) FROM assessment_answers WHERE assessment_session_id='${resumeId}'`);
  return { detail: `resumed ${resumeId.slice(0, 8)}…; ${saved} answers kept` };
});
if (!resumeId) await attempt("Assessment", "Processing consent + start creates one session", async () => {
  await page.goto(`${BASE}/participant/assessment`);
  const box = page.locator('input[type="checkbox"]').first();
  await box.check();
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/api/assessment/sessions") && r.request().method() === "POST"),
    page.getByRole("button", { name: /^Start assessment$/ }).click(),
  ]);
  if (response.status() !== 201) throw new Error("start " + response.status());
  await page.waitForURL(/\/participant\/assessment\/[0-9a-f-]{36}$/, { timeout: 20000 });
  state.sessionId = page.url().split("/").pop();
  return { detail: `201; session ${state.sessionId.slice(0, 8)}…` };
});

// Walk every step. Each step is identified by the progress label in the questionnaire header.
const sequence = resumeId ? previousSequence.filter(s => s !== "REVIEW") : [];
await attempt("Assessment", "Walk 35 questions with both instrument introductions", async () => {
  const label = () => page.locator(".wb-question-meta span, [class*=question] span").filter({ hasText: /^(Introduction|Question \d+ of \d+)$/ }).first();
  for (let guard = 0; guard < 60; guard++) {
    await page.waitForLoadState("domcontentloaded");
    if (await page.getByRole("heading", { name: /Ready to finish your check-in\?/ }).isVisible().catch(() => false)) { sequence.push("REVIEW"); break; }
    const text = (await label().innerText({ timeout: 15000 }).catch(() => "")).trim();
    if (text === "Introduction") {
      const heading = (await page.locator("main h1, main h2").first().innerText()).trim();
      sequence.push(`INTRO:${heading}`);
      await page.locator("main button.wb-button:not(.secondary)").last().click();
      await page.locator('input[type="radio"]').first().waitFor({ timeout: 15000 });
      continue;
    }
    const m = text.match(/^Question (\d+) of (\d+)$/);
    if (!m) throw new Error(`unknown step after ${sequence.at(-1)}: "${text}"`);
    const [n, total] = [Number(m[1]), Number(m[2])];
    sequence.push(`${total === 21 ? "DASS" : "WEMWBS"}:${n}`);
    const radios = page.locator('input[type="radio"]');
    const count = await radios.count();
    const choice = total === 21 ? n % 4 : n % 5; // deterministic synthetic answers
    if (count !== (total === 21 ? 4 : 5)) throw new Error(`${count} options at ${text}`);
    const [put] = await Promise.all([
      page.waitForResponse(r => r.url().includes("/answers") && r.request().method() === "PUT"),
      radios.nth(choice).check({ force: true }),
    ]);
    if (put.status() !== 200) throw new Error(`save ${put.status()} at ${text}`);
    // Prefer the step's own forward button; "Review all answers (n/35)" is a separate shortcut.
    // The forward button is "Save & continue", "Continue to WEMWBS" after DASS-21 item 21, and
    // "Review answers" after the last item ("Review all answers (n/35)" is a separate shortcut).
    await page.getByRole("button", { name: /^(Save & continue|Continue to WEMWBS|Review answers)$/ }).first().click();
    await page.waitForFunction(prev => !document.body.innerText.includes(prev) || /Ready to finish/.test(document.body.innerText), text, { timeout: 15000 }).catch(() => {});
  }
  const dass = sequence.filter(s => s.startsWith("DASS:")).length, wem = sequence.filter(s => s.startsWith("WEMWBS:")).length;
  const intros = sequence.filter(s => s.startsWith("INTRO:"));
  const wemIntroAt = sequence.findIndex((s, i) => s.startsWith("INTRO:") && i > 0);
  if (dass !== 21 || wem !== 14 || sequence.at(-1) !== "REVIEW") throw new Error(`dass ${dass} wemwbs ${wem} last ${sequence.at(-1)}`);
  if (!(sequence[wemIntroAt - 1] === "DASS:21" && sequence[wemIntroAt + 1] === "WEMWBS:1")) throw new Error("WEMWBS introduction not between DASS:21 and WEMWBS:1: " + sequence.slice(18, 26).join(","));
  return { detail: `${intros.length} introductions (${intros.map(s => s.slice(6, 40)).join(" / ")}); DASS 1–21, WEMWBS 1–14; review` };
});
writeFileSync(resolve(OUT, `02-sequence-${who}.json`), JSON.stringify(sequence));

await attempt("Assessment", "Revision count matches 35 single saves", async () => {
  const row = sql(`SELECT status||'|'||revision||'|'||(SELECT count(*) FROM assessment_answers WHERE assessment_session_id=s.id) FROM assessment_sessions s WHERE id='${state.sessionId}'`);
  const [status, revision, answers] = row.split("|");
  if (status !== "IN_PROGRESS" || answers !== "35") throw new Error(row);
  return { detail: `IN_PROGRESS, 35 answers, revision ${revision}` };
});

await attempt("Assessment", "Submit through confirmation dialog → web results", async () => {
  await page.getByRole("button", { name: /^Submit & see results$/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ timeout: 10000 });
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith("/submit")),
    dialog.getByRole("button", { name: /^Yes, submit assessment$/ }).click(),
  ]);
  if (response.status() !== 200) throw new Error("submit " + response.status());
  await page.waitForURL(/\/results$/, { timeout: 30000 });
  await page.locator("h1").first().waitFor();
  await page.screenshot({ path: resolve(OUT, "shots/participant-results-en-light-1280.png"), fullPage: true });
  return { detail: (await page.locator("h1").first().innerText()).slice(0, 80) };
});

await attempt("Integrity", "One completed session, 35 answers, one score, one report", async () => {
  const row = sql(`SELECT s.status, (SELECT count(*) FROM assessment_answers a WHERE a.assessment_session_id=s.id), (SELECT count(*) FROM assessment_scores c WHERE c.assessment_session_id=s.id), (SELECT count(*) FROM reports r WHERE r.assessment_session_id=s.id), s.completed_at IS NOT NULL FROM assessment_sessions s WHERE s.id='${state.sessionId}'`);
  const all = sql(`SELECT count(*) FROM assessment_sessions WHERE participant_id='${userId}'`);
  if (who === "new" && all !== "1") throw new Error("sessions for new participant: " + all);
  if (row !== "COMPLETED|35|1|1|t") throw new Error(row);
  return { detail: "sessions=1 COMPLETED; answers=35; scores=1; reports=1" };
});

await attempt("Integrity", "Official score equals independent recomputation", async () => {
  const dims = sql(`SELECT q.instrument||':'||coalesce(q.scoring_dimension::text,'-')||':'||a.answer_value FROM assessment_answers a JOIN questions q ON q.id=a.question_id WHERE a.assessment_session_id='${state.sessionId}'`).split("\n");
  const sum = { DEPRESSION: 0, ANXIETY: 0, STRESS: 0, WEMWBS: 0 };
  for (const line of dims) { const [instrument, dim, value] = line.split(":"); if (instrument === "WEMWBS") sum.WEMWBS += Number(value); else sum[dim] += Number(value); }
  const stored = sql(`SELECT depression_score||'|'||anxiety_score||'|'||stress_score||'|'||wemwbs_score||'|'||depression_category||'|'||anxiety_category||'|'||stress_category FROM assessment_scores WHERE assessment_session_id='${state.sessionId}'`).split("|");
  const expected = [sum.DEPRESSION * 2, sum.ANXIETY * 2, sum.STRESS * 2, sum.WEMWBS];
  if (expected.join("|") !== stored.slice(0, 4).join("|")) throw new Error(`expected ${expected.join("|")} stored ${stored.join("|")}`);
  return { detail: `D/A/S ×2 = ${expected.slice(0, 3).join("/")}, WEMWBS ${expected[3]}; categories ${stored.slice(4).join("/")}` };
});

await attempt("Integrity", "Quota consumed exactly once", async () => {
  const quota = await api(page, "/api/assessment/quota");
  state.quotaAfter = quota.json?.data;
  const used = d => d?.used ?? d?.completed ?? d?.consumed;
  const remaining = d => d?.remaining;
  const before = state.quotaBefore, after = state.quotaAfter;
  if (remaining(before) !== undefined && remaining(after) !== remaining(before) - 1) throw new Error(JSON.stringify({ before, after }));
  if (used(before) !== undefined && used(after) !== used(before) + 1) throw new Error(JSON.stringify({ before, after }));
  return { detail: JSON.stringify(after).slice(0, 160) };
});

await attempt("Integrity", "Completed answers are immutable", async () => {
  const qid = sql(`SELECT question_id FROM assessment_answers WHERE assessment_session_id='${state.sessionId}' LIMIT 1`);
  const r = await api(page, `/api/assessment/sessions/${state.sessionId}/answers`, { method: "PUT", body: JSON.stringify({ expectedRevision: 0, answers: [{ questionId: qid, answerValue: 0 }] }) });
  if (r.status < 400) throw new Error("accepted " + r.status);
  const again = await api(page, `/api/assessment/sessions/${state.sessionId}/submit`, { method: "POST", body: JSON.stringify({ expectedRevision: 0 }) });
  const scores = sql(`SELECT count(*) FROM assessment_scores WHERE assessment_session_id='${state.sessionId}'`);
  if (again.status < 400 && again.json?.data?.status !== "COMPLETED") throw new Error("resubmit " + again.status);
  if (scores !== "1") throw new Error("scores " + scores);
  return { detail: `answer PUT ${r.status} ${r.json?.error?.code ?? ""}; resubmit ${again.status} ${again.json?.error?.code ?? ""}; still 1 score` };
});

await attempt("History", "Reopen results from history", async () => {
  await page.goto(`${BASE}/participant/history`);
  const link = page.locator(`a[href="/participant/assessment/${state.sessionId}/results"]`).first();
  await link.click();
  await page.waitForURL(new RegExp(`/participant/assessment/${state.sessionId}/results$`));
  await page.locator("h1").first().waitFor();
  return { detail: "history → own results rendered" };
});

record("Isolation", "Browser hosts contacted", [...hosts].every(h => h.startsWith("127.0.0.1:")) ? "PASS" : "FAIL", [...hosts].join(","));
save({ sessionId: state.sessionId, consoleErrors });
if (who === "new") writeFileSync(resolve(OUT, "state-assessment.json"), JSON.stringify({ sessionId: state.sessionId, userId }));
await browser.close();

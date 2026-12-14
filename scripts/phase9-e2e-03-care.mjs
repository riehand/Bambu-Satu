// E2E step 3: psychologist profile + availability, participant booking with explicit report consent,
// accept/decline, web report access and denial, consent withdrawal, consultation check-in/start/chat/
// end and post-end restrictions, cross-psychologist denial. Each check says UI or API (same-origin
// fetch from the signed-in page, i.e. the real route handlers and gateways).
import { writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, OUT, accounts, api, fixtureSql, launch, legacy, login, recorder, sql, randomUUID } from "./phase9-e2e-lib.mjs";

const { attempt, save, record } = recorder("03-care.json");
const people = accounts().people;
const psy = people.find(p => p.kind === "psychologist"), participant = people.find(p => p.kind === "participant");
const otherParticipant = legacy.s1().users[1], strangerParticipant = legacy.s1().users[0], strangerPsy = legacy.s3().psychologists[0];
const psyId = sql(`SELECT id FROM users WHERE lower(email)=lower('${psy.email}')`);
const assessment = JSON.parse(readFileSync(resolve(OUT, "state-assessment.json"), "utf8"));
const report1 = sql(`SELECT id FROM reports WHERE assessment_session_id='${assessment.sessionId}'`);
const jakarta = offset => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(Date.now() + offset * 86400000));
// Each run uses the first two future days on which this psychologist has no availability rows yet.
const used = new Set(sql(`SELECT availability_date::text FROM psychologist_availability WHERE psychologist_id='${psyId}'`).split("\n").filter(Boolean));
const freeDays = []; for (let offset = 3; freeDays.length < 2 && offset < 60; offset++) if (!used.has(jakarta(offset))) freeDays.push(jakarta(offset));
const [D1, D2] = freeDays;
const state = { D1, D2 };
const { browser, context, hosts, consoleErrors } = await launch();
const en = { prefs: { "wb-locale": "en", "wb-theme": "light" } };
const psyPage = await (await context(en)).newPage();
const parPage = await (await context(en)).newPage();
const othPage = await (await context(en)).newPage();
const strangerPage = await (await context(en)).newPage();
const strangerPsyPage = await (await context(en)).newPage();

// ---------- Psychologist: login, profile, availability ----------
await attempt("Psychologist", "Login routes to psychologist dashboard (UI)", async () => {
  const path = await login(psyPage, psy); if (path !== "/psychologist/dashboard") throw new Error(path); return { detail: path };
});
const profile = { professionalTitle: "Psikolog Klinis (sintetis)", shortBio: `Profil sintetis untuk uji penerimaan E2E lokal (run ${Date.now().toString(36)}).`, areasOfFocus: "Stres akademik\nKecemasan", languages: "Indonesia\nEnglish", consultationMethod: "Daring" };
await attempt("Psychologist", "Save professional profile (UI) and reload", async () => {
  await psyPage.goto(`${BASE}/psychologist/profile`);
  for (const [key, value] of Object.entries(profile)) await psyPage.locator(`#profile-${key}`).fill(value);
  const [response] = await Promise.all([psyPage.waitForResponse(r => r.url().endsWith("/api/psychologist/profile") && r.request().method() === "PATCH"), psyPage.locator("form.ph-profile-form button[type=submit]").click()]);
  if (response.status() !== 200) throw new Error("PATCH " + response.status());
  await psyPage.reload();
  for (const [key, value] of Object.entries(profile)) { const got = await psyPage.locator(`#profile-${key}`).inputValue(); if (got.trim() !== value) throw new Error(`${key}: ${got}`); }
  return { detail: "PATCH 200; 5 fields persisted after reload" };
});
async function setDay(date, types) {
  // Wait for hydration (the editor's own first GET) before choosing a date, then for that date's GET.
  await Promise.all([psyPage.waitForResponse(r => r.url().includes("/api/psychologist/availability?date=")), psyPage.goto(`${BASE}/psychologist/dashboard`)]);
  const card = psyPage.locator("section.ph-availability");
  await Promise.all([psyPage.waitForResponse(r => r.url().includes(`/api/psychologist/availability?date=${date}`)), card.locator('input[type="date"]').fill(date)]);
  const boxes = card.locator('.ph-session-list input[type="checkbox"]');
  await psyPage.waitForFunction(() => !document.querySelector(".ph-session-list[aria-busy=true]"));
  for (const [i, type] of ["MORNING", "AFTERNOON", "EVENING"].entries()) { if (await boxes.nth(i).isEnabled()) await boxes.nth(i).setChecked(types.includes(type)); }
  const [response] = await Promise.all([psyPage.waitForResponse(r => r.url().includes(`/api/psychologist/availability/${date}`) && r.request().method() === "PUT"), card.getByRole("button", { name: /^Save availability$/ }).click()]);
  if (response.status() !== 200) throw new Error("PUT " + response.status());
  const rows = sql(`SELECT session_type||':'||status FROM psychologist_availability WHERE psychologist_id='${psyId}' AND availability_date='${date}' ORDER BY 1`);
  return rows.replace(/\n/g, ",");
}
await attempt("Psychologist", `Manage availability ${D1}: three sessions (UI)`, async () => ({ detail: await setDay(D1, ["MORNING", "AFTERNOON", "EVENING"]) }));
await attempt("Psychologist", `Manage availability ${D2}: morning only (UI)`, async () => ({ detail: await setDay(D2, ["MORNING"]) }));
await attempt("Psychologist", `Availability change: ${D1} evening switched off again (UI)`, async () => {
  const rows = await setDay(D1, ["MORNING", "AFTERNOON"]); if (!/EVENING:UNAVAILABLE/.test(rows)) throw new Error(rows); return { detail: rows };
});

// ---------- Participant booking with explicit consent ----------
async function book(page, who, date) {
  await login(page, who);
  await page.goto(`${BASE}/participant/psychologists`);
  await page.locator(`a[href="/participant/psychologists/${psyId}"]`).first().click();
  await page.waitForURL(new RegExp(`/participant/psychologists/${psyId}$`));
  const section = page.locator("section.wb-availability");
  await page.waitForLoadState("networkidle").catch(() => {});
  await Promise.all([page.waitForResponse(r => r.url().includes(`/availability?date=${date}`)), section.locator('input[type="date"]').fill(date)]);
  await section.locator(".wb-book-button").first().waitFor({ timeout: 20000 });
  await section.locator(".wb-book-button").first().click();
  const confirm = section.getByRole("button", { name: /^Confirm booking$/ });
  if (await confirm.isEnabled()) throw new Error("booking enabled before explicit consent");
  await section.locator(".wb-report-consent input[type=checkbox]").check();
  const [response] = await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/appointments") && r.request().method() === "POST"), confirm.click()]);
  const body = await response.json();
  if (response.status() !== 201) throw new Error(`POST ${response.status()} ${body?.error?.code}`);
  return body.data?.appointmentId ?? body.data?.id ?? body.data?.appointment?.id;
}
await attempt("Booking", `New participant books ${D1} morning with report consent (UI)`, async () => {
  state.a1 = await book(parPage, participant, D1);
  const row = sql(`SELECT a.status||'|'||(a.participant_id=(SELECT id FROM users WHERE lower(email)=lower('${participant.email}')))||'|'||(a.psychologist_id='${psyId}')||'|'||(SELECT count(*) FROM consents c WHERE c.appointment_id=a.id AND c.revoked_at IS NULL) FROM appointments a WHERE a.id='${state.a1}'`);
  if (!row.startsWith("PENDING|true|true|1")) throw new Error(row);
  return { detail: `201; PENDING; owner+assignee correct; 1 active appointment consent; button disabled until consent ticked` };
});
await attempt("Booking", `Second participant books ${D2} morning (UI)`, async () => {
  state.a2 = await book(othPage, otherParticipant, D2);
  return { detail: sql(`SELECT status FROM appointments WHERE id='${state.a2}'`) };
});
await attempt("Ownership", "Participant sees own appointment; others get 404", async () => {
  const own = await api(parPage, `/api/appointments/${state.a1}`);
  await login(strangerPage, strangerParticipant);
  const other = await api(strangerPage, `/api/appointments/${state.a1}`);
  await login(strangerPsyPage, strangerPsy);
  const otherPsy = await api(strangerPsyPage, `/api/appointments/${state.a1}`);
  if (own.status !== 200 || other.status !== 404 || ![403, 404].includes(otherPsy.status)) throw new Error(`${own.status}/${other.status}/${otherPsy.status}`);
  return { detail: `own 200 · other participant ${other.status} · unassigned psychologist ${otherPsy.status}` };
});

// ---------- Decisions ----------
async function decide(appointmentId, label, reason) {
  await psyPage.goto(`${BASE}/psychologist/dashboard`);
  const row = psyPage.locator(`article[data-appointment-id="${appointmentId}"]`);
  await row.getByRole("button", { name: label }).click();
  const dialog = row.locator("dialog[open]");
  if (reason) await dialog.locator("textarea").fill(reason);
  const [response] = await Promise.all([psyPage.waitForResponse(r => r.url().includes(`/api/appointments/${appointmentId}/action`)), dialog.getByRole("button", { name: /^Yes, continue$/ }).click()]);
  if (response.status() !== 200) throw new Error(`action ${response.status()}`);
}
await attempt("Report", "Report access before acceptance (API)", async () => {
  const r = await api(psyPage, `/api/reports/${report1}?appointmentId=${state.a1}`);
  return { status: "INFO", detail: `${r.status} ${r.json?.error?.code ?? "ok"}` };
});
await attempt("Decision", "Psychologist accepts appointment 1 (UI dialog)", async () => {
  await decide(state.a1, /^Accept request$/);
  const row = sql(`SELECT a.status||'|'||coalesce((SELECT status::text FROM consultation_sessions s WHERE s.appointment_id=a.id),'none') FROM appointments a WHERE id='${state.a1}'`);
  if (!row.startsWith("CONFIRMED")) throw new Error(row); return { detail: row };
});
await attempt("Decision", "Psychologist declines appointment 2 with reason (UI dialog); slot reopens", async () => {
  await decide(state.a2, /^Decline request$/, "Jadwal bentrok (alasan sintetis).");
  // Stored as CANCELLED + resolution_action REJECT; projected to both parties as REJECTED.
  const row = sql(`SELECT a.status||'|'||a.resolution_action||'|'||v.status||'|'||(SELECT count(*) FROM consents c WHERE c.appointment_id=a.id AND c.expired_at IS NOT NULL) FROM appointments a JOIN psychologist_availability v ON v.id=a.availability_id WHERE a.id='${state.a2}'`);
  const seen = (await api(othPage, "/api/appointments")).json?.data?.find?.(x => x.appointmentId === state.a2)?.status
    ?? (await api(othPage, `/api/appointments/${state.a2}`)).json?.data?.status;
  if (row !== "CANCELLED|REJECT|AVAILABLE|1" || seen !== "REJECTED") throw new Error(`${row} participant sees ${seen}`);
  return { detail: `stored ${row} (consent expired); participant sees ${seen}; slot reopened` };
});

// ---------- Web report access ----------
await attempt("Report", "Assigned psychologist opens authorised web report (UI)", async () => {
  await psyPage.goto(`${BASE}/psychologist/dashboard`);
  const row = psyPage.locator(`article[data-appointment-id="${state.a1}"]`);
  const [response] = await Promise.all([psyPage.waitForResponse(r => r.url().includes(`/api/reports/${report1}`)), row.locator(".ph-shared-report button").first().click()]);
  if (response.status() !== 200) throw new Error("GET " + response.status());
  const audit = sql(`SELECT count(*) FROM consent_audit_events e JOIN consents c ON c.id=e.consent_id WHERE c.appointment_id='${state.a1}' AND e.action='ACCESSED'`);
  await psyPage.screenshot({ path: resolve(OUT, "shots/psychologist-shared-report-en-1280.png"), fullPage: true });
  return { detail: `200; ACCESSED audit events ${audit}` };
});
await attempt("Report", "Denied without valid consent: declined appointment / no scope / other psychologist (API)", async () => {
  const session2 = sql(`SELECT assessment_session_id FROM appointments WHERE id='${state.a2}'`);
  const report2 = sql(`SELECT id FROM reports WHERE assessment_session_id='${session2}'`);
  const declined = await api(psyPage, `/api/reports/${report2}?appointmentId=${state.a2}`);
  const unscopedNoConsent = await api(psyPage, `/api/reports/${report2}`);
  const cross = await api(strangerPsyPage, `/api/reports/${report1}?appointmentId=${state.a1}`);
  const unscopedValid = await api(psyPage, `/api/reports/${report1}`);
  const codes = [declined, unscopedNoConsent, cross].map(r => r.status);
  if (codes.some(c => c < 400)) throw new Error(codes.join(","));
  return { detail: `declined-appointment report ${declined.status} · same report unscoped ${unscopedNoConsent.status} · other psychologist ${cross.status} · (valid consent, unscoped: ${unscopedValid.status})` };
});

// ---------- Consultation lifecycle ----------
await attempt("Consultation", "Fixture: shift appointment 1 to now (operator, disposable DB only)", async () => {
  fixtureSql(`BEGIN; UPDATE appointments SET scheduled_start_at=date_trunc('minute',clock_timestamp())-interval '1 minute', scheduled_end_at=date_trunc('minute',clock_timestamp())-interval '1 minute'+interval '2 hours' WHERE id='${state.a1}';
    UPDATE consultation_sessions s SET scheduled_start_at=a.scheduled_start_at, scheduled_end_at=a.scheduled_end_at FROM appointments a WHERE s.appointment_id=a.id AND a.id='${state.a1}'; COMMIT;`);
  return { status: "INFO", detail: sql(`SELECT to_char(scheduled_start_at AT TIME ZONE 'Asia/Jakarta','HH24:MI')||'–'||to_char(scheduled_end_at AT TIME ZONE 'Asia/Jakarta','HH24:MI') FROM appointments WHERE id='${state.a1}'`) + " WIB" };
});
const entry = (page, name) => page.locator("article.consultation-entry").filter({ hasText: name }).first();
async function act(page, name, label, path) {
  const item = entry(page, name);
  if (path === "end") page.once("dialog", dialog => void dialog.accept()); // the UI asks window.confirm before ending
  const [response] = await Promise.all([page.waitForResponse(r => r.url().includes(`/api/consultations/${state.a1}/${path}`)), item.getByRole("button", { name: label }).click()]);
  const body = await response.json().catch(() => ({}));
  if (response.status() !== 200) throw new Error(`${path} ${response.status()} ${body?.error?.code}`);
}
await attempt("Consultation", "Participant check-in (UI)", async () => {
  await parPage.goto(`${BASE}/participant/appointments`);
  await act(parPage, psy.fullName, /^Check in$/, "participant-check-in"); return { detail: "200" };
});
await attempt("Consultation", "Psychologist check-in and start (UI)", async () => {
  await psyPage.goto(`${BASE}/psychologist/dashboard`);
  await act(psyPage, participant.fullName, /^Check in$/, "psychologist-check-in");
  await act(psyPage, participant.fullName, /^Start consultation$/, "start");
  return { detail: sql(`SELECT a.status||'|'||s.status FROM appointments a JOIN consultation_sessions s ON s.appointment_id=a.id WHERE a.id='${state.a1}'`) };
});
async function sendChat(page, name, text) {
  const item = entry(page, name);
  if (!(await item.locator("textarea").count())) await item.getByRole("button", { name: /^Open consultation chat$/ }).click();
  await item.locator("textarea").fill(text);
  const [response] = await Promise.all([page.waitForResponse(r => r.url().includes(`/api/consultations/${state.a1}/messages`) && r.request().method() === "POST"), item.getByRole("button", { name: /^Send message$/ }).click()]);
  if (response.status() !== 200 && response.status() !== 201) throw new Error("send " + response.status());
}
await attempt("Chat", "Psychologist sends, participant receives and replies, psychologist receives (UI)", async () => {
  await psyPage.reload(); await sendChat(psyPage, participant.fullName, "Halo, ini pesan sintetis dari psikolog.");
  await parPage.reload(); const pItem = entry(parPage, psy.fullName);
  await pItem.getByRole("button", { name: /^Open consultation chat$/ }).click();
  await pItem.getByText("Halo, ini pesan sintetis dari psikolog.").waitFor({ timeout: 15000 });
  await sendChat(parPage, psy.fullName, "Terima kasih, ini balasan sintetis peserta.");
  await psyPage.reload(); const yItem = entry(psyPage, participant.fullName);
  if (!(await yItem.locator("textarea").count())) await yItem.getByRole("button", { name: /^Open consultation chat$/ }).click();
  await yItem.getByText("Terima kasih, ini balasan sintetis peserta.").waitFor({ timeout: 15000 });
  const n = sql(`SELECT count(*) FROM consultation_messages m JOIN consultation_sessions s ON s.id=m.consultation_session_id WHERE s.appointment_id='${state.a1}'`);
  return { detail: `2 messages delivered both ways; stored ${n}` };
});
await attempt("Chat", "Other psychologist cannot read or post in this consultation (API)", async () => {
  const read = await api(strangerPsyPage, `/api/consultations/${state.a1}/messages`);
  const post = await api(strangerPsyPage, `/api/consultations/${state.a1}/messages`, { method: "POST", body: JSON.stringify({ clientMessageId: randomUUID(), body: "x" }) });
  const end = await api(strangerPsyPage, `/api/consultations/${state.a1}/end`, { method: "POST", body: "{}" });
  if ([read, post, end].some(r => r.status < 400)) throw new Error([read, post, end].map(r => r.status).join(","));
  return { detail: `read ${read.status} · post ${post.status} · end ${end.status}` };
});
await attempt("Consent", "Participant withdraws appointment report consent (UI) → psychologist denied", async () => {
  await parPage.goto(`${BASE}/participant/appointments`);
  const row = parPage.locator(`article[data-appointment-id="${state.a1}"]`);
  const [response] = await Promise.all([parPage.waitForResponse(r => /\/api\/consents\/[0-9a-f-]+\/revoke$/.test(r.url())), row.getByRole("button", { name: /^Withdraw report consent$/ }).click()]);
  if (response.status() !== 200) throw new Error("revoke " + response.status());
  const after = await api(psyPage, `/api/reports/${report1}?appointmentId=${state.a1}`);
  if (after.status < 400) throw new Error("still readable " + after.status);
  const audit = sql(`SELECT string_agg(e.action::text, ',' ORDER BY e.occurred_at) FROM consent_audit_events e JOIN consents c ON c.id=e.consent_id WHERE c.appointment_id='${state.a1}'`);
  return { detail: `revoke 200; report now ${after.status} ${after.json?.error?.code ?? ""}; audit ${audit}` };
});
await attempt("Consultation", "Psychologist ends consultation (UI)", async () => {
  await psyPage.goto(`${BASE}/psychologist/dashboard`);
  await act(psyPage, participant.fullName, /^End consultation$/, "end");
  return { detail: sql(`SELECT a.status||'|'||s.status||'|'||coalesce(s.end_reason::text,'') FROM appointments a JOIN consultation_sessions s ON s.appointment_id=a.id WHERE a.id='${state.a1}'`) };
});
await attempt("Chat", "After end: sending refused for both parties (API)", async () => {
  const p = await api(parPage, `/api/consultations/${state.a1}/messages`, { method: "POST", body: JSON.stringify({ clientMessageId: randomUUID(), body: "setelah selesai" }) });
  const y = await api(psyPage, `/api/consultations/${state.a1}/messages`, { method: "POST", body: JSON.stringify({ clientMessageId: randomUUID(), body: "setelah selesai" }) });
  if (p.status < 400 || y.status < 400) throw new Error(`${p.status}/${y.status}`);
  return { detail: `participant ${p.status} ${p.json?.error?.code ?? ""} · psychologist ${y.status} ${y.json?.error?.code ?? ""}` };
});
await attempt("Chat", "After end: read access observed (API)", async () => {
  const p = await api(parPage, `/api/consultations/${state.a1}/messages`);
  const y = await api(psyPage, `/api/consultations/${state.a1}/messages`);
  const count = r => r.json?.data?.items?.length ?? r.json?.data?.messages?.length ?? "?";
  return { status: "INFO", detail: `participant ${p.status} (${p.status < 400 ? count(p) + " messages" : p.json?.error?.code}) · psychologist ${y.status} (${y.status < 400 ? count(y) + " messages" : y.json?.error?.code})` };
});
await attempt("Chat", "After end: chat UI is read-only", async () => {
  await parPage.goto(`${BASE}/participant/appointments`);
  const item = entry(parPage, psy.fullName);
  await item.getByRole("button", { name: /^Open consultation chat$/ }).click().catch(() => {});
  const editable = await item.locator("textarea:not([disabled])").count();
  if (editable) throw new Error("composer still enabled");
  return { detail: "no enabled composer" };
});

record("Isolation", "Browser hosts contacted", [...hosts].every(h => h.startsWith("127.0.0.1:")) ? "PASS" : "FAIL", [...hosts].join(","));
writeFileSync(resolve(OUT, "state-care.json"), JSON.stringify(state));
save({ state, consoleErrors });
await browser.close();

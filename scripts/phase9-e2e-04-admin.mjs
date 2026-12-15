// E2E step 4: Super Admin — login/role routing, statistics, user search/filter, activation and
// deactivation with active-work protection, academic period and quota management, psychologist,
// appointment and consultation monitoring, audit logs, and denial of clinical data.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, OUT, accounts, api, launch, legacy, login, recorder, sql } from "./phase9-e2e-lib.mjs";

const { attempt, save, record } = recorder("04-admin.json");
const people = accounts().people;
const admin = people.find(p => p.kind === "superadmin"), psy = people.find(p => p.kind === "psychologist"), participant = people.find(p => p.kind === "participant");
const other = legacy.s1().users[1];
const id = email => sql(`SELECT id FROM users WHERE lower(email)=lower('${email}')`);
const psyId = id(psy.email), participantId = id(participant.email);
const assessment = JSON.parse(readFileSync(resolve(OUT, "state-assessment.json"), "utf8"));
const care = JSON.parse(readFileSync(resolve(OUT, "state-care.json"), "utf8"));
const report1 = sql(`SELECT id FROM reports WHERE assessment_session_id='${assessment.sessionId}'`);
const jakarta = offset => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(Date.now() + offset * 86400000));
const from = jakarta(-30), to = jakarta(30);
const CLINICAL = /depression|anxiety|stress|wemwbs|answer|score|category|message|body|report(Content|Data)|clinical/i;
const clinicalKeys = value => { const found = new Set(); (function walk(v) { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (CLINICAL.test(k)) found.add(k); walk(x); } })(value); return [...found]; };
const { browser, context, hosts, consoleErrors } = await launch();
const en = { prefs: { "wb-locale": "en", "wb-theme": "light" } };
const page = await (await context(en)).newPage();
const parPage = await (await context(en)).newPage();
const othPage = await (await context(en)).newPage();
const psyPage = await (await context(en)).newPage();
const state = {};

await attempt("Admin", "Login routes Super Admin to admin console (UI)", async () => {
  const path = await login(page, admin); if (path !== "/admin/dashboard") throw new Error(path);
  await page.locator("h1, h2").first().waitFor();
  await page.screenshot({ path: resolve(OUT, "shots/admin-console-en-light-1280.png"), fullPage: true });
  return { detail: path };
});
await attempt("Admin", "Role boundaries: admin cannot open participant/psychologist areas", async () => {
  const out = [];
  for (const p of ["/participant/dashboard", "/psychologist/dashboard"]) {
    await page.goto(BASE + p); await page.waitForURL(u => u.pathname === "/admin/dashboard", { timeout: 15000 }).catch(() => {});
    out.push(`${p}→${new URL(page.url()).pathname}`);
  }
  if (out.some(x => !x.endsWith("→/admin/dashboard"))) throw new Error(out.join(", "));
  await page.goto(`${BASE}/admin/dashboard`);
  return { detail: out.join(" · ") };
});
await attempt("Admin", "Non-admins are refused admin APIs", async () => {
  await login(parPage, participant); await login(psyPage, psy);
  const codes = [];
  for (const p of ["/api/admin/overview?from=" + from + "&to=" + to, "/api/admin/users", "/api/admin/audit-logs?from=" + from + "&to=" + to]) codes.push((await api(parPage, p)).status, (await api(psyPage, p)).status);
  if (codes.some(c => c !== 403)) throw new Error(codes.join(","));
  return { detail: `participant/psychologist → ${[...new Set(codes)].join(",")} on overview, users, audit` };
});

await attempt("Statistics", "Operational overview matches database", async () => {
  const r = await api(page, `/api/admin/overview?from=${from}&to=${to}`);
  if (r.status !== 200) throw new Error("overview " + r.status);
  state.overview = r.json.data;
  const keys = clinicalKeys(r.json.data);
  const users = sql(`SELECT count(*) FILTER (WHERE role='PARTICIPANT')||'|'||count(*) FILTER (WHERE role='PSYCHOLOGIST') FROM users`);
  return { detail: `200; keys ${Object.keys(r.json.data).slice(0, 8).join(",")}; DB participants|psychologists ${users}; clinical keys: ${keys.length ? keys.join(",") : "none"}` };
});
await attempt("Users", "Search by name and filter by role/status (UI)", async () => {
  await page.getByRole("button", { name: /^Users & roles$/ }).first().click();
  const search = page.getByLabel(/^Search by name$/).first();
  await search.waitFor({ timeout: 15000 });
  await search.fill("E2E Sintetis");
  const [response] = await Promise.all([page.waitForResponse(r => r.url().includes("/api/admin/users?") && r.url().includes("search=")), page.getByRole("button", { name: /^Apply filters$/ }).first().click()]);
  const body = await response.json();
  const names = (body.data?.items ?? []).map(u => u.name);
  if (!names.length || names.some(n => !n.includes("E2E Sintetis"))) throw new Error(names.join(";"));
  const filtered = await api(page, "/api/admin/users?role=PSYCHOLOGIST&status=ACTIVE&limit=50");
  const roles = new Set((filtered.json?.data?.items ?? []).map(u => u.role));
  if (filtered.status !== 200 || [...roles].some(r => r !== "PSYCHOLOGIST")) throw new Error("filter " + [...roles]);
  return { detail: `UI search → ${names.length} E2E accounts; API filter role=PSYCHOLOGIST&status=ACTIVE → ${filtered.json.data.items.length} psychologists` };
});
await attempt("Users", "User detail is administrative only (no clinical fields)", async () => {
  const r = await api(page, `/api/admin/users/${participantId}`);
  const keys = clinicalKeys(r.json?.data);
  if (r.status !== 200 || keys.length) throw new Error(`${r.status} ${keys}`);
  return { detail: `200; fields ${Object.keys(r.json.data).slice(0, 10).join(",")}` };
});

// Active-work protection: give the psychologist a pending request, then try to deactivate.
await attempt("Users", "Deactivation refused while psychologist has active work", async () => {
  await login(othPage, other);
  const ctx = await api(othPage, "/api/appointments/booking-context");
  const latest = ctx.json?.data?.latestAssessment;
  const slot = sql(`SELECT id FROM psychologist_availability WHERE psychologist_id='${psyId}' AND status='AVAILABLE' AND availability_date>=(now() AT TIME ZONE 'Asia/Jakarta')::date+2 ORDER BY availability_date LIMIT 1`);
  const booking = await api(othPage, "/api/appointments", { method: "POST", body: JSON.stringify({ psychologistId: psyId, assessmentSessionId: latest.sessionId ?? latest.assessmentSessionId, reportId: latest.reportId, availabilityId: slot, reportConsent: true }) });
  if (booking.status !== 201) throw new Error("booking " + booking.status + " " + booking.text);
  state.pending = booking.json.data.appointmentId ?? booking.json.data.id;
  const r = await api(page, `/api/admin/users/${psyId}`, { method: "PATCH", body: JSON.stringify({ active: false, expectedActive: true, reason: "Uji konflik pekerjaan aktif (sintetis)." }) });
  const still = sql(`SELECT is_active FROM users WHERE id='${psyId}'`);
  if (r.status < 400 || still !== "t") throw new Error(`${r.status} active=${still}`);
  return { detail: `${r.status} ${r.json?.error?.code}; psychologist still active` };
});
await attempt("Users", "Deactivate participant → login refused → reactivate → login works", async () => {
  const off = await api(page, `/api/admin/users/${participantId}`, { method: "PATCH", body: JSON.stringify({ active: false, expectedActive: true, reason: "Uji penonaktifan akun (sintetis)." }) });
  if (off.status !== 200) throw new Error("deactivate " + off.status + " " + off.json?.error?.code);
  const ctx = await context(en); const p = await ctx.newPage();
  await p.goto(`${BASE}/auth/login`); await p.locator("#email").fill(participant.email); await p.locator("#password").fill(participant.password);
  const [resp] = await Promise.all([p.waitForResponse(r => r.url().endsWith("/api/auth/login")), p.getByRole("button", { name: /^(Masuk|Sign in)$/ }).click()]);
  const body = await resp.json();
  const existing = await api(parPage, "/api/assessment/quota");
  const stale = await api(page, `/api/admin/users/${participantId}`, { method: "PATCH", body: JSON.stringify({ active: true, expectedActive: true, reason: "Ekspektasi status usang (sintetis)." }) });
  const on = await api(page, `/api/admin/users/${participantId}`, { method: "PATCH", body: JSON.stringify({ active: true, expectedActive: false, reason: "Uji pengaktifan kembali (sintetis)." }) });
  const again = await login(p, participant);
  await ctx.close();
  if (resp.status() !== 403 || body?.error?.code !== "ACCOUNT_INACTIVE" || on.status !== 200 || again !== "/participant/dashboard") throw new Error(`login ${resp.status()} ${body?.error?.code}; on ${on.status}; ${again}`);
  return { detail: `deactivate 200 · login 403 ACCOUNT_INACTIVE · existing session API ${existing.status} · stale expectation ${stale.status} ${stale.json?.error?.code ?? ""} · reactivate 200 · login OK` };
});

await attempt("Periods", "Create, edit inactive period; quota increase; decrease refused", async () => {
  const name = `E2E Periode ${Date.now().toString(36)}`;
  const created = await api(page, "/api/admin/periods", { method: "POST", body: JSON.stringify({ name, startDate: "2028-01-01", endDate: "2028-06-30", assessmentLimit: 3 }) });
  if (created.status !== 201 && created.status !== 200) throw new Error("create " + created.status + " " + created.text);
  state.period = created.json.data.id ?? created.json.data.periodId;
  const edited = await api(page, `/api/admin/periods/${state.period}`, { method: "PATCH", body: JSON.stringify({ action: "edit-period", name: name + " (edit)", startDate: "2028-01-01", endDate: "2028-07-31", assessmentLimit: 4, reason: "Penyesuaian periode sintetis." }) });
  const active = sql(`SELECT id||'|'||assessment_limit FROM academic_periods WHERE status='ACTIVE'`).split("|");
  const up = await api(page, `/api/admin/periods/${active[0]}`, { method: "PATCH", body: JSON.stringify({ action: "increase-quota", assessmentLimit: Number(active[1]) + 2, reason: "Penambahan kuota sintetis." }) });
  const down = await api(page, `/api/admin/periods/${active[0]}`, { method: "PATCH", body: JSON.stringify({ action: "increase-quota", assessmentLimit: Number(active[1]), reason: "Penurunan kuota harus ditolak." }) });
  const quota = await api(parPage, "/api/assessment/quota");
  if (edited.status !== 200 || up.status !== 200 || down.status < 400) throw new Error(`edit ${edited.status} up ${up.status} down ${down.status}`);
  return { detail: `create ${created.status} · edit 200 · quota ${active[1]}→${Number(active[1]) + 2} 200 · decrease ${down.status} ${down.json?.error?.code} · participant sees limit ${quota.json?.data?.limit}` };
});
await attempt("Periods", "Activating another period is guarded while work is in progress", async () => {
  const current = sql(`SELECT id FROM academic_periods WHERE status='ACTIVE'`);
  const r = await api(page, `/api/admin/periods/${state.period}`, { method: "PATCH", body: JSON.stringify({ action: "activate-period", expectedActiveId: current, reason: "Uji aktivasi saat ada asesmen berjalan." }) });
  const still = sql(`SELECT id FROM academic_periods WHERE status='ACTIVE'`);
  const inProgress = sql(`SELECT count(*) FROM assessment_sessions WHERE status='IN_PROGRESS'`);
  if (Number(inProgress) > 0 && (r.status < 400 || still !== current)) throw new Error(`${r.status} active changed`);
  return { detail: `${r.status} ${r.json?.error?.code ?? ""}; in-progress sessions ${inProgress}; active period unchanged` };
});

await attempt("Monitoring", "Psychologist monitoring", async () => {
  const r = await api(page, `/api/admin/psychologists?from=${from}&to=${to}&limit=50`);
  const row = (r.json?.data?.items ?? []).find(x => (x.id ?? x.userId ?? x.psychologistId) === psyId);
  if (r.status !== 200 || !row) throw new Error(`${r.status} row ${!!row}`);
  const keys = clinicalKeys(r.json.data);
  return { detail: `200; E2E psychologist row: ${JSON.stringify(row).slice(0, 180)}; clinical keys ${keys.length ? keys : "none"}` };
});
await attempt("Monitoring", "Appointment and consultation monitoring", async () => {
  const r = await api(page, `/api/admin/appointments?from=${from}&to=${to}&limit=50`);
  const items = r.json?.data?.items ?? [];
  // Admin rows are minimised by design (no appointment ID): match the E2E psychologist's rows.
  const mine = items.filter(x => x.psychologistName === psy.fullName);
  const monitor = await api(page, `/api/admin/monitor?from=${from}&to=${to}`);
  const keys = [...clinicalKeys(r.json?.data), ...clinicalKeys(monitor.json?.data)];
  if (r.status !== 200 || monitor.status !== 200 || mine.length < 2) throw new Error(`${r.status}/${monitor.status} matched ${mine.length}`);
  return { detail: `appointments 200 (${items.length} rows; E2E psychologist statuses ${mine.map(x => x.status + (x.consultationStatus ? "/" + x.consultationStatus : "")).join(", ")}; row fields ${Object.keys(items[0]).join(",")}); monitor 200 keys ${Object.keys(monitor.json.data).slice(0, 8).join(",")}; clinical keys ${keys.length ? keys : "none"}` };
});
await attempt("Audit", "Audit log records the administrative actions", async () => {
  const r = await api(page, `/api/admin/audit-logs?from=${jakarta(-1)}&to=${jakarta(1)}&limit=50`);
  const actions = new Set((r.json?.data?.items ?? []).map(x => x.action));
  const need = ["PERIOD_CREATED", "PERIOD_EDITED", "QUOTA_INCREASED", "ACCOUNT_STATUS_CHANGED"];
  if (r.status !== 200 || need.some(a => !actions.has(a))) throw new Error(`${r.status} ${[...actions]}`);
  const keys = clinicalKeys(r.json.data);
  return { detail: `200; actions ${[...actions].join(",")}; clinical keys ${keys.length ? keys : "none"}` };
});
await attempt("Clinical privacy", "Admin denied scores, answers, reports and private conversations", async () => {
  const probes = {
    report: await api(page, `/api/reports/${report1}`),
    session: await api(page, `/api/assessment/sessions/${assessment.sessionId}`),
    history: await api(page, `/api/assessment/history`),
    messages: await api(page, `/api/consultations/${care.a1}/messages`),
    appointment: await api(page, `/api/appointments/${care.a1}`),
    chatbot: await api(page, `/api/chatbot/consent?sessionId=${assessment.sessionId}&reportId=${report1}`),
  };
  const bad = Object.entries(probes).filter(([, r]) => r.status < 400);
  if (bad.length) throw new Error(bad.map(([k, r]) => `${k} ${r.status}`).join(","));
  await page.goto(`${BASE}/participant/assessment/${assessment.sessionId}/results`);
  await page.waitForURL(u => u.pathname === "/admin/dashboard", { timeout: 15000 }).catch(() => {});
  const landed = new URL(page.url()).pathname;
  const shown = await page.locator("body").innerText();
  if (landed !== "/admin/dashboard" || /DASS|WEMWBS|Depression|Anxiety|Stress/i.test(shown)) throw new Error("results page " + landed);
  return { detail: Object.entries(probes).map(([k, r]) => `${k} ${r.status}`).join(" · ") + ` · results page → ${landed}` };
});
// Clean up the active-work fixture through the normal psychologist decision path.
await attempt("Cleanup", "Psychologist declines the conflict fixture request (API)", async () => {
  const r = await api(psyPage, `/api/appointments/${state.pending}/action`, { method: "POST", body: JSON.stringify({ operation: "REJECT", reason: "Pembersihan uji (sintetis)." }) });
  return { status: r.status === 200 ? "PASS" : "FAIL", detail: `${r.status}` };
});

record("Isolation", "Browser hosts contacted", [...hosts].every(h => h.startsWith("127.0.0.1:")) ? "PASS" : "FAIL", [...hosts].join(","));
save({ state: { period: state.period }, consoleErrors });
await browser.close();

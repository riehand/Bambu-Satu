// E2E step 5: chatbot consent and sharing, synthetic and local only.
// Website side (real app, participant session): STATUS works, GRANT is suspended locally
// (CHATBOT_SHARING_DISABLED because sharing needs the hosted runtime and an approved notice).
// Gateway side (inside the disposable wb-e2e-db container only): real logins website_runtime and
// chatbot_app over the container's loopback, each call signed with HMAC bound to backend PID and
// transaction ID, exactly as the hosted gateways expect. No data leaves the container; there is no
// external chatbot or AI recipient. Keys are random per run, held in memory, never printed or saved.
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, OUT, accounts, api, launch, legacy, login, recorder, sql } from "./phase9-e2e-lib.mjs";

const { attempt, save, record } = recorder("05-chatbot.json");
const DB = "wellbeing_phase3_rehearsal";
const CHATBOT_AUD = "wellbeing-chatbot-local-localphase9e2e000000-v1";
const WEBSITE_AUD = "wellbeing-local-runtime-v1";
const label = sql("SELECT current_database()");
if (label !== DB) throw new Error("unexpected database " + label);

// ---- minimal psql driver over `docker exec -i` (one backend per login, so PID binding is real) ----
function session(login) {
  const child = spawn("docker", ["exec", "-i", "wb-e2e-db", "psql", "-X", "-q", "-At", "-F", "|", "-h", "127.0.0.1", "-U", login, "-d", DB], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "", err = "", waiter = null;
  const check = () => { if (waiter && out.includes("__END__\n") && err.includes("__END__\n")) { const o = out.split("__END__\n")[0], e = err.split("__END__\n")[0]; out = out.slice(out.indexOf("__END__\n") + 8); err = err.slice(err.indexOf("__END__\n") + 8); const w = waiter; waiter = null; w({ out: o.trim(), err: e.trim() }); } };
  child.stdout.on("data", d => { out += d; check(); }); child.stderr.on("data", d => { err += d; check(); });
  const run = text => new Promise(res => { waiter = res; child.stdin.write(text + "\n\\echo __END__\n\\warn __END__\n"); });
  return { run, close: () => { child.stdin.end(); } };
}
const quote = s => "'" + String(s).replace(/'/g, "''") + "'";
const binding = async s => { const r = await s.run("SELECT pg_backend_pid()||'|'||pg_current_xact_id()||'|'||floor(extract(epoch FROM clock_timestamp()))::bigint;"); const [pid, tx, epoch] = r.out.split("|"); return { pid, tx, epoch: Number(epoch) }; };
const errorCode = e => (e.match(/ERROR:\s+([A-Z][A-Z_]{2,})\b/) ?? [])[1] ?? (e ? e.split("\n")[0].replace(/^ERROR:\s+/, "") : "");

// Website runtime: signed actor claim, then manage_consent_v1 in the same transaction.
const websiteKey = Buffer.from(sql("SELECT encode(secret,'hex') FROM wb_guard.signing_key WHERE id"), "hex");
const web = session("website_runtime");
async function consent(subject, operation, target, { affirmative = false, expected = null, badMac = false } = {}) {
  await web.run("BEGIN;");
  const b = await binding(web);
  const claim = JSON.stringify({ sub: subject, aud: WEBSITE_AUD, pid: b.pid, tx: b.tx, iat: b.epoch, exp: b.epoch + 60, purpose: "interactive" });
  const mac = badMac ? "0".repeat(64) : createHmac("sha256", websiteKey).update(claim).digest("hex");
  const r = await web.run(`SELECT set_config('wellbeing.claim',${quote(claim)},true),set_config('wellbeing.mac',${quote(mac)},true) \\g /dev/null
SELECT wb_chatbot.manage_consent_v1(${quote(operation)},${quote(target.session)}::uuid,${quote(target.report)}::uuid,${affirmative},${expected ? quote(expected) + "::uuid" : "NULL"});`);
  await web.run(r.err ? "ROLLBACK;" : "COMMIT;");
  return r.err ? { error: errorCode(r.err) } : JSON.parse(r.out);
}
// Chatbot backend: LATEST_CONSENTED claim signed with the synthetic signer key.
const signerKey = randomBytes(32);
const bot = session("chatbot_app");
async function readLatest(subject, { badMac = false, aud = CHATBOT_AUD, extra = {}, fn = "read_latest_assessment_v1" } = {}) {
  await bot.run("BEGIN;");
  const b = await binding(bot);
  const claim = JSON.stringify({ aud, sub: subject, selection: "LATEST_CONSENTED", recipient: "WELLBEING_CHATBOT_BACKEND", purpose: "PERSONAL_WELLBEING_SUPPORT", scope: "ASSESSMENT_RESULT_V1", pid: b.pid, tx: b.tx, iat: b.epoch, exp: b.epoch + 30, ...extra });
  const mac = badMac ? "0".repeat(64) : createHmac("sha256", signerKey).update(claim).digest("hex");
  const r = await bot.run(`SELECT wb_chatbot.${fn}(${quote(claim)},${quote(mac)});`);
  await bot.run(r.err ? "ROLLBACK;" : "COMMIT;");
  return r.err ? { error: errorCode(r.err), claim, mac } : { data: JSON.parse(r.out), claim, mac };
}
async function replay(claim, mac) {
  await bot.run("BEGIN;");
  const r = await bot.run(`SELECT wb_chatbot.read_latest_assessment_v1(${quote(claim)},${quote(mac)});`);
  await bot.run("ROLLBACK;");
  return r.err ? { error: errorCode(r.err) } : { data: r.out };
}
const policy = (enabled, seconds = 2592000) => sql(`INSERT INTO wb_chatbot.release_policy(singleton,enabled,consent_duration_seconds,approval_reference) VALUES(true,${enabled},${seconds},'SYNTHETIC-LOCAL-E2E-ONLY-NOT-AN-APPROVAL') ON CONFLICT(singleton) DO UPDATE SET enabled=EXCLUDED.enabled,consent_duration_seconds=EXCLUDED.consent_duration_seconds RETURNING enabled||'|'||consent_duration_seconds`).split("\n")[0];

// ---- fixtures ----
const people = accounts().people;
const participant = people.find(p => p.kind === "participant");
const legacyUser = legacy.s1().users[1];
const uid = email => sql(`SELECT id FROM users WHERE lower(email)=lower('${email}')`);
const pId = uid(participant.email), lId = uid(legacyUser.email);
const assessment = JSON.parse(readFileSync(resolve(OUT, "state-assessment.json"), "utf8"));
const target = { session: assessment.sessionId, report: sql(`SELECT id FROM reports WHERE assessment_session_id='${assessment.sessionId}'`) };
const legacySessions = sql(`SELECT s.id||'|'||r.id FROM assessment_sessions s JOIN reports r ON r.assessment_session_id=s.id JOIN assessment_scores sc ON sc.assessment_session_id=s.id WHERE s.participant_id='${lId}' AND s.status='COMPLETED' ORDER BY s.completed_at`).split("\n").filter(Boolean).map(x => { const [session, report] = x.split("|"); return { session, report }; });
const state = {};

// ---- website side ----
const { browser, context, hosts, consoleErrors } = await launch();
const page = await (await context({ prefs: { "wb-locale": "en", "wb-theme": "light" } })).newPage();
await attempt("Website", "Results page shows chatbot consent panel; STATUS 200; GRANT suspended (local runtime)", async () => {
  await login(page, participant);
  await page.goto(`${BASE}/participant/assessment/${target.session}/results`);
  await page.locator("h1").first().waitFor();
  const panel = await page.locator("body").innerText();
  const count = () => sql(`SELECT count(*) FROM wb_chatbot.sharing_grants WHERE participant_id='${pId}'`);
  const before = count();
  const status = await api(page, `/api/chatbot/consent?sessionId=${target.session}&reportId=${target.report}`);
  const grant = await api(page, "/api/chatbot/consent", { method: "POST", body: JSON.stringify({ operation: "GRANT", sessionId: target.session, reportId: target.report, affirmative: true, policyVersion: "chatbot-assessment-sharing-v1" }) });
  const rows = String(Number(count()) - Number(before));
  await page.screenshot({ path: resolve(OUT, "shots/participant-results-chatbot-panel-en-1280.png"), fullPage: true });
  if (status.status !== 200 || grant.status !== 403 || grant.json?.error?.code !== "CHATBOT_SHARING_DISABLED" || rows !== "0") throw new Error(`status ${status.status}; grant ${grant.status} ${grant.json?.error?.code}; rows ${rows}`);
  return { detail: `STATUS 200 ${JSON.stringify(status.json.data)} · GRANT 403 CHATBOT_SHARING_DISABLED · no grant row written · panel mentions chatbot: ${/chatbot/i.test(panel)}` };
});
await attempt("Website", "Other participant cannot query this assessment's chatbot status", async () => {
  const p2 = await (await context({ prefs: { "wb-locale": "en" } })).newPage();
  await login(p2, legacyUser);
  const r = await api(p2, `/api/chatbot/consent?sessionId=${target.session}&reportId=${target.report}`);
  if (r.status < 400) throw new Error(String(r.status));
  return { detail: `${r.status} ${r.json?.error?.code ?? ""}` };
});

// ---- gateway side ----
await attempt("Gateway", "Without a release policy: GRANT disabled, reader denied", async () => {
  sql("DELETE FROM wb_chatbot.release_policy"); // synthetic local config row only (not an approval record)
  sql(`INSERT INTO wb_chatbot.signer_key(singleton,secret) VALUES(true,decode('${signerKey.toString("hex")}','hex')) ON CONFLICT(singleton) DO UPDATE SET secret=EXCLUDED.secret`);
  const g = await consent(pId, "GRANT", target, { affirmative: true });
  const r = await readLatest(pId);
  if (g.error !== "CHATBOT_CONSENT_DISABLED" || r.error !== "CHATBOT_ACCESS_DENIED") throw new Error(JSON.stringify([g, r.error]));
  return { detail: `GRANT ${g.error} · read ${r.error}` };
});
await attempt("Gateway", "Synthetic policy enabled; 30-day grant; STATUS ACTIVE", async () => {
  const p = policy(true);
  const unsigned = await consent(pId, "GRANT", target, { affirmative: true, badMac: true });
  const noAffirm = await consent(pId, "GRANT", target, { affirmative: false });
  const g = await consent(pId, "GRANT", target, { affirmative: true });
  state.grant = g.grantId;
  const seconds = sql(`SELECT extract(epoch FROM expires_at-granted_at)::int FROM wb_chatbot.sharing_grants WHERE id='${g.grantId}'`);
  const again = await consent(pId, "GRANT", target, { affirmative: true });
  const s = await consent(pId, "STATUS", target);
  if (!unsigned.error || !noAffirm.error || g.status !== "ACTIVE" || seconds !== "2592000" || again.grantId !== g.grantId || s.status !== "ACTIVE") throw new Error(JSON.stringify({ unsigned, noAffirm, g, seconds, again, s }));
  return { detail: `policy ${p} · bad MAC ${unsigned.error} · no affirmative ${noAffirm.error} · grant ACTIVE for ${seconds}s (30 days) · repeat grant idempotent · STATUS ACTIVE` };
});
await attempt("Gateway", "Cross-participant GRANT refused", async () => {
  const g = await consent(lId, "GRANT", target, { affirmative: true });
  if (!g.error) throw new Error(JSON.stringify(g)); return { detail: g.error };
});
await attempt("Reader", "LATEST_CONSENTED returns the consented result; matches stored scores; audited", async () => {
  const r = await readLatest(pId);
  if (r.error) throw new Error(r.error);
  const d = r.data, db = sql(`SELECT depression_score||'|'||anxiety_score||'|'||stress_score||'|'||wemwbs_score FROM assessment_scores WHERE assessment_session_id='${target.session}'`);
  const got = [d.scores.dass21.depression.score, d.scores.dass21.anxiety.score, d.scores.dass21.stress.score, d.scores.wemwbs.totalScore].join("|");
  const audit = sql(`SELECT string_agg(action,',' ORDER BY occurred_at) FROM wb_chatbot.audit_events WHERE consent_id='${state.grant}'`);
  const keys = Object.keys(d).join(",");
  state.signed = { claim: r.claim, mac: r.mac };
  if (d.assessmentSessionId !== target.session || got !== db || !/ACCESSED/.test(audit) || JSON.stringify(d).match(/answer|question|message/i)) throw new Error(`${got} vs ${db}; ${audit}`);
  return { detail: `session match · scores ${got} = DB · fields ${keys} (no answers, notes or messages) · audit ${audit}` };
});
await attempt("Reader", "Denials: bad MAC, wrong audience, replay in another transaction, explicit session claim, website login", async () => {
  const bad = await readLatest(pId, { badMac: true });
  const aud = await readLatest(pId, { aud: "wellbeing-chatbot-hosted-x-v1" });
  const rep = await replay(state.signed.claim, state.signed.mac);
  const pinned = await readLatest(pId, { extra: { assessmentSessionId: target.session } });
  await web.run("BEGIN;"); const w = await web.run("SELECT wb_chatbot.read_latest_assessment_v1('{}','" + "0".repeat(64) + "');"); await web.run("ROLLBACK;");
  const out = [bad.error, aud.error, rep.error, pinned.error, errorCode(w.err)];
  if (out.slice(0, 4).some(e => e !== "CHATBOT_ACCESS_DENIED") || !/permission denied/i.test(w.err)) throw new Error(out.join(","));
  return { detail: `bad MAC, wrong aud, replay, pinned session → CHATBOT_ACCESS_DENIED · website_runtime → permission denied` };
});
await attempt("Reader", "LATEST_CONSENTED picks newest consented assessment, falls back when it is withdrawn", async () => {
  if (legacySessions.length < 2) return { status: "INFO", detail: "legacy participant has < 2 completed assessments; not exercised" };
  const [older, newer] = legacySessions.slice(-2);
  const g1 = await consent(lId, "GRANT", older, { affirmative: true });
  const onlyOlder = await readLatest(lId);
  const g2 = await consent(lId, "GRANT", newer, { affirmative: true });
  const both = await readLatest(lId);
  const rv = await consent(lId, "REVOKE", newer, { expected: g2.grantId });
  const afterRevoke = await readLatest(lId);
  const rv1 = await consent(lId, "REVOKE", older, { expected: g1.grantId });
  const none = await readLatest(lId);
  const ok = onlyOlder.data?.assessmentSessionId === older.session && both.data?.assessmentSessionId === newer.session && rv.status === "REVOKED" && afterRevoke.data?.assessmentSessionId === older.session && rv1.status === "REVOKED" && none.error === "CHATBOT_ACCESS_DENIED";
  if (!ok) throw new Error(JSON.stringify({ onlyOlder: onlyOlder.data?.assessmentSessionId ?? onlyOlder.error, both: both.data?.assessmentSessionId ?? both.error, rv, afterRevoke: afterRevoke.data?.assessmentSessionId ?? afterRevoke.error, none: none.error }));
  return { detail: "older only → older · both → newer · revoke newer → older · revoke both → denied" };
});
await attempt("Withdrawal", "REVOKE needs the current grant id; after revoke the reader is denied", async () => {
  const stale = await consent(pId, "REVOKE", target, { expected: "00000000-0000-4000-8000-000000000000" });
  const rv = await consent(pId, "REVOKE", target, { expected: state.grant });
  const r = await readLatest(pId);
  const s = await consent(pId, "STATUS", target);
  if (stale.error !== "CHATBOT_CONSENT_STALE" || rv.status !== "REVOKED" || r.error !== "CHATBOT_ACCESS_DENIED" || s.status !== "REVOKED") throw new Error(JSON.stringify({ stale, rv, r: r.error, s }));
  return { detail: "stale id → CHATBOT_CONSENT_STALE · revoke → REVOKED · reader denied · STATUS REVOKED" };
});
await attempt("Withdrawal", "Website REVOKE route works locally even while GRANT is suspended", async () => {
  const g = await consent(pId, "GRANT", target, { affirmative: true });
  const r = await api(page, "/api/chatbot/consent", { method: "POST", body: JSON.stringify({ operation: "REVOKE", sessionId: target.session, reportId: target.report, expectedGrantId: g.grantId }) });
  const s = await api(page, `/api/chatbot/consent?sessionId=${target.session}&reportId=${target.report}`);
  if (r.status !== 200) throw new Error(`${r.status} ${r.json?.error?.code}`);
  return { detail: `gateway re-grant then website REVOKE ${r.status} → ${JSON.stringify(r.json.data)} · STATUS ${JSON.stringify(s.json?.data)}` };
});
await attempt("Expiry", "Short synthetic duration: grant expires, reader denied, STATUS EXPIRED, expiry recorded on next write", async () => {
  policy(true, 3);
  const g = await consent(pId, "GRANT", target, { affirmative: true });
  const before = await readLatest(pId);
  await new Promise(r => setTimeout(r, 4500));
  const after = await readLatest(pId);
  const s = await consent(pId, "STATUS", target);
  const g2 = await consent(pId, "GRANT", target, { affirmative: true });
  const old = sql(`SELECT (expired_at IS NOT NULL)::text FROM wb_chatbot.sharing_grants WHERE id='${g.grantId}'`);
  const audit = sql(`SELECT string_agg(action,',' ORDER BY occurred_at) FROM wb_chatbot.audit_events WHERE consent_id='${g.grantId}'`);
  policy(true);
  await consent(pId, "REVOKE", target, { expected: g2.grantId }).catch(() => {});
  if (before.error || after.error !== "CHATBOT_ACCESS_DENIED" || s.status !== "EXPIRED" || old !== "true" || g2.grantId === g.grantId) throw new Error(JSON.stringify({ before: before.error, after: after.error, s, old, audit }));
  return { detail: `before expiry readable · after → denied · STATUS EXPIRED · new grant replaces it, old grant expired_at set · audit ${audit} · policy restored to 2592000s` };
});
await attempt("Suspension", "Policy disabled: reader denied for an active grant, GRANT disabled, REVOKE still works", async () => {
  const g = await consent(pId, "GRANT", target, { affirmative: true });
  policy(false);
  const r = await readLatest(pId);
  const g2 = await consent(pId, "GRANT", target, { affirmative: true });
  const s = await consent(pId, "STATUS", target);
  const rv = await consent(pId, "REVOKE", target, { expected: g.grantId });
  policy(true);
  if (r.error !== "CHATBOT_ACCESS_DENIED" || g2.error !== "CHATBOT_CONSENT_DISABLED" || rv.status !== "REVOKED") throw new Error(JSON.stringify({ r: r.error, g2, s, rv }));
  return { detail: `reader denied · GRANT ${g2.error} · STATUS ${s.status} · REVOKE ${rv.status}` };
});
await attempt("Suspension", "Deactivated participant: reader denied and consent writes refused", async () => {
  const g = await consent(pId, "GRANT", target, { affirmative: true });
  sql(`UPDATE users SET is_active=false WHERE id='${pId}'`);
  const r = await readLatest(pId); const s = await consent(pId, "STATUS", target);
  sql(`UPDATE users SET is_active=true WHERE id='${pId}'`);
  const rv = await consent(pId, "REVOKE", target, { expected: g.grantId });
  if (r.error !== "CHATBOT_ACCESS_DENIED" || !s.error || rv.status !== "REVOKED") throw new Error(JSON.stringify({ r: r.error, s, rv }));
  return { detail: `reader ${r.error} · STATUS ${s.error} · reactivated and revoked` };
});
await attempt("Integrity", "Grant rows immutable and audit append-only (as website_runtime and owner)", async () => {
  const upd = await web.run(`UPDATE wb_chatbot.sharing_grants SET expires_at=expires_at+interval '1 day';`);
  const del = await web.run(`DELETE FROM wb_chatbot.audit_events;`);
  let ownerErr = ""; try { sql(`UPDATE wb_chatbot.audit_events SET action='ACCESSED' WHERE false OR true`); } catch (e) { ownerErr = String(e.message); }
  if (!/permission denied/.test(upd.err) || !/permission denied/.test(del.err) || !/AUDIT_APPEND_ONLY/.test(ownerErr)) throw new Error([upd.err, del.err, ownerErr].join(" / "));
  return { detail: "website_runtime: permission denied on grants and audit · privileged UPDATE on audit → AUDIT_APPEND_ONLY" };
});
await attempt("Cleanup", "Leave the clone dormant-safe: policy disabled, signer key removed, no active grants", async () => {
  sql("UPDATE wb_chatbot.release_policy SET enabled=false"); sql("DELETE FROM wb_chatbot.signer_key");
  const active = sql("SELECT count(*) FROM wb_chatbot.sharing_grants WHERE revoked_at IS NULL AND expired_at IS NULL AND expires_at>now()");
  return { status: active === "0" ? "PASS" : "FAIL", detail: `policy disabled · signer key removed · active grants ${active}` };
});

web.close(); bot.close();
record("Isolation", "Browser hosts contacted", [...hosts].every(h => h.startsWith("127.0.0.1:")) ? "PASS" : "FAIL", [...hosts].join(","));
save({ consoleErrors });
await browser.close();

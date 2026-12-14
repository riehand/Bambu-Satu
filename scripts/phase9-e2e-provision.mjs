// Applies the reviewed hosted gateway patches to the DISPOSABLE wb-e2e-db clone only.
//
//   node scripts/phase9-e2e-provision.mjs gateways          baseline + adapted patches (once)
//   node scripts/phase9-e2e-provision.mjs role <email> <PSYCHOLOGIST|SUPERADMIN>
//                                                           operator role change for a NEW, email-confirmed
//                                                           synthetic account (adapted provision-test-psychologist.sql)
//   node scripts/phase9-e2e-provision.mjs chatbot-policy    synthetic release policy (30 days) in the clone
//
// Safety: SQL runs only through `docker exec` inside the labelled wb-e2e-db container, after the
// rehearsal marker and database name are verified. deployment/hosted/* files are read, adapted in
// memory (database name, project reference, chatbot audience) and written to .tmp for review; the
// originals are never modified or run unchanged. No hosted connection, no secrets printed.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const OUT = resolve(ROOT, ".tmp/phase9-e2e/sql");
const DB = "wellbeing_phase3_rehearsal", CONTAINER = "wb-e2e-db";
const HOSTED_REF = "bofoowyzlnfhwcstlmgp", LOCAL_REF = "localphase9e2e000000";
mkdirSync(OUT, { recursive: true });
const runtime = JSON.parse(readFileSync(resolve(ROOT, ".tmp/phase4-sprint1/runtime-local.json"), "utf8"));

function verifyTarget() {
  const info = JSON.parse(spawnSync("docker", ["inspect", CONTAINER], { encoding: "utf8" }).stdout || "[]")[0];
  if (!info || info.Config.Labels["wellbeing.stack"] !== "phase9-e2e" || !info.State.Running
    || info.Mounts.length !== 1 || info.Mounts[0].Name !== "wb-e2e-db-data") throw new Error("Disposable E2E database container required");
  const marker = psql("supabase_admin", "SELECT token FROM rehearsal.identity", ["-At"]).trim();
  if (marker !== runtime.marker) throw new Error("Isolation marker mismatch");
}
function psql(user, sql, extra = [], vars = {}) {
  const args = ["exec", "-i", CONTAINER, "psql", "-X", "-v", "ON_ERROR_STOP=1", ...Object.entries(vars).flatMap(([k, v]) => ["-v", `${k}=${v}`]), "-U", user, "-d", DB, ...extra];
  const r = spawnSync("docker", args, { input: sql, encoding: "utf8", maxBuffer: 16 << 20 });
  if (r.status !== 0) { const message = (r.stderr || "").split("\n").filter(l => /ERROR|DETAIL|CONTEXT/.test(l)).slice(0, 4).join(" | "); throw new Error(`psql as ${user} failed: ${message}`); }
  return r.stdout;
}

// Supabase operator baseline, modelled exactly as tests/web-report-sql.test.ts models it, but on a
// real PostgreSQL 17 server: tables owned by the non-superuser `postgres` operator, which holds
// ADMIN-only (no INHERIT/SET) membership of the authority roles, granted by supabase_admin.
const baseline = `
BEGIN;
DO $$ BEGIN
 IF current_database()<>'${DB}' OR to_regprocedure('wb_guard.web_report(uuid,uuid)') IS NOT NULL
  OR (SELECT count(*) FROM public.users WHERE email !~ '@example\\.test$')<>0
 THEN RAISE EXCEPTION 'Not a fresh synthetic E2E clone'; END IF;
 IF (SELECT rolsuper FROM pg_roles WHERE rolname='postgres') THEN RAISE EXCEPTION 'Operator must not be superuser'; END IF;
END $$;
GRANT wb_identity_guard,wb_pdf_access,wb_booking,wb_consent,wb_display_projection TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
DO $$ DECLARE t text; BEGIN
 FOR t IN SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname<>'_prisma_migrations' LOOP
  EXECUTE format('ALTER TABLE public.%I OWNER TO postgres', t);
 END LOOP;
END $$;
DO $$ DECLARE t text; BEGIN
 FOR t IN SELECT typname FROM pg_type WHERE typnamespace='public'::regnamespace AND typtype='e' LOOP
  EXECUTE format('ALTER TYPE public.%I OWNER TO postgres', t);
 END LOOP;
END $$;
ALTER FUNCTION wb_guard.d_expire(uuid) OWNER TO postgres;
ALTER FUNCTION public.guard_consultation_message() OWNER TO postgres;
GRANT CREATE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA wb_guard,wb_pdf TO postgres;
-- Parity with the end of deployment/hosted/gateways.sql: no direct runtime chat table access.
REVOKE ALL ON public.consultation_messages FROM website_runtime;
-- Hosted Supabase keeps pgcrypto in "extensions"; locally it lives in wb_crypto. Thin wrappers.
CREATE SCHEMA extensions AUTHORIZATION supabase_admin;
CREATE FUNCTION extensions.hmac(bytea,bytea,text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS 'SELECT wb_crypto.hmac($1,$2,$3)';
CREATE FUNCTION extensions.gen_random_bytes(integer) RETURNS bytea LANGUAGE sql VOLATILE STRICT SET search_path=pg_catalog AS 'SELECT wb_crypto.gen_random_bytes($1)';
CREATE FUNCTION extensions.digest(bytea,text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS 'SELECT wb_crypto.digest($1,$2)';
GRANT USAGE ON SCHEMA wb_crypto TO PUBLIC;
GRANT USAGE ON SCHEMA extensions TO postgres WITH GRANT OPTION;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions TO postgres WITH GRANT OPTION;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA extensions FROM PUBLIC;
-- Empty stand-ins for the external chatbot backend's schema and login role (no password, no data).
CREATE SCHEMA chatbot AUTHORIZATION postgres;
CREATE ROLE chatbot_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
COMMIT;`;

// [file, psql variables, sentinel that exists once the patch has committed]
const patches = [
  ["web-report-patch", {}, "wb_guard.web_report(uuid,uuid)"],
  ["appointment-lifecycle", {}, "wb_guard.appointment_action(uuid,text,text)"],
  ["consultation-chat", {}, "wb_guard.transition_consultation(uuid,text)"],
  ["superadmin-management", {}, "wb_guard.admin_lock()"],
  ["chatbot-gateway-stage10d-dormant", { deploy: "on" }, "wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)"],
  ["chatbot-latest-stage10f", { deploy: "on" }, "wb_chatbot.read_latest_assessment_v1(text,text)"],
];
const exists = signature => psql("supabase_admin", `SELECT to_regprocedure('${signature}') IS NOT NULL`, ["-At"]).trim() === "t";
// The identity verifier differs from hosted ONLY by its signer audience (proved here, not assumed):
// derive the pinned checksum from the reviewed hosted body with the audience mapped to local.
const md5 = text => createHash("md5").update(text).digest("hex");
function subjectChecksums() {
  const hosted = readFileSync(resolve(ROOT, "deployment/hosted/gateways.sql"), "utf8").replace(/\r/g, "")
    .match(/CREATE (?:OR REPLACE )?FUNCTION wb_guard\.subject\(\)[\s\S]*?AS \$(\w*)\$([\s\S]*?)\$\1\$/)[2];
  const local = hosted.replaceAll(`wellbeing-hosted-${HOSTED_REF}-v1`, "wellbeing-local-runtime-v1");
  const live = psql("supabase_admin", "SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid='wb_guard.subject()'::regprocedure", ["-At"]).trim();
  if (md5(local) !== live) throw new Error("Identity verifier differs from hosted beyond the audience; review required");
  return { hosted: md5(hosted), local: live };
}
const identifiers = text => text
    .replaceAll("current_database()<>'postgres'", `current_database()<>'${DB}'`)
    .replaceAll("wellbeing.approved_hosted_ref", "wellbeing.approved_local_ref")
    .replaceAll("wellbeing-chatbot-hosted-", "wellbeing-chatbot-local-")
    .replaceAll(HOSTED_REF, LOCAL_REF);
// Stage 10F pins the Stage 10D reader body, which embeds the (now local) chatbot audience.
function readerChecksums() {
  const body = readFileSync(resolve(ROOT, "deployment/hosted/chatbot-gateway-stage10d-dormant.sql"), "utf8").replace(/\r/g, "")
    .match(/CREATE FUNCTION wb_chatbot\.read_assessment_v1\(payload text, signature text\)[\s\S]*?AS \$(\w*)\$([\s\S]*?)\$\1\$/)[2];
  const live = psql("supabase_admin", "SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_chatbot.read_assessment_v1(text,text)')", ["-At"]).trim();
  if (md5(identifiers(body)) !== live) throw new Error("Chatbot reader differs from the adapted hosted body; review required");
  return { hosted: md5(body), local: live };
}
function adapt(name) {
  const source = readFileSync(resolve(ROOT, `deployment/hosted/${name}.sql`), "utf8");
  const subject = subjectChecksums();
  let pinned = source.replaceAll(subject.hosted, subject.local);
  if (name === "chatbot-latest-stage10f") { const reader = readerChecksums(); if (!pinned.includes(reader.hosted)) throw new Error("10F reader pin changed"); pinned = pinned.replaceAll(reader.hosted, reader.local); }
  const adapted = identifiers(pinned);
  if (adapted.includes(HOSTED_REF) || /current_database\(\)\s*<>\s*'postgres'/.test(adapted) || adapted.includes("wellbeing-hosted-"))
    throw new Error(`${name}: unadapted hosted identifier`);
  const header = `-- ADAPTED COPY for the disposable local E2E clone only. Source: deployment/hosted/${name}.sql\n-- sha256(source)=${createHash("sha256").update(source).digest("hex")}\nSET wellbeing.approved_local_ref='${LOCAL_REF}';\n`;
  const text = header + adapted;
  writeFileSync(resolve(OUT, `${name}.local.sql`), text);
  return text;
}

function gateways() {
  verifyTarget();
  if (!exists(patches[0][2])) {
    psql("supabase_admin", baseline);
    console.log("Operator baseline modelled (postgres: non-superuser, ADMIN-only authority memberships).");
  }
  for (const [name, vars, sentinel] of patches) {
    if (exists(sentinel)) { console.log(`${name}: already applied`); continue; }
    const out = psql("postgres", adapt(name), [], vars);
    console.log(`${name}: applied${/COMMITTED/.test(out) ? " (" + out.match(/STAGE [^\n|]*COMMITTED[^\n|]*/)?.[0].trim() + ")" : ""}`);
  }
  const check = psql("supabase_admin", `SELECT string_agg(p.oid::regprocedure::text||'@'||p.proowner::regrole::text, E'\\n' ORDER BY 1) FROM pg_proc p
    WHERE (p.pronamespace='wb_guard'::regnamespace AND p.proname IN('web_report','request_appointment','appointment_action','transition_consultation','refresh_consultations','send_message','read_messages','confirm_message','admin_management'))
       OR (p.pronamespace=to_regnamespace('wb_chatbot') AND p.proname IN('manage_consent_v1','read_assessment_v1','read_latest_assessment_v1'))`, ["-At"]);
  writeFileSync(resolve(ROOT, ".tmp/phase9-e2e/gateways-installed.txt"), check);
  console.log(check.trim());
  const roles = psql("supabase_admin", "SELECT rolname,rolsuper,rolbypassrls,rolcreaterole FROM pg_roles WHERE rolname IN('website_runtime','chatbot_app') OR rolname LIKE 'wb\\_%' ORDER BY 1", ["-At"]);
  if (/\|t\|/.test(roles.replace(/^postgres.*$/m, ""))) throw new Error("Unexpected privileged runtime/authority role");
  console.log("Runtime and authority roles: no SUPERUSER/BYPASSRLS/CREATEROLE.");
}

function role(email, target) {
  verifyTarget();
  if (!/^[a-z0-9.+-]+@example\.test$/.test(email ?? "") || !["PSYCHOLOGIST", "SUPERADMIN"].includes(target)) throw new Error("Synthetic example.test email and target role required");
  // Adapted from deployment/hosted/provision-test-psychologist.sql: confirmed Auth identity, new
  // PARTICIPANT profile with no clinical/appointment data, exact synthetic name; one row changed.
  psql("supabase_admin", `BEGIN;
SET LOCAL statement_timeout='10s';
SELECT set_config('wellbeing.provision_email', :'email', true), set_config('wellbeing.provision_role', :'target', true);
DO $provision$ DECLARE target_id uuid; BEGIN
 SELECT a.id INTO target_id FROM auth.users a JOIN public.users u ON u.id=a.id
  WHERE lower(a.email)=lower(current_setting('wellbeing.provision_email')) AND a.email_confirmed_at IS NOT NULL
    AND u.role='PARTICIPANT' AND u.is_active AND u.full_name LIKE 'E2E Sintetis %' FOR UPDATE OF u;
 IF target_id IS NULL THEN RAISE EXCEPTION 'Confirmed new synthetic Auth identity with E2E profile required'; END IF;
 IF EXISTS(SELECT 1 FROM public.assessment_sessions WHERE participant_id=target_id)
  OR EXISTS(SELECT 1 FROM public.appointments WHERE participant_id=target_id OR psychologist_id=target_id)
  OR EXISTS(SELECT 1 FROM public.psychologist_profiles WHERE user_id=target_id) THEN
  RAISE EXCEPTION 'Identity must not have assessment, appointment or professional-profile data'; END IF;
 IF current_setting('wellbeing.provision_role')='SUPERADMIN' AND EXISTS(SELECT 1 FROM public.users WHERE role='SUPERADMIN') THEN
  RAISE EXCEPTION 'Exactly one synthetic Super Admin is provisioned'; END IF;
 UPDATE public.users SET role=current_setting('wellbeing.provision_role')::public."Role", updated_at=clock_timestamp() WHERE id=target_id;
END $provision$;
COMMIT;`, [], { email, target });
  console.log(`Role ${target} set for one confirmed synthetic account.`);
}

function chatbotPolicy() {
  verifyTarget();
  // Synthetic, local only. 30-day contract (2592000 s), matching the approved-notice template.
  psql("supabase_admin", `INSERT INTO wb_chatbot.release_policy(singleton,enabled,consent_duration_seconds,approval_reference)
    VALUES(true,true,2592000,'SYNTHETIC-LOCAL-E2E-ONLY-NOT-AN-APPROVAL')
    ON CONFLICT(singleton) DO UPDATE SET enabled=EXCLUDED.enabled,consent_duration_seconds=EXCLUDED.consent_duration_seconds,approval_reference=EXCLUDED.approval_reference;`);
  console.log("Synthetic local chatbot release policy set (30 days). No signer key, no external recipient.");
}

const [action, a, b] = process.argv.slice(2);
try {
  if (action === "gateways") gateways();
  else if (action === "role") role(a, b);
  else if (action === "chatbot-policy") chatbotPolicy();
  else console.log("Usage: node scripts/phase9-e2e-provision.mjs gateways | role <email> <PSYCHOLOGIST|SUPERADMIN> | chatbot-policy");
} catch (error) { console.error("Stopped safely: " + error.message); process.exitCode = 1; }

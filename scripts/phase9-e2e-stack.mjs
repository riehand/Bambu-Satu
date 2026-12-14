// Disposable, loopback-only Phase 9 end-to-end stack (synthetic data only).
//
//   node scripts/phase9-e2e-stack.mjs create   clone the STOPPED Sprint 1 rehearsal volume (read-only
//                                               mount) into a new labelled volume; create new containers
//   node scripts/phase9-e2e-stack.mjs start    start mailbox + containers, verify isolation and marker
//   node scripts/phase9-e2e-stack.mjs status
//   node scripts/phase9-e2e-stack.mjs stop     stop only the wb-e2e-* containers (data kept)
//
// It never starts, stops, modifies or deletes any wb-sprint1-* container or its volume, never
// contacts a hosted service, and never prints secrets. Gateway SQL is applied separately by
// scripts/phase9-e2e-provision.mjs. Secret-bearing local config is written under .tmp (ignored).
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, openSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const STATE = resolve(ROOT, ".tmp/phase9-e2e");
const LABEL = "wellbeing.stack=phase9-e2e";
const SOURCE = { db: "wb-sprint1-db", volume: "supabase_db_supabase-d55e136c4b", auth: "wb-sprint1-auth-real" };
const PROJECT = "supabase-d55e136c4b"; // aliases the committed Kong config routes to
const NET = "wb-e2e-net", VOLUME = "wb-e2e-db-data";
const C = { db: "wb-e2e-db", auth: "wb-e2e-auth", kong: "wb-e2e-kong" };
const PORT = { db: 50344, kong: 50343, smtp: 50325, templates: 50326, site: 55530 };
const SITE = `http://127.0.0.1:${PORT.site}`, GATEWAY = `http://127.0.0.1:${PORT.kong}`;
mkdirSync(STATE, { recursive: true });

function docker(args, { allowFail = false } = {}) {
  const r = spawnSync("docker", args, { encoding: "utf8", windowsHide: true, maxBuffer: 16 << 20 });
  if (r.status !== 0 && !allowFail) throw new Error(`docker ${args[0]} ${args[1] ?? ""} failed`); // output may hold secrets
  return r.status === 0 ? r.stdout.trim() : null;
}
const inspect = name => { const out = docker(["inspect", name], { allowFail: true }); return out ? JSON.parse(out)[0] : null; };
function assertLocalDocker() {
  const host = JSON.parse(docker(["context", "inspect"]))[0].Endpoints.docker.Host;
  if (!host.startsWith("npipe:////./pipe/")) throw new Error("Local Docker Desktop required");
}
function verifyContainer(name, expectedPorts) {
  const c = inspect(name);
  if (!c || c.Config.Labels["wellbeing.stack"] !== "phase9-e2e") throw new Error(`${name}: not an E2E container`);
  if (Object.keys(c.NetworkSettings.Networks).join() !== NET) throw new Error(`${name}: unexpected network`);
  const bindings = Object.values(c.HostConfig.PortBindings ?? {}).flat();
  if (bindings.length !== expectedPorts.length || bindings.some((b, i) => b.HostIp !== "127.0.0.1" || b.HostPort !== String(expectedPorts[i])))
    throw new Error(`${name}: non-loopback or unexpected binding`);
  if (name === C.db && (c.Mounts.length !== 1 || c.Mounts[0].Name !== VOLUME)) throw new Error("E2E database must use only the E2E volume");
  return c;
}
function portFree(port) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", `@(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue).Count`], { encoding: "utf8" });
  return r.stdout.trim() === "0";
}

function create() {
  assertLocalDocker();
  for (const name of [...Object.values(C)]) if (inspect(name)) throw new Error(`${name} already exists; refusing to overwrite`);
  if (docker(["volume", "ls", "-q", "--filter", `name=^${VOLUME}$`])) throw new Error("E2E volume already exists");
  for (const port of Object.values(PORT)) if (!portFree(port)) throw new Error(`Port ${port} is in use`);
  const source = inspect(SOURCE.db);
  if (source.State.Running) throw new Error("Stop the rehearsal database first (python scripts/local-manual.py stop-all) so the copy is consistent");
  if (!source.Mounts.some(m => m.Name === SOURCE.volume)) throw new Error("Unexpected rehearsal volume");
  docker(["volume", "create", "--label", LABEL, VOLUME]);
  // Read-only source mount, no network: the rehearsal volume cannot be changed by the copy.
  docker(["run", "--rm", "--network", "none", "--label", LABEL, "--mount", `type=volume,source=${SOURCE.volume},target=/from,readonly`,
    "--mount", `type=volume,source=${VOLUME},target=/to`, "--entrypoint", "sh", "postgres:17", "-c", "cp -a /from/. /to/"]);
  docker(["network", "create", "--label", LABEL, "--opt", "com.docker.network.bridge.host_binding_ipv4=127.0.0.1", NET]);
  docker(["create", "--name", C.db, "--label", LABEL, "--network", NET, "--network-alias", `supabase_db_${PROJECT}`,
    "--mount", `type=volume,source=${VOLUME},target=/var/lib/postgresql/data`, "-p", `127.0.0.1:${PORT.db}:5432`, "wb-sprint1-db:local"]);
  // GoTrue: same local keys as the rehearsal Auth, but email confirmation ON and mail to the local sink.
  const env = Object.fromEntries(inspect(SOURCE.auth).Config.Env.map(e => [e.slice(0, e.indexOf("=")), e.slice(e.indexOf("=") + 1)]));
  if (!/@supabase_db_supabase-d55e136c4b:5432\/wellbeing_phase3_rehearsal$/.test(env.GOTRUE_DB_DATABASE_URL ?? "")) throw new Error("Unexpected Auth database target");
  Object.assign(env, {
    GOTRUE_MAILER_AUTOCONFIRM: "false", GOTRUE_SMTP_HOST: "host.docker.internal", GOTRUE_SMTP_PORT: String(PORT.smtp),
    GOTRUE_SMTP_USER: "", GOTRUE_SMTP_PASS: "", GOTRUE_SMTP_ADMIN_EMAIL: "no-reply@wellbeing-e2e.test",
    GOTRUE_SITE_URL: SITE, GOTRUE_URI_ALLOW_LIST: `${SITE}/**`, API_EXTERNAL_URL: `${GATEWAY}/auth/v1`,
    GOTRUE_MAILER_URLPATHS_CONFIRMATION: `${GATEWAY}/auth/v1/verify`, GOTRUE_MAILER_URLPATHS_RECOVERY: `${GATEWAY}/auth/v1/verify`,
    GOTRUE_MAILER_URLPATHS_INVITE: `${GATEWAY}/auth/v1/verify`, GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE: `${GATEWAY}/auth/v1/verify`,
    GOTRUE_EXTERNAL_APPLE_REDIRECT_URI: `${GATEWAY}/auth/v1/callback`,
    GOTRUE_MAILER_TEMPLATES_CONFIRMATION: `http://host.docker.internal:${PORT.templates}/templates/confirmation.html`,
    GOTRUE_MAILER_SUBJECTS_CONFIRMATION: "Konfirmasi email WellBeing Hub",
  });
  const envFile = resolve(STATE, "auth.env"); // ignored; local synthetic keys only
  writeFileSync(envFile, Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
  docker(["create", "--name", C.auth, "--label", LABEL, "--network", NET, "--network-alias", `supabase_auth_${PROJECT}`,
    "--env-file", envFile, "wb-sprint1-auth:local"]);
  docker(["create", "--name", C.kong, "--label", LABEL, "--network", NET, "-p", `127.0.0.1:${PORT.kong}:8000`, "wb-sprint1-kong:local"]);
  verifyContainer(C.db, [PORT.db]); verifyContainer(C.auth, []); verifyContainer(C.kong, [PORT.kong]);
  writeFileSync(resolve(STATE, "stack.json"), JSON.stringify({ created: new Date().toISOString(), network: NET, volume: VOLUME,
    containers: C, ports: PORT, source: { volume: SOURCE.volume, mountedReadOnly: true, sourceStopped: true }, hosted: false }, null, 2));
  console.log("Created disposable E2E stack (stopped). Rehearsal containers/volume untouched.");
}

async function start() {
  assertLocalDocker();
  const keepAlive = setInterval(() => {}, 1000); // the waits below are polled; keep the loop alive
  try { await startStack(); } finally { clearInterval(keepAlive); }
}
async function startStack() {
  if (portFree(PORT.smtp)) {
    const log = openSync(resolve(STATE, "mailbox.log"), "a");
    const child = spawn(process.execPath, [resolve(ROOT, "scripts/phase9-e2e-mailbox.mjs")], { cwd: ROOT, detached: true, stdio: ["ignore", log, log], windowsHide: true });
    child.unref();
    writeFileSync(resolve(STATE, "mailbox.pid"), String(child.pid));
  }
  for (const name of [C.db, C.auth, C.kong]) {
    verifyContainer(name, name === C.db ? [PORT.db] : name === C.kong ? [PORT.kong] : []);
    if (!inspect(name).State.Running) docker(["start", name]);
    if (name === C.db) {
      for (let i = 0; ; i++) {
        if (spawnSync("docker", ["exec", C.db, "pg_isready", "-U", "postgres", "-h", "127.0.0.1"], { windowsHide: true }).status === 0) break;
        if (i > 60) throw new Error("E2E database not ready");
        await new Promise(r => setTimeout(r, 1000));
      }
    }
  }
  const runtime = JSON.parse(readFileSync(resolve(ROOT, ".tmp/phase4-sprint1/runtime-local.json"), "utf8"));
  const marker = docker(["exec", C.db, "psql", "-X", "-At", "-U", "supabase_admin", "-d", "wellbeing_phase3_rehearsal", "-c", "SELECT token FROM rehearsal.identity"]);
  if (marker !== runtime.marker) throw new Error("Database marker mismatch");
  for (let i = 0; ; i++) {
    try { const r = await fetch(`${GATEWAY}/auth/v1/health`, { headers: { apikey: browser().publishableKey } }); if (r.ok) break; } catch {}
    if (i > 60) throw new Error("E2E Auth gateway not ready");
    await new Promise(r => setTimeout(r, 1000));
  }
  console.log(`E2E stack ready: DB 127.0.0.1:${PORT.db}, gateway ${GATEWAY}, mailbox 127.0.0.1:${PORT.smtp}`);
}
const browser = () => JSON.parse(readFileSync(resolve(ROOT, ".tmp/phase4-sprint1/browser-local.json"), "utf8"));

function status() {
  for (const name of Object.values(C)) { const c = inspect(name); console.log(`${name}: ${c ? c.State.Status : "absent"}`); }
  for (const name of ["wb-sprint1-db", "wb-sprint1-auth-real", "wb-sprint1-kong", "wb-sprint1-storage"]) console.log(`${name}: ${inspect(name)?.State.Status} (not managed here)`);
}
function stop() {
  for (const name of [C.kong, C.auth, C.db]) { verifyContainer(name, name === C.db ? [PORT.db] : name === C.kong ? [PORT.kong] : []); if (inspect(name).State.Running) docker(["stop", name]); }
  stopPid(resolve(STATE, "mailbox.pid"), "phase9-e2e-mailbox.mjs");
  console.log("E2E containers stopped; volume and data kept.");
}

// Website against the E2E stack. mode "dev" = next dev (local restricted runtime is only permitted
// under NODE_ENV test/development by design; a production build cannot install it).
function websiteEnv() {
  const runtime = JSON.parse(readFileSync(resolve(ROOT, ".tmp/phase4-sprint1/runtime-local.json"), "utf8"));
  const url = new URL(runtime.url);
  if (url.hostname !== "127.0.0.1" || url.username !== "website_runtime" || url.pathname !== "/wellbeing_phase3_rehearsal") throw new Error("Unexpected runtime config");
  url.port = String(PORT.db);
  const file = resolve(STATE, "runtime-local.json"); // ignored; same synthetic runtime login, E2E port
  writeFileSync(file, JSON.stringify({ ...runtime, url: url.href }));
  const allowed = new Set(["PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "COMSPEC", "PROCESSOR_ARCHITECTURE"]);
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => allowed.has(k.toUpperCase())));
  const key = browser().publishableKey;
  return { ...base, NODE_ENV: "test", NEXT_TELEMETRY_DISABLED: "1", SITE_URL: SITE, NEXT_PUBLIC_SITE_URL: SITE,
    NEXT_PUBLIC_SUPABASE_URL: GATEWAY, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
    SUPABASE_SECRET_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "", DATABASE_URL: url.href, DIRECT_URL: url.href,
    PHASE3_REHEARSAL_APPROVED: "synthetic-local-only", PHASE3_REHEARSAL_TOKEN: runtime.marker, PHASE3_REHEARSAL_PORT: String(PORT.db),
    WELLBEING_LOCAL_RUNTIME_FILE: file,
    // Tell @next/env the environment is already resolved, so developer .env/.env.local values are
    // never merged into the isolated stack (only the variables listed here exist).
    __NEXT_PROCESSED_ENV: "true" };
}
// Production build verification: same isolated env, NODE_ENV=production, standard distDir (.next).
// The restricted local DAL refuses to install in production by design, so only public pages,
// headers, redirects and unauthenticated API behaviour can be exercised here.
function productionEnv() {
  const site = `http://127.0.0.1:${PROD_PORT}`; // same-origin checks must match the production port
  const env = { ...websiteEnv(), NODE_ENV: "production", SITE_URL: site, NEXT_PUBLIC_SITE_URL: site };
  delete env.WELLBEING_LOCAL_RUNTIME_FILE;
  return env;
}
const PROD_PORT = 55531;
async function production() {
  if (!portFree(PROD_PORT)) throw new Error(`Port ${PROD_PORT} in use`);
  const next = resolve(ROOT, "node_modules/next/dist/bin/next");
  const build = spawnSync(process.execPath, [next, "build"], { cwd: ROOT, env: productionEnv(), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  writeFileSync(resolve(STATE, "production-build.log"), (build.stdout ?? "") + (build.stderr ?? ""));
  if (build.status !== 0) throw new Error("next build failed; see .tmp/phase9-e2e/production-build.log");
  const log = openSync(resolve(STATE, "production.log"), "a");
  const child = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(PROD_PORT)],
    { cwd: ROOT, env: productionEnv(), detached: true, stdio: ["ignore", log, log], windowsHide: true });
  child.unref();
  writeFileSync(resolve(STATE, "production.pid"), String(child.pid));
  for (let i = 0; ; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PROD_PORT}/auth/login`); if (r.status === 200) break; } catch {}
    if (i > 90) throw new Error("Production server not ready; see .tmp/phase9-e2e/production.log");
    await new Promise(r => setTimeout(r, 1000));
  }
  console.log(`Production build ready: http://127.0.0.1:${PROD_PORT} (pid ${child.pid})`);
}
async function website() {
  if (!portFree(PORT.site)) throw new Error(`Port ${PORT.site} in use`);
  const log = openSync(resolve(STATE, "website.log"), "a");
  const child = spawn(process.execPath, [resolve(ROOT, "node_modules/next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", String(PORT.site)],
    { cwd: ROOT, env: websiteEnv(), detached: true, stdio: ["ignore", log, log], windowsHide: true });
  child.unref();
  writeFileSync(resolve(STATE, "website.pid"), String(child.pid));
  const keepAlive = setInterval(() => {}, 1000);
  try {
    for (let i = 0; ; i++) {
      try { const r = await fetch(`${SITE}/auth/login`); if (r.status === 200) break; } catch {}
      if (i > 180) throw new Error("Website not ready; see .tmp/phase9-e2e/website.log");
      await new Promise(r => setTimeout(r, 1000));
    }
  } finally { clearInterval(keepAlive); }
  console.log(`Website ready: ${SITE} (pid ${child.pid})`);
}
function stopPid(file, marker) {
  if (!existsSync(file)) return;
  const pid = readFileSync(file, "utf8").trim();
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: "utf8" });
  if (r.stdout.includes(marker)) spawnSync("taskkill.exe", ["/PID", pid, "/T", "/F"]);
  writeFileSync(file, "");
}

const action = process.argv[2];
try {
  if (action === "create") create();
  else if (action === "start") await start();
  else if (action === "status") status();
  else if (action === "stop") { stopPid(resolve(STATE, "website.pid"), "next"); stopPid(resolve(STATE, "production.pid"), "next"); stop(); }
  else if (action === "website") await website();
  else if (action === "website-stop") stopPid(resolve(STATE, "website.pid"), "next");
  else if (action === "production") await production();
  else if (action === "production-stop") stopPid(resolve(STATE, "production.pid"), "next");
  else console.log("Usage: node scripts/phase9-e2e-stack.mjs create|start|website|website-stop|production|production-stop|status|stop");
} catch (error) { console.error("Stopped safely: " + error.message); process.exitCode = 1; }
export { C, PORT, SITE, GATEWAY, STATE, ROOT };

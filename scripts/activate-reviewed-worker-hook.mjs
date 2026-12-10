// Explicit approved operation: reserve ONE disabled machine, activate reviewed hook,
// immediately verify human login/refresh, recover hook on failure. No worker deploy.
import nextEnv from '@next/env';
import postgres from 'postgres';
import { readFile, writeFile } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = 'bofoowyzlnfhwcstlmgp', base = `https://${ref}.supabase.co`;
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const plan = JSON.parse(await readFile('deployment/hosted/edge-machine-activation-plan.json', 'utf8'));
const evidence = { project: ref, startedAt: new Date().toISOString(), registry: 'NOT_CHANGED', hook: 'NOT_CHANGED' };
let db, attempted = false, patchAccepted = false;
const uri = 'pg-functions://postgres/wb_machine/access_token_hook';
const api = async (path, body) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    method: body ? 'PATCH' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw Error(`MANAGEMENT_HTTP_${r.status}`);
  return r.json();
};
const stableClaims = jwt => {
  const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  for (const key of ['iat', 'exp', 'nbf', 'session_id', 'jti', 'auth_time']) delete claims[key];
  if (Array.isArray(claims.amr)) claims.amr = claims.amr.map(({ method }) => ({ method }));
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  return JSON.stringify(canonical(claims));
};
async function humanCheck() {
  const account = JSON.parse(await readFile(process.env.WB_PROBE_ACCOUNT_FILE, 'utf8'));
  const headers = { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' };
  let access;
  const post = (path, body) => fetch(`${base}/auth/v1/${path}`, { method: 'POST', headers: { ...headers, ...(access ? { Authorization: `Bearer ${access}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'error', signal: AbortSignal.timeout(12000) });
  try {
    const login = await post('token?grant_type=password', { email: account.email, password: account.password });
    account.password = '';
    if (!login.ok) throw Error(`HUMAN_LOGIN_${login.status}`);
    const first = await login.json(); access = first.access_token;
    if (first.user?.id !== '1759f4fb-553d-482b-bbbc-dbefb180731a') throw Error('HUMAN_ACCOUNT_MISMATCH');
    const claims = stableClaims(access);
    if (JSON.parse(claims).role !== 'authenticated') throw Error('HUMAN_ROLE_CHANGED');
    const refresh = await post('token?grant_type=refresh_token', { refresh_token: first.refresh_token }); first.refresh_token = '';
    if (!refresh.ok) throw Error(`HUMAN_REFRESH_${refresh.status}`);
    const second = await refresh.json(); access = second.access_token; second.refresh_token = '';
    if (stableClaims(access) !== claims) throw Error('HUMAN_REFRESH_CLAIMS_CHANGED');
    return claims;
  } finally {
    if (access) { const r = await post('logout?scope=local'); access = ''; if (!r.ok) throw Error('HUMAN_LOGOUT_FAILED'); }
  }
}
try {
  if (process.argv[2] !== '--approved-activation' || !token || plan.project !== ref
    || process.env.NEXT_PUBLIC_SUPABASE_URL !== base) throw Error('APPROVAL_OR_TARGET');
  const project = await api(''); if ((project.id ?? project.ref) !== ref || project.status !== 'ACTIVE_HEALTHY') throw Error('TARGET');
  const before = await api('/config/auth');
  if (before.hook_custom_access_token_enabled !== false || before.hook_custom_access_token_uri !== null) throw Error('HOOK_DRIFT_STOP');
  evidence.before = { enabled: false, uri: null };
  const baseline = await humanCheck(); evidence.humanBaseline = 'LOGIN_REFRESH_LOGOUT_PASS';
  const url = new URL(process.env.DIRECT_URL);
  if (decodeURIComponent(url.username) !== `postgres.${ref}` || url.hostname !== 'aws-0-ap-south-1.pooler.supabase.com' || url.port !== '5432' || url.pathname !== '/postgres') throw Error('OPERATOR_TARGET');
  db = postgres({ host: url.hostname, port: 5432, username: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: 'postgres',
    ssl: { rejectUnauthorized: true, ca: await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8') }, max: 1, prepare: false,
    connect_timeout: 10, onnotice() {}, connection: { statement_timeout: 10000, lock_timeout: 3000, application_name: 'wellbeing-approved-hook-activation' } });
  const source = await readFile('deployment/hosted/worker-auth.sql', 'utf8');
  const expected = source.match(/AS \$hook\$([\s\S]*?)\$hook\$/)?.[1]?.replace(/\r\n/g, '\n').trim();
  await db.begin(async tx => {
    const [definition] = await tx`SELECT prosrc FROM pg_proc WHERE oid='wb_machine.access_token_hook(jsonb)'::regprocedure`;
    if (!expected || definition.prosrc.replace(/\r\n/g, '\n').trim() !== expected) throw Error('HOOK_FUNCTION_DRIFT');
    const [collision] = await tx`SELECT EXISTS(SELECT 1 FROM auth.users WHERE id=${plan.machine.id}::uuid OR lower(email)=${plan.machine.email}) AS present`;
    if (collision.present) throw Error('MACHINE_ACCOUNT_ALREADY_EXISTS_STOP');
    const rows = await tx`SELECT id,email,enabled FROM wb_machine.identities WHERE id=${plan.machine.id}::uuid OR email=${plan.machine.email}`;
    if (rows.length && (rows.length !== 1 || rows[0].id !== plan.machine.id || rows[0].email !== plan.machine.email || rows[0].enabled)) throw Error('REGISTRY_DRIFT');
    if (!rows.length) await tx`INSERT INTO wb_machine.identities(id,email,enabled) VALUES(${plan.machine.id}::uuid,${plan.machine.email},false)`;
  });
  evidence.registry = 'RESERVED_DISABLED';
  const fresh = await api('/config/auth');
  if (fresh.hook_custom_access_token_enabled !== false || fresh.hook_custom_access_token_uri !== null) throw Error('HOOK_DRIFT_STOP');
  attempted = true;
  await api('/config/auth', plan.proposedPatch);
  patchAccepted = true;
  const active = await api('/config/auth');
  if (active.hook_custom_access_token_enabled !== true || active.hook_custom_access_token_uri !== uri) throw Error('ACTIVATION_READBACK_FAILED');
  evidence.hook = 'ACTIVE'; evidence.authConfigWrite = 'PASS';
  const after = await humanCheck();
  if (after !== baseline) throw Error('HUMAN_CLAIMS_CHANGED_AFTER_HOOK');
  evidence.humanAfterHook = 'LOGIN_200_REFRESH_200_LOGOUT_204_STABLE_CLAIMS_UNCHANGED';
  evidence.status = 'HOOK_AND_HUMAN_PASS_MACHINE_NOT_PROVISIONED';
} catch (e) {
  evidence.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'ACTIVATION_FAILED_SANITIZED';
  if (attempted && !patchAccepted && evidence.error === 'MANAGEMENT_HTTP_403') evidence.authConfigWrite = 'DENIED_HTTP_403';
  evidence.status = 'BLOCKED';
  if (attempted) {
    try {
      const current = await api('/config/auth');
      let recoveryPatchSent = false;
      if (current.hook_custom_access_token_uri === uri) {
        await api('/config/auth', plan.recoveryPatch);
        recoveryPatchSent = true;
      } else if (current.hook_custom_access_token_enabled || current.hook_custom_access_token_uri !== null) throw Error('RECOVERY_DRIFT');
      const restored = await api('/config/auth');
      if (restored.hook_custom_access_token_enabled || restored.hook_custom_access_token_uri !== null) throw Error('RECOVERY_NOT_CONFIRMED');
      evidence.hook = recoveryPatchSent ? 'RESTORED_DISABLED_URI_NULL' : 'NOT_ACTIVATED_DISABLED_URI_NULL';
      await humanCheck(); evidence.humanRecovery = 'PASS';
    } catch { evidence.recovery = 'NOT_CONFIRMED_OWNER_ACTION_REQUIRED'; }
  }
} finally {
  await db?.end({ timeout: 2 });
  evidence.finishedAt = new Date().toISOString();
  await writeFile('build/edge-worker/hook-activation-result.json', JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence));
}

// One approved Auth Admin provisioning operation. Never persist/log credentials.
import nextEnv from '@next/env';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { PDFDocument } from 'pdf-lib';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = 'bofoowyzlnfhwcstlmgp', base = `https://${ref}.supabase.co`;
const pat = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const plan = JSON.parse(await readFile('deployment/hosted/edge-machine-activation-plan.json', 'utf8'));
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const out = { startedAt: new Date().toISOString(), project: ref, accountCreated: false, hookChanged: false, secretsInstalled: false };
let db, password = '', jwt = '', enabledByUs = false;
const fail = code => { throw Error(code); };
const request = (url, init = {}) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20000) });
async function management(path, method = 'GET', body) {
  const r = await request(`https://api.supabase.com/v1/projects/${ref}${path}`, { method,
    headers: { Authorization: `Bearer ${pat}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!r.ok) fail(`MANAGEMENT_${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}
const auth = (path, body, access) => request(`${base}/auth/v1/${path}`, { method: 'POST',
  headers: { apikey: key, 'Content-Type': 'application/json', ...(access ? { Authorization: `Bearer ${access}` } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}) });
async function setEnabled(value) {
  const rows = await db`UPDATE wb_machine.identities SET enabled=${value} WHERE id=${plan.machine.id}::uuid AND email=${plan.machine.email} RETURNING enabled`;
  if (rows.length !== 1 || rows[0].enabled !== value) fail('REGISTRY_UPDATE_FAILED');
  out.registry = value ? 'ENABLED' : 'DISABLED';
}
try {
  if (process.argv[2] !== '--approved-provision' || !pat || plan.project !== ref || process.env.NEXT_PUBLIC_SUPABASE_URL !== base) fail('TARGET_OR_APPROVAL');
  out.stage = 'READ_HOOK';
  const hook = await management('/config/auth');
  if (hook.hook_custom_access_token_enabled !== true || hook.hook_custom_access_token_uri !== 'pg-functions://postgres/wb_machine/access_token_hook') fail('HOOK_DRIFT');
  out.stage = 'READ_SECRET_NAMES';
  const secrets = await management('/secrets');
  const names = ['WELLBEING_STORAGE_WORKER_SUB', 'WELLBEING_STORAGE_WORKER_EMAIL', 'WELLBEING_STORAGE_WORKER_PASSWORD'];
  if (secrets.some(s => names.includes(s.name))) fail('MACHINE_SECRETS_ALREADY_EXIST_STOP');
  const url = new URL(process.env.DIRECT_URL);
  if (decodeURIComponent(url.username) !== `postgres.${ref}` || url.hostname !== 'aws-0-ap-south-1.pooler.supabase.com' || url.port !== '5432' || url.pathname !== '/postgres') fail('OPERATOR_TARGET');
  db = postgres({ host: url.hostname, port: 5432, username: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: 'postgres',
    ssl: { rejectUnauthorized: true, ca: await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8') },
    prepare: false, max: 1, connect_timeout: 30, onnotice() {}, connection: { statement_timeout: 10000, lock_timeout: 3000, application_name: 'wellbeing-approved-machine-provision' } });
  out.stage = 'READ_REGISTRY';
  const rows = await db`SELECT id,email,enabled FROM wb_machine.identities WHERE id=${plan.machine.id}::uuid OR email=${plan.machine.email}`;
  if (rows.length !== 1 || rows[0].id !== plan.machine.id || rows[0].email !== plan.machine.email || rows[0].enabled) fail('REGISTRY_DRIFT');
  const [exists] = await db`SELECT EXISTS(SELECT 1 FROM auth.users WHERE id=${plan.machine.id}::uuid OR lower(email)=${plan.machine.email}) AS present`;
  if (exists.present) fail('ACCOUNT_ALREADY_EXISTS_STOP');
  out.stage = 'OPERATOR_KEY';
  const keys = await management('/api-keys?reveal=false');
  const selected = keys.find(k => k.type === 'secret' && k.id);
  if (!selected) fail('MODERN_OPERATOR_KEY_REQUIRED');
  const revealed = await management(`/api-keys/${encodeURIComponent(selected.id)}?reveal=true`);
  if (!revealed.api_key?.startsWith('sb_secret_')) fail('MODERN_OPERATOR_KEY_REQUIRED');
  password = randomBytes(48).toString('base64url');
  const admin = createClient(base, revealed.api_key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: request } });
  revealed.api_key = '';
  out.stage = 'CREATE_AUTH_ACCOUNT';
  const created = await admin.auth.admin.createUser({ id: plan.machine.id, email: plan.machine.email, password, email_confirm: true });
  if (created.error || created.data.user?.id !== plan.machine.id) fail('AUTH_ADMIN_CREATE_FAILED_NO_RETRY');
  out.accountCreated = true;
  const [profile] = await db`SELECT EXISTS(SELECT 1 FROM public.users WHERE id=${plan.machine.id}::uuid) AS present`;
  if (profile.present) fail('UNEXPECTED_HUMAN_PROFILE');
  const denied = await auth('token?grant_type=password', { email: plan.machine.email, password });
  if (denied.ok) fail('DISABLED_LOGIN_ALLOWED');
  out.disabledLoginHttp = denied.status;
  await setEnabled(true); enabledByUs = true;
  const login = await auth('token?grant_type=password', { email: plan.machine.email, password });
  out.machineLoginHttp = login.status;
  if (!login.ok) fail('MACHINE_LOGIN_FAILED');
  const session = await login.json(); jwt = session.access_token; session.refresh_token = '';
  const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  if (session.user?.id !== plan.machine.id || claims.sub !== plan.machine.id || claims.role !== 'wb_report_storage'
    || claims.iss !== `${base}/auth/v1` || claims.aud !== 'authenticated' || !Number.isInteger(claims.exp) || !Number.isInteger(claims.iat)
    || claims.exp - claims.iat > 900 || claims.exp <= Date.now() / 1000) fail('MACHINE_CLAIMS_INVALID');
  const user = await request(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${jwt}` } });
  if (!user.ok || (await user.json()).id !== plan.machine.id) fail('MACHINE_TOKEN_VERIFICATION_FAILED');
  out.machineAuth = 'PASS'; out.scopedRole = claims.role; out.jwtLifetimeSeconds = claims.exp - claims.iat;
  // Store only after scoped Auth verification. Never persist password on developer disk.
  out.stage = 'INSTALL_VERIFIED_MACHINE_SECRETS';
  await management('/secrets', 'POST', names.map((name, i) => ({ name, value: [plan.machine.id, plan.machine.email, password][i] })));
  out.secretsInstalled = true; password = '';
  const storage = createClient(base, key, { accessToken: async () => jwt, auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: request } }).storage;
  const bucket = await storage.getBucket('assessment-reports');
  if (bucket.error || bucket.data.public || Number(bucket.data.file_size_limit) !== 5242880 || JSON.stringify(bucket.data.allowed_mime_types) !== '["application/pdf"]') fail('BUCKET_CHECK_FAILED');
  out.bucket = 'PRIVATE_PDF_ONLY_5MIB';
  const pdf = await PDFDocument.create(); pdf.addPage().drawText('WellBeing Hub - NONCLINICAL storage verification. No assessment or clinical score.');
  const bytes = await pdf.save(), path = `reports/${randomUUID()}.pdf`;
  out.fixturePath = path;
  const objects = storage.from('assessment-reports');
  const upload = await objects.upload(path, bytes, { contentType: 'application/pdf', upsert: false });
  if (upload.error) fail('SCOPED_UPLOAD_FAILED');
  out.upload = 'PASS';
  const hash = value => createHash('sha256').update(value).digest('hex');
  const read = async () => { const r = await objects.download(path); if (r.error) fail('READBACK_FAILED'); return new Uint8Array(await r.data.arrayBuffer()); };
  if (hash(await read()) !== hash(bytes)) fail('HASH_MISMATCH'); out.readbackSha256 = 'PASS';
  if (!(await objects.upload(path, bytes, { contentType: 'application/pdf', upsert: false })).error) fail('DUPLICATE_CREATE_ALLOWED');
  out.createOnly = 'PASS';
  if (!(await objects.update(path, bytes, { contentType: 'application/pdf' })).error) fail('UPDATE_ALLOWED'); out.updateDenied = 'PASS';
  await objects.remove([path]);
  if (hash(await read()) !== hash(bytes)) fail('DELETE_NOT_DENIED'); out.deleteDenied = 'PASS_OBJECT_PRESERVED';
  await setEnabled(false);
  if (!(await objects.download(path)).error) fail('REVOKED_TOKEN_READ_ALLOWED');
  out.revocation = 'PASS_EXISTING_JWT_DENIED';
  await setEnabled(true);
  if (hash(await read()) !== hash(bytes)) fail('REENABLE_READ_FAILED');
  out.crossBucket = 'NOT_TESTED_NO_APPROVED_FOREIGN_BUCKET_FIXTURE';
  out.status = 'MACHINE_AUTH_AND_SCOPED_STORAGE_PASS_CROSS_BUCKET_PENDING';
} catch (e) {
  out.status = 'BLOCKED'; out.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'PROVISIONING_FAILED_SANITIZED';
  const code = e.code ?? e.cause?.code;
  if (typeof code === 'string' && /^[A-Z_0-9]+$/.test(code)) out.errorCode = code;
  if (enabledByUs) { try { await setEnabled(false); } catch { out.registry = 'DISABLE_NOT_CONFIRMED'; } }
} finally {
  if (jwt) { try { out.logoutHttp = (await auth('logout?scope=local', undefined, jwt)).status; } catch { out.logoutHttp = 'FAILED'; } }
  jwt = ''; password = '';
  await db?.end({ timeout: 2 }); out.finishedAt = new Date().toISOString();
  await writeFile('build/edge-worker/machine-provision-result.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
}

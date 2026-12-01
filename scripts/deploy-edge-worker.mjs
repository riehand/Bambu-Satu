// Approved first deployment only. Secrets stay in memory and hosted Edge Secrets.
import nextEnv from '@next/env';
import postgres from 'postgres';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, createHash } from 'node:crypto';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = 'bofoowyzlnfhwcstlmgp', slug = 'wellbeing-pdf-worker';
const pat = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const result = { project: ref, slug, startedAt: new Date().toISOString(), machine: 'NOT_CHANGED', deployed: false };
let db;
const api = async (path, init = {}) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, { ...init,
    headers: { Authorization: `Bearer ${pat}`, ...init.headers }, redirect: 'error', signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw Error(`MANAGEMENT_HTTP_${r.status}`);
  const text = await r.text(); return text ? JSON.parse(text) : null;
};
try {
  if (process.argv[2] !== '--approved-free-worker' || !pat) throw Error('APPROVAL_REQUIRED');
  result.stage = 'PREFLIGHT';
  const project = await api('');
  if ((project.id ?? project.ref) !== ref || project.status !== 'ACTIVE_HEALTHY') throw Error('TARGET');
  if ((await api('/functions')).some(f => f.slug === slug)) throw Error('WORKER_EXISTS_CHECK_STATUS_NO_REDEPLOY');
  const names = (await api('/secrets')).map(s => s.name);
  for (const name of ['WELLBEING_STORAGE_WORKER_SUB', 'WELLBEING_STORAGE_WORKER_EMAIL', 'WELLBEING_STORAGE_WORKER_PASSWORD', 'WELLBEING_AUTH_PUBLISHABLE_KEY'])
    if (!names.includes(name)) throw Error('MISSING_EXISTING_SECRET');
  const required = ['WELLBEING_EDGE_WORKER_DATABASE_URL', 'WELLBEING_PDF_SIGNING_KEY', 'WELLBEING_PDF_WORKER_TOKEN', 'WELLBEING_PDF_VERIFICATION_ENABLED'];
  if (required.some(name => names.includes(name))) throw Error('WORKER_CONFIG_ALREADY_EXISTS_STOP');
  const privateConfig = JSON.parse(await readFile(process.env.WB_RESTRICTED_CREDENTIAL_FILE, 'utf8'));
  if (privateConfig.projectRef !== ref || privateConfig.host !== 'aws-0-ap-south-1.pooler.supabase.com' || Number(privateConfig.port) !== 5432) throw Error('PRIVATE_CONFIG_TARGET');
  const url = new URL(process.env.DIRECT_URL);
  if (decodeURIComponent(url.username) !== `postgres.${ref}` || url.hostname !== privateConfig.host || url.port !== '5432' || url.pathname !== '/postgres') throw Error('OPERATOR_TARGET');
  db = postgres({ host: url.hostname, port: 5432, username: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: 'postgres',
    ssl: { rejectUnauthorized: true, ca: await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8') }, prepare: false, max: 1, connect_timeout: 30,
    onnotice() {}, connection: { statement_timeout: 10000, lock_timeout: 3000, application_name: 'wellbeing-worker-deployment' } });
  const [machine] = await db`SELECT enabled FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com'`;
  if (!machine || machine.enabled) throw Error('MACHINE_MUST_BE_DISABLED');
  result.machine = 'DISABLED';
  // Existing PDF attestation key transfers directly to hosted secrets, never to disk/logs.
  const [key] = await db`SELECT encode(secret,'hex') AS value FROM wb_pdf.keys WHERE kid='hosted-v1' AND active`;
  if (!key || !/^[a-f0-9]{64}$/.test(key.value)) throw Error('SIGNING_KEY_INVALID');
  const restricted = new URL(`postgresql://wb_pdf_worker.${ref}@${privateConfig.host}:5432/postgres`);
  restricted.password = privateConfig.credentials.wb_pdf_worker;
  const requestToken = randomBytes(32).toString('hex');
  result.stage = 'CONFIGURE_WORKER_SECRETS';
  await api('/secrets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(required.map((name, i) => ({ name,
    value: [restricted.toString(), key.value, requestToken, 'true'][i] }))) });
  key.value = ''; privateConfig.credentials.wb_pdf_worker = ''; restricted.password = '';
  result.secretsConfigured = true;
  const bundle = await readFile('build/edge-worker/index.js');
  if (bundle.length > 4500000) throw Error('BUNDLE_SIZE');
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: slug, entrypoint_path: 'index.js', verify_jwt: false }));
  form.append('file', new Blob([bundle], { type: 'application/javascript' }), 'index.js');
  result.stage = 'DEPLOY_WORKER';
  const deployed = await api(`/functions/deploy?slug=${slug}`, { method: 'POST', body: form });
  result.deployed = true; result.functionStatus = deployed.status; result.version = deployed.version;
  result.bundleSha256 = createHash('sha256').update(bundle).digest('hex');
  const call = async token => fetch(`https://${ref}.supabase.co/functions/v1/${slug}/verify-database`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: '{}', redirect: 'error', signal: AbortSignal.timeout(45000) });
  result.stage = 'AUTH_BOUNDARY';
  result.missingAuthHttp = (await call()).status;
  result.invalidAuthHttp = (await call('0'.repeat(64))).status;
  if (result.missingAuthHttp !== 401 || result.invalidAuthHttp !== 401) throw Error('AUTH_BOUNDARY_FAILED');
  result.stage = 'EDGE_RESTRICTED_DATABASE';
  const checked = await call(requestToken); result.databaseHttp = checked.status;
  const body = await checked.json();
  result.database = { role: body.restrictedRole, tls: body.tls, effectivePrivileges: body.effectivePrivileges,
    error: body.error === 'DATABASE_VERIFICATION_FAILED' ? body.error : undefined,
    code: typeof body.code === 'string' && /^[A-Z_0-9]{1,60}$/.test(body.code) ? body.code : undefined };
  if (checked.status !== 200) throw Error('EDGE_DATABASE_FAILED_STOP');
  result.status = 'DEPLOYED_AUTH_AND_DATABASE_PASS_STORAGE_PENDING';
} catch (e) {
  result.status = 'BLOCKED'; result.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'SANITIZED_DEPLOYMENT_FAILURE';
  const code = e.code ?? e.cause?.code;
  if (typeof code === 'string' && /^[A-Z_0-9]+$/.test(code)) result.code = code;
} finally {
  if (db) {
    try {
      const rows = await db`UPDATE wb_machine.identities SET enabled=false WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com' RETURNING enabled`;
      result.machine = rows.length === 1 && rows[0].enabled === false ? 'DISABLED_VERIFIED' : 'UNKNOWN';
    } catch { result.machine = 'DISABLED_NOT_RECONFIRMED'; }
  }
  await db?.end({ timeout: 2 });
  result.finishedAt = new Date().toISOString();
  await writeFile('build/edge-worker/deployment-result.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}

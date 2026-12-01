// Approved worker-only deployment and controlled nonclinical Storage acceptance.
import nextEnv from '@next/env';
import postgres from 'postgres';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = 'bofoowyzlnfhwcstlmgp', slug = 'wellbeing-pdf-worker';
const pat = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const result = { startedAt: new Date().toISOString(), fixture: randomUUID(), steps: [], machine: 'UNKNOWN' };
let db, configured = false;
const api = async (path, init = {}) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, { ...init,
    headers: { Authorization: `Bearer ${pat}`, ...init.headers }, redirect: 'error', signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw Error(`MANAGEMENT_${r.status}`);
  const text = await r.text(); return text ? JSON.parse(text) : null;
};
const setSecrets = values => api('/secrets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.entries(values).map(([name, value]) => ({ name, value }))) });
async function enabled(value) {
  const rows = await db`UPDATE wb_machine.identities SET enabled=${value} WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com' RETURNING enabled`;
  if (rows.length !== 1 || rows[0].enabled !== value) throw Error('MACHINE_STATE_NOT_CONFIRMED');
  result.machine = value ? 'ENABLED' : 'DISABLED_VERIFIED';
}
try {
  if (process.argv[2] !== '--approved-worker-redeploy-and-storage' || !pat) throw Error('EXPLICIT_REDEPLOY_APPROVAL_REQUIRED');
  const previous = JSON.parse(await readFile('build/edge-worker/deployment-result.json', 'utf8'));
  if (previous.databaseHttp !== 200 || previous.missingAuthHttp !== 401 || previous.invalidAuthHttp !== 401) throw Error('INITIAL_ACCEPTANCE_REQUIRED');
  const functionInfo = (await api('/functions')).find(f => f.slug === slug);
  if (functionInfo?.version !== 1 || functionInfo.status !== 'ACTIVE') throw Error('FUNCTION_DRIFT');
  const url = new URL(process.env.DIRECT_URL);
  if (decodeURIComponent(url.username) !== `postgres.${ref}` || url.hostname !== 'aws-0-ap-south-1.pooler.supabase.com' || url.port !== '5432') throw Error('OPERATOR_TARGET');
  db = postgres({ host: url.hostname, port: 5432, username: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: 'postgres',
    ssl: { rejectUnauthorized: true, ca: await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8') }, prepare: false, max: 1, connect_timeout: 30,
    onnotice() {}, connection: { statement_timeout: 10000, lock_timeout: 3000, application_name: 'wellbeing-storage-acceptance' } });
  const [machine] = await db`SELECT enabled FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid`;
  if (!machine || machine.enabled) throw Error('MACHINE_NOT_DISABLED');
  // The owner approved this dedicated nonclinical control. Never access Flutter buckets.
  const [control] = await db`SELECT EXISTS(SELECT 1 FROM storage.buckets WHERE id='wellbeing-worker-isolation-test' AND NOT public AND file_size_limit=5242880 AND allowed_mime_types=ARRAY['application/pdf']::text[]) AS bucket,
    EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='wellbeing-worker-isolation-test' AND name='reports/0d2b3cd3-c61a-4a92-852d-7b735f1b319b.pdf') AS fixture`;
  if (!control.bucket || !control.fixture) throw Error('CONTROL_FIXTURE_NOT_CONFIRMED');
  result.crossBucket = 'CONTROL_CONFIRMED_TEST_PENDING';
  const requestToken = randomBytes(32).toString('hex');
  // Dedicated operator acceptance token, never accepted by generate/download routes.
  await setSecrets({ WELLBEING_PDF_VERIFICATION_TOKEN: requestToken, WELLBEING_PDF_VERIFICATION_ENABLED: 'true',
    WELLBEING_PDF_VERIFICATION_FIXTURE: result.fixture, WELLBEING_PDF_VERIFICATION_CROSS_BUCKET: 'true' });
  configured = true;
  const bundle = await readFile('build/edge-worker/index.js');
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: slug, entrypoint_path: 'index.js', verify_jwt: false }));
  form.append('file', new Blob([bundle], { type: 'application/javascript' }), 'index.js');
  const deployed = await api(`/functions/deploy?slug=${slug}`, { method: 'POST', body: form });
  result.version = deployed.version; result.bundleSha256 = createHash('sha256').update(bundle).digest('hex');
  const call = (path, token = requestToken) => fetch(`https://${ref}.supabase.co/functions/v1/${slug}/${path}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: '{}', redirect: 'error', signal: AbortSignal.timeout(90000) });
  result.missingAuthHttp = (await call('verify-storage', '')).status;
  result.invalidAuthHttp = (await call('verify-storage', '0'.repeat(64))).status;
  result.verificationTokenCannotGenerateHttp = (await call('generate')).status;
  if (result.missingAuthHttp !== 401 || result.invalidAuthHttp !== 401 || result.verificationTokenCannotGenerateHttp !== 401) throw Error('AUTH_BOUNDARY_FAILED');
  const check = await call('verify-database');
  if (check.status !== 200) throw Error('DATABASE_RECHECK_FAILED');
  await enabled(true);
  const response = await call('verify-storage');
  if (response.status !== 200 || !response.body) throw Error('VERIFICATION_ENDPOINT_FAILED');
  const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    pending += decoder.decode(value, { stream: true });
    let index;
    while ((index = pending.indexOf('\n')) >= 0) {
      const event = JSON.parse(pending.slice(0, index)); pending = pending.slice(index + 1);
      if (!/^[A-Z_0-9]{1,70}$/.test(event.step)) throw Error('UNEXPECTED_EVENT');
      result.steps.push(event.step);
      console.log(JSON.stringify({ step: event.step }));
      if (event.step === 'READY_FOR_REVOCATION') {
        await enabled(false);
        const [object] = await db`SELECT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='assessment-reports' AND name=${`reports/${result.fixture}.pdf`}) AS present`;
        if (!object.present) throw Error('REVOCATION_FIXTURE_MISSING');
        result.fixturePreservedAtRevocation = true;
      }
    }
  }
  if (result.steps.includes('FAILED') || !result.steps.includes('STORAGE_VERIFICATION_COMPLETE_LOGOUT_PASS') || !result.steps.includes('EXISTING_JWT_READ_REVOKED')) throw Error('STORAGE_ACCEPTANCE_FAILED_STOP');
  if (!result.steps.includes('CROSS_BUCKET_EXISTING_CONTROL_READ_DENIED') || !result.steps.includes('CROSS_BUCKET_CREATE_DENIED_403')) throw Error('CROSS_BUCKET_ACCEPTANCE_INCOMPLETE');
  result.crossBucket = 'PASS';
  result.status = 'STORAGE_ACCEPTANCE_PASS';
} catch (e) {
  result.status = 'BLOCKED'; result.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'SANITIZED_VERIFICATION_ERROR';
  if (typeof e.code === 'string' && /^[A-Z_0-9]+$/.test(e.code)) result.code = e.code;
} finally {
  if (db) { try { await enabled(false); } catch { result.machine = 'DISABLED_NOT_RECONFIRMED'; } }
  if (configured) { try { await setSecrets({ WELLBEING_PDF_VERIFICATION_ENABLED: 'false' }); result.verificationDisabled = true; } catch { result.verificationDisabled = false; } }
  await db?.end({ timeout: 2 }); result.finishedAt = new Date().toISOString();
  await writeFile('build/edge-worker/storage-hosted-result.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}

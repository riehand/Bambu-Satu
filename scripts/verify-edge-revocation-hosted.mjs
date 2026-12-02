// Prepared, not authorized to deploy until the owner approves this exact worker-only probe.
import nextEnv from '@next/env';
import postgres from 'postgres';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, createHash } from 'node:crypto';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const ref = 'bofoowyzlnfhwcstlmgp', slug = 'wellbeing-pdf-worker';
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const out = { startedAt: new Date().toISOString(), events: [] }; let db, configured = false, touched = false;
async function api(path, init = {}) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers }, redirect: 'error', signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw Error(`MANAGEMENT_${r.status}`);
  const text = await r.text(); return text ? JSON.parse(text) : null;
}
const secrets = values => api('/secrets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.entries(values).map(([name, value]) => ({ name, value }))) });
async function setEnabled(value) {
  const result = await db.begin(async tx => {
    const rows = await tx`UPDATE wb_machine.identities SET enabled=${value} WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com' RETURNING enabled`;
    if (rows.length !== 1 || rows[0].enabled !== value) throw Error('REGISTRY_UPDATE_NOT_CONFIRMED');
    return await tx`SELECT clock_timestamp() AS observed_at`;
  });
  const [state] = await db`SELECT enabled,clock_timestamp() AS observed_at FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid`;
  if (state.enabled !== value) throw Error('REGISTRY_COMMIT_NOT_CONFIRMED');
  const field = value ? 'enable' : (out.disable ? 'finalDisable' : 'disable');
  out[field] = { beforeCommit: result[0].observed_at, afterCommit: state.observed_at, enabled: state.enabled };
}
try {
  if (process.argv[2] !== '--approved-worker-revocation-redeploy' || !token) throw Error('EXPLICIT_DEPLOY_APPROVAL_REQUIRED');
  const worker = (await api('/functions')).find(f => f.slug === slug);
  // Pin the read-only verified current v7 artifact; never silently overwrite a later revision.
  if (worker?.version !== 7 || worker.status !== 'ACTIVE' || worker.updated_at !== 1796029051265) throw Error('WORKER_DRIFT');
  const bodyCheck = await fetch(`https://api.supabase.com/v1/projects/${ref}/functions/${slug}/body`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!bodyCheck.ok || createHash('sha256').update(Buffer.from(await bodyCheck.arrayBuffer())).digest('hex') !== 'e1e91f831bfc4fe7378c2da775e4256fa655518896404161a7fe98bee2195c67') throw Error('WORKER_ARTIFACT_DRIFT');
  const url = new URL(process.env.DIRECT_URL);
  if (url.hostname !== 'aws-0-ap-south-1.pooler.supabase.com' || url.port !== '5432' || decodeURIComponent(url.username) !== `postgres.${ref}`) throw Error('TARGET');
  db = postgres({ host: url.hostname, port: 5432, database: 'postgres', username: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    ssl: { rejectUnauthorized: true, ca: await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8') }, max: 1, prepare: false, connect_timeout: 30, onnotice() {}, connection: { statement_timeout: 10000, lock_timeout: 3000 } });
  const [state] = await db`SELECT enabled FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid`;
  if (!state || state.enabled) throw Error('MACHINE_NOT_DISABLED');
  const [fixture] = await db`SELECT count(*)::integer AS count FROM storage.objects WHERE bucket_id='assessment-reports' AND name='reports/d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf'`;
  if (fixture.count !== 1) throw Error('FIXTURE_MISSING');
  const bearer = randomBytes(32).toString('hex');
  await secrets({ WELLBEING_PDF_VERIFICATION_ENABLED: 'true', WELLBEING_PDF_VERIFICATION_TOKEN: bearer }); configured = true;
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: slug, entrypoint_path: 'index.js', verify_jwt: false }));
  form.append('file', new Blob([await readFile('build/edge-worker/index.js')], { type: 'application/javascript' }), 'index.js');
  const deployed = await api(`/functions/deploy?slug=${slug}`, { method: 'POST', body: form }); out.version = deployed.version;
  const call = access => fetch(`https://${ref}.supabase.co/functions/v1/${slug}/verify-revocation`, { method: 'POST', headers: access ? { Authorization: `Bearer ${access}` } : {}, redirect: 'error', signal: AbortSignal.timeout(90000) });
  if ((await call()).status !== 401 || (await call('0'.repeat(64))).status !== 401) throw Error('AUTH_BOUNDARY_FAILED');
  touched = true; await setEnabled(true);
  const response = await call(bearer); if (!response.ok || !response.body) throw Error('PROBE_REQUEST_FAILED');
  const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    pending += decoder.decode(value, { stream: true });
    let index;
    while ((index = pending.indexOf('\n')) >= 0) {
      const event = JSON.parse(pending.slice(0, index)); pending = pending.slice(index + 1);
      out.events.push({ ...event, receivedAt: new Date().toISOString() });
      if (event.step === 'READY_FOR_REVOCATION') await setEnabled(false);
    }
  }
  const [fixtureAfter] = await db`SELECT count(*)::integer AS count FROM storage.objects WHERE bucket_id='assessment-reports' AND name='reports/d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf'`;
  out.fixtureStillExists = fixtureAfter.count === 1;
  const denialEvent = out.events.find(e => e.step === 'READ' && e.attempt > 0 && e.http !== 200);
  const committedAt = out.disable?.afterCommit ? Date.parse(out.disable.afterCommit) : NaN;
  const deniedAt = denialEvent?.at ? Date.parse(denialEvent.at) : NaN;
  const correlated = Boolean(
    denialEvent &&
    [400, 403].includes(denialEvent.http) &&
    denialEvent.jwtUnexpired === true &&
    denialEvent.hasCacheNonce === true &&
    denialEvent['cf-cache-status'] !== 'HIT' &&
    out.fixtureStillExists &&
    Number.isFinite(committedAt) && Number.isFinite(deniedAt) && deniedAt >= committedAt &&
    out.events.some(e => e.step === 'PROBE_COMPLETE_LOGOUT_PASS')
  );
  // Do not turn an arbitrary 404 or timeout into a PASS. Correlate HTTP, cache, object existence, JWT, and commit evidence.
  out.status = correlated ? 'REVOCATION_CORRELATED_PASS' : 'EVIDENCE_READY_REVIEW_AUTHORIZATION_DENIAL';
} catch(e) { out.status = 'BLOCKED'; out.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'SANITIZED_ERROR'; }
finally {
  if (touched) { try { await setEnabled(false); out.finalMachine = 'DISABLED_VERIFIED'; } catch { out.finalMachine = 'UNKNOWN'; } }
  if (configured) { try { await secrets({ WELLBEING_PDF_VERIFICATION_ENABLED: 'false' }); out.verificationDisabled = true; } catch { out.verificationDisabled = false; } }
  await db?.end({ timeout: 2 });
  await writeFile('build/edge-worker/revocation-only-result.json', JSON.stringify(out,null,2));
  console.log(JSON.stringify(out));
}

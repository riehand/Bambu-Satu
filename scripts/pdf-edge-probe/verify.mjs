// Auth credentials are read from an operator-selected private file, never logged.
// This creates only an Auth session; no SQL, Storage or clinical data operations.
import { readFile, writeFile } from 'node:fs/promises';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const base = 'https://bofoowyzlnfhwcstlmgp.supabase.co';
const endpoint = `${base}/functions/v1/wellbeing-pdf-probe`;
const results = { testedAt: new Date().toISOString(), checks: [] };
let accessToken;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const request = (url, options) => fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(145000) });
try {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== base || !key?.startsWith('sb_publishable_')) throw Error('CONFIG');
  for (const [label, token] of [['missing-token', null], ['invalid-token', 'invalid']]) {
    const r = await request(endpoint, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} });
    results.checks.push({ label, status: r.status }); await r.body?.cancel();
  }
  const account = JSON.parse(await readFile(process.env.WB_PROBE_ACCOUNT_FILE, 'utf8'));
  const auth = await request(`${base}/auth/v1/token?grant_type=password`, { method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: account.password }) });
  account.password = '';
  if (!auth.ok) throw Error(`AUTH_HTTP_${auth.status}`);
  const session = await auth.json(); accessToken = session.access_token;
  session.refresh_token = ''; session.access_token = '';
  if (session.user?.id !== '1759f4fb-553d-482b-bbbc-dbefb180731a') throw Error('ACCOUNT_MISMATCH');
  for (const pages of [2, 2, 2, 8, 2]) {
    const start = performance.now();
    const r = await request(`${endpoint}?pages=${pages}`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
    const payload = await r.json().catch(() => ({}));
    results.checks.push({ label: `valid-${pages}-pages`, status: r.status, roundtripMs: Math.round(performance.now() - start),
      executionId: r.headers.get('x-deno-execution-id'),
      ...(r.ok ? { metrics: payload } : { error: ['WORKER_LIMIT', 'WORKER_ERROR', 'BOOT_ERROR'].includes(payload.code) ? payload.code : 'PROBE_FAILED' }) });
    if (!r.ok) break;
  }
} catch (e) { results.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'PROBE_VERIFY_FAILED'; }
finally {
  if (accessToken) {
    const logout = await request(`${base}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${accessToken}` } }).catch(() => null);
    results.logoutStatus = logout?.status ?? null; accessToken = '';
  }
  await writeFile('build/pdf-edge-probe/hosted-results.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
}

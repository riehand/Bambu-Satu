// Verify only an existing approved test user's Auth session; no profile mutation.
import { readFile, writeFile } from 'node:fs/promises';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const url = 'https://bofoowyzlnfhwcstlmgp.supabase.co';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const result = {}; let token;
async function call(path, body) {
  return fetch(`${url}/auth/v1/${path}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
}
try {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== url || !key?.startsWith('sb_publishable_')) throw Error();
  const account = JSON.parse(await readFile(process.env.WB_PROBE_ACCOUNT_FILE, 'utf8'));
  const login = await call('token?grant_type=password', { email: account.email, password: account.password });
  account.password = ''; result.login = login.status;
  if (!login.ok) throw Error();
  const first = await login.json(); token = first.access_token;
  if (first.user?.id !== '1759f4fb-553d-482b-bbbc-dbefb180731a') throw Error();
  const refresh = await call('token?grant_type=refresh_token', { refresh_token: first.refresh_token });
  first.refresh_token = ''; result.refresh = refresh.status;
  if (!refresh.ok) throw Error();
  const second = await refresh.json(); token = second.access_token; second.refresh_token = '';
  const decode = value => JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString());
  const a = decode(first.access_token), b = decode(token);
  result.sameSubject = a.sub === b.sub;
  result.ordinaryRolePreserved = a.role === 'authenticated' && b.role === 'authenticated';
} catch { result.error = 'HUMAN_AUTH_CHECK_INCOMPLETE'; }
finally {
  if (token) result.logout = (await call('logout?scope=local').catch(() => null))?.status ?? null;
  token = '';
  await writeFile('build/edge-worker/human-auth-results.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}

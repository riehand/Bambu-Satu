// Inspect Auth Admin provisioning availability; never print or store key material.
import { writeFile } from 'node:fs/promises';
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const root = 'https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp';
const result = { checkedAt: new Date().toISOString(), accountCreated: false, secretsInstalled: false };
try {
  const get = path => fetch(root + path, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  const response = await get('/api-keys?reveal=false'); result.keyMetadataHttp = response.status;
  if (!response.ok) throw Error('AUTH_ADMIN_ACCESS_BLOCKED');
  const keys = await response.json();
  const secret = keys.find(k => k.type === 'secret' && k.id);
  if (!secret) throw Error('NO_MODERN_OPERATOR_SECRET_AVAILABLE');
  const reveal = await get(`/api-keys/${encodeURIComponent(secret.id)}?reveal=true`);
  result.operatorSecretReadHttp = reveal.status;
  if (!reveal.ok) throw Error('AUTH_ADMIN_SECRET_ACCESS_BLOCKED');
  const value = await reveal.json();
  if (!value.api_key?.startsWith('sb_secret_')) throw Error('MODERN_OPERATOR_SECRET_REQUIRED');
  value.api_key = '';
  result.status = 'OPERATOR_AUTH_ADMIN_KEY_AVAILABLE_IN_MEMORY_ONLY';
} catch (e) { result.status = /^[A-Z_]+$/.test(e.message) ? e.message : 'PROVISION_ACCESS_UNAVAILABLE'; }
await writeFile('build/edge-worker/provision-access-result.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));

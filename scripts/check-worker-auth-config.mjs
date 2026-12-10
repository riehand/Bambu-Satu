// Read-only Management API check. Never print/save the full Auth configuration.
import { mkdir, writeFile } from 'node:fs/promises';
const ref = 'bofoowyzlnfhwcstlmgp';
const token = process.env.SUPABASE_ACCESS_TOKEN;
delete process.env.SUPABASE_ACCESS_TOKEN;
const evidence = { project: ref, checkedAt: new Date().toISOString(), mutation: false };
try {
  if (!token) throw Error('TOKEN_UNAVAILABLE');
  const headers = { Authorization: `Bearer ${token}` };
  const get = path => fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    headers, redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  const identity = await get('');
  evidence.identityHttp = identity.status;
  if (!identity.ok) throw Error('TARGET_UNVERIFIED');
  const project = await identity.json();
  if ((project.id ?? project.ref) !== ref || project.status !== 'ACTIVE_HEALTHY') throw Error('TARGET_UNVERIFIED');
  evidence.identityVerified = true;
  const response = await get('/config/auth'); evidence.authConfigHttp = response.status;
  if (!response.ok) throw Error('AUTH_CONFIG_ACCESS_BLOCKED');
  const config = await response.json();
  const enabled = config.hook_custom_access_token_enabled;
  const uri = config.hook_custom_access_token_uri;
  if (typeof enabled !== 'boolean' || (uri !== null && typeof uri !== 'string')) throw Error('AUTH_CONFIG_SHAPE_CHANGED');
  evidence.hook = { enabled, uri };
  evidence.status = enabled ? 'BLOCKED_EXISTING_HOOK_DO_NOT_OVERWRITE' : 'READY_FOR_ACTIVATION_REVIEW';
} catch (e) { evidence.status = /^[A-Z_]+$/.test(e.message) ? e.message : 'AUTH_CONFIG_CHECK_FAILED'; }
await mkdir('build/edge-worker', { recursive: true });
await writeFile('build/edge-worker/auth-config-preflight.json', JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence));

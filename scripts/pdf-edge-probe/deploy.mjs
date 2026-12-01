// Explicit operator action only. Token is supplied privately in the process env.
// Does not load .env, query SQL, change secrets or overwrite an existing function.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const ref = 'bofoowyzlnfhwcstlmgp';
const slug = 'wellbeing-pdf-probe';
const token = process.env.SUPABASE_ACCESS_TOKEN;
delete process.env.SUPABASE_ACCESS_TOKEN;
async function api(path, init = {}) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    ...init, redirect: 'error', signal: AbortSignal.timeout(90000),
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
  });
  if (!r.ok) throw Error(`MANAGEMENT_HTTP_${r.status}`);
  const body = await r.text(); return body ? JSON.parse(body) : null;
}
try {
  if (process.argv[2] !== '--approved-free-probe' || !token) throw Error('APPROVAL_AND_TOKEN_REQUIRED');
  const project = await api('');
  if ((project.id ?? project.ref) !== ref || project.status !== 'ACTIVE_HEALTHY') throw Error('TARGET');
  const functions = await api('/functions');
  if (functions.some(f => f.slug === slug)) throw Error('ALREADY_EXISTS_CHECK_STATUS_NO_RETRY');
  const bundle = await readFile('build/pdf-edge-probe/index.js');
  if (bundle.length > 5_000_000) throw Error('BUNDLE_SIZE');
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: slug, entrypoint_path: 'index.js', verify_jwt: false }));
  form.append('file', new Blob([bundle], { type: 'application/javascript' }), 'index.js');
  const deployed = await api(`/functions/deploy?slug=${slug}`, { method: 'POST', body: form });
  const evidence = { project: ref, slug: deployed.slug, status: deployed.status,
    version: deployed.version, bundleSha256: createHash('sha256').update(bundle).digest('hex'),
    deployedAt: new Date().toISOString() };
  await writeFile('build/pdf-edge-probe/deployment.json', JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence));
} catch (e) {
  console.error(/^[A-Z_0-9]+$/.test(e.message) ? e.message : 'PROBE_DEPLOY_FAILED_CHECK_STATUS_BEFORE_RETRY');
  process.exitCode = 1;
}

// Read-only deployment metadata/source fingerprints; no secrets or logs.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
try {
  const r = await fetch('https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp/functions', {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  const out = { http: r.status };
  if (r.ok) {
    const f = (await r.json()).find(f => f.slug === 'wellbeing-pdf-worker');
    out.worker = f ? { slug: f.slug, version: f.version, status: f.status, updatedAt: f.updated_at, verifyJwt: f.verify_jwt } : null;
  }
  const body = await fetch('https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp/functions/wellbeing-pdf-worker/body', {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(20000) });
  out.bodyHttp = body.status; out.bodyType = body.headers.get('content-type');
  if (body.ok && out.bodyType?.includes('multipart/form-data')) {
    out.files = [];
    for (const [name, value] of (await body.formData()).entries()) {
      const bytes = typeof value === 'string' ? Buffer.from(value) : Buffer.from(await value.arrayBuffer());
      out.files.push({ name, file: typeof value === 'string' ? undefined : value.name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
  } else if (body.ok) {
    const bytes = Buffer.from(await body.arrayBuffer());
    out.bodyBytes = bytes.length; out.bodySha256 = createHash('sha256').update(bytes).digest('hex');
    await writeFile('build/edge-worker/hosted-body.bin', bytes);
  }
  await writeFile('build/edge-worker/worker-current-metadata.json', JSON.stringify(out,null,2));
  console.log(JSON.stringify(out));
} catch { console.log(JSON.stringify({ error: 'METADATA_UNAVAILABLE' })); }

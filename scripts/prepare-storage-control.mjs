// Approved private nonclinical control fixture, using operator Auth/Storage API only.
import { createClient } from '@supabase/supabase-js';
import { PDFDocument } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
const ref = 'bofoowyzlnfhwcstlmgp', bucket = 'wellbeing-worker-isolation-test';
const path = 'reports/0d2b3cd3-c61a-4a92-852d-7b735f1b319b.pdf';
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const result = { at: new Date().toISOString(), project: ref, bucket, path, runtimeCredentialChanged: false };
async function api(route) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${route}`, {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error(`MANAGEMENT_${r.status}`);
  return r.json();
}
try {
  if (process.argv[2] !== '--approved-control-bucket' || !token) throw Error('APPROVAL_REQUIRED');
  const project = await api(''); if ((project.id ?? project.ref) !== ref) throw Error('TARGET');
  const worker = (await api('/functions')).find(f => f.slug === 'wellbeing-pdf-worker');
  result.worker = { version: worker?.version, status: worker?.status };
  const key = (await api('/api-keys?reveal=false')).find(k => k.type === 'secret' && k.id);
  if (!key) throw Error('OPERATOR_KEY_MISSING');
  const revealed = await api(`/api-keys/${encodeURIComponent(key.id)}?reveal=true`);
  if (!revealed.api_key?.startsWith('sb_secret_')) throw Error('MODERN_OPERATOR_KEY_REQUIRED');
  const admin = createClient(`https://${ref}.supabase.co`, revealed.api_key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (url, init) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) }) } });
  revealed.api_key = '';
  let existing = await admin.storage.getBucket(bucket);
  if (existing.error) {
    const code = Number(existing.error.statusCode ?? existing.error.status);
    if (code !== 404 && !/not found/i.test(existing.error.message)) throw Error('BUCKET_LOOKUP_FAILED');
    const created = await admin.storage.createBucket(bucket, { public: false, fileSizeLimit: 5242880, allowedMimeTypes: ['application/pdf'] });
    if (created.error) throw Error('BUCKET_CREATE_FAILED_CHECK_BEFORE_RETRY');
    result.created = true;
    existing = await admin.storage.getBucket(bucket);
  }
  if (existing.error || existing.data.public || Number(existing.data.file_size_limit) !== 5242880 || JSON.stringify(existing.data.allowed_mime_types) !== '["application/pdf"]') throw Error('BUCKET_CONFIG_MISMATCH');
  result.privatePdf5MiB = true;
  const objects = admin.storage.from(bucket);
  let fixture = await objects.download(path);
  if (fixture.error) {
    if (!/not found|does not exist/i.test(fixture.error.message) && Number(fixture.error.statusCode ?? fixture.error.status) !== 404) throw Error('FIXTURE_LOOKUP_FAILED');
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText('NONCLINICAL WellBeing Hub isolation control. No patient or assessment data.');
    const bytes = await pdf.save();
    const uploaded = await objects.upload(path, bytes, { contentType: 'application/pdf', upsert: false });
    if (uploaded.error) throw Error('FIXTURE_UPLOAD_FAILED_CHECK_BEFORE_RETRY');
    result.fixtureCreated = true;
    fixture = await objects.download(path);
    if (fixture.error || createHash('sha256').update(new Uint8Array(await fixture.data.arrayBuffer())).digest('hex') !== createHash('sha256').update(bytes).digest('hex')) throw Error('FIXTURE_READBACK_FAILED');
  }
  if (fixture.error) throw Error('FIXTURE_NOT_CONFIRMED');
  result.fixtureExists = true;
  result.status = 'CONTROL_READY_NO_WORKER_ACCEPTANCE_RUN';
} catch (e) { result.status = 'BLOCKED'; result.error = /^[A-Z_0-9]+$/.test(e.message) ? e.message : 'CONTROL_SETUP_FAILED_SANITIZED'; }
await writeFile('build/edge-worker/storage-control.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));

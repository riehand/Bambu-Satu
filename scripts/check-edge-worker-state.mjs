// Recovery read-only metadata after a failed operator pooler connection.
import { writeFile } from 'node:fs/promises';
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const root = 'https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp';
const out = { checkedAt: new Date().toISOString() };
try {
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const response = await fetch(root + '/database/query', { method: 'POST', headers,
    body: JSON.stringify({ query: "BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SELECT enabled FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com'; ROLLBACK;", read_only: true }),
    redirect: 'error', signal: AbortSignal.timeout(15000) });
  out.metadataHttp = response.status;
  if (response.ok) {
    const rows = await response.json();
    out.machine = Array.isArray(rows) && rows.length === 1 && rows[0].enabled === false ? 'DISABLED_VERIFIED' : 'UNKNOWN';
  }
  const functions = await fetch(root + '/functions', { headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (functions.ok) {
    const worker = (await functions.json()).find(f => f.slug === 'wellbeing-pdf-worker');
    out.worker = { version: worker?.version, status: worker?.status };
  }
} catch { out.error = 'METADATA_CHECK_UNAVAILABLE'; }
await writeFile('build/edge-worker/recovery-state.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));

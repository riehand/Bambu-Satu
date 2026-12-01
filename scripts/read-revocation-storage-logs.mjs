// Only aggregate HTTP statuses for the known nonclinical fixture and acceptance window.
import { writeFile } from 'node:fs/promises';
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const sql = "select response.status_code as status, count(*) as requests from storage_logs cross join unnest(metadata) as metadata cross join unnest(metadata.request) as request cross join unnest(metadata.response) as response where request.path like '%d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf%' group by response.status_code limit 10";
const params = new URLSearchParams({ sql, iso_timestamp_start: '2026-11-28T15:28:59Z', iso_timestamp_end: '2026-11-28T15:29:53Z' });
const out = {};
try {
  const r = await fetch(`https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp/analytics/endpoints/logs?${params}`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(20000) });
  out.http = r.status;
  if (r.ok) {
    const body = await r.json(); out.queryError = Boolean(body.error);
    const rows = body.result ?? body.data;
    if (Array.isArray(rows)) out.counts = rows.map(row => ({ status: Number(row.status), requests: Number(row.requests) }));
  }
} catch { out.error = 'LOG_ACCESS_UNAVAILABLE'; }
await writeFile('build/edge-worker/revocation-log-status.json', JSON.stringify(out,null,2));
console.log(JSON.stringify(out));

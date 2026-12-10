// Read only runtime metrics for the exact execution IDs recorded by the probe.
import { readFile, writeFile } from 'node:fs/promises';
const token = process.env.SUPABASE_ACCESS_TOKEN;
delete process.env.SUPABASE_ACCESS_TOKEN;
const evidence = JSON.parse(await readFile('build/pdf-edge-probe/hosted-results.json', 'utf8'));
const ids = [...new Set(evidence.checks.map(c => c.executionId).filter(Boolean))];
if (!token || !ids.length || ids.some(id => !/^[a-f0-9-]{36}$/.test(id))) throw Error('METRICS_INPUT');
const sql = `select timestamp, log_attributes['execution_id'] as execution_id,
log_attributes['reason'] as reason, log_attributes['cpu_time_used'] as cpu_time_used,
log_attributes['memory_used'] as memory_used,
log_attributes['memory_used.total'] as memory_total,
log_attributes['memory_used.heap'] as memory_heap,
log_attributes['memory_used.external'] as memory_external
from logs where source='function_logs' and log_attributes['execution_id'] in (${ids.map(id => `'${id}'`).join(',')}) limit 30`;
const params = new URLSearchParams({ sql, iso_timestamp_start: evidence.testedAt, iso_timestamp_end: new Date().toISOString() });
try {
  const r = await fetch(`https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp/analytics/endpoints/logs?${params}`, {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  const body = r.ok ? await r.json() : null;
  const result = { httpStatus: r.status, data: body?.result ?? body?.data ?? null, queryError: Boolean(body?.error) };
  await writeFile('build/pdf-edge-probe/platform-metrics.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} catch { console.error('PLATFORM_METRICS_UNAVAILABLE'); process.exitCode = 1; }

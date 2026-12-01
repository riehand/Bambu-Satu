// Metadata only: never retrieve or print a secret value.
const token = process.env.SUPABASE_ACCESS_TOKEN; delete process.env.SUPABASE_ACCESS_TOKEN;
const r = await fetch('https://api.supabase.com/v1/projects/bofoowyzlnfhwcstlmgp/secrets', {
  headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(20000) });
const result = { http: r.status };
if (r.ok) {
  const data = await r.json();
  result.present = Object.fromEntries(['WELLBEING_STORAGE_WORKER_SUB', 'WELLBEING_STORAGE_WORKER_EMAIL', 'WELLBEING_STORAGE_WORKER_PASSWORD'].map(name => [name, data.some(s => s.name === name)]));
}
console.log(JSON.stringify(result));

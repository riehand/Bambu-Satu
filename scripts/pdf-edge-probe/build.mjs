import { build } from 'esbuild';
import { readFile, stat } from 'node:fs/promises';

const fonts = await Promise.all(['Regular', 'Bold'].map(async weight =>
  (await readFile(`public/fonts/NotoSans-${weight}.ttf`)).toString('base64')));
// Inline public font assets avoids filesystem/static-file deployment dependency.
await build({ stdin: { resolveDir: process.cwd(), contents: `
import { renderProbe } from './scripts/pdf-edge-probe/render.mjs';
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const regular = decode(${JSON.stringify(fonts[0])}), bold = decode(${JSON.stringify(fonts[1])});
const ref = 'bofoowyzlnfhwcstlmgp';
const subject = '1759f4fb-553d-482b-bbbc-dbefb180731a';
const key = Deno.env.get('WELLBEING_AUTH_PUBLISHABLE_KEY');
let busy = false;
const reply = (status, body) => Response.json(body, { status, headers: {'Cache-Control':'no-store'} });
Deno.serve(async req => {
  if (req.method !== 'POST') return reply(405, {error:'METHOD'});
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ') || auth.length > 8200) return reply(401, {error:'AUTH'});
  if (!key?.startsWith('sb_publishable_')) return reply(503, {error:'CONFIG'});
  try {
    const r = await fetch('https://' + ref + '.supabase.co/auth/v1/user', {
      headers: {apikey:key, Authorization:auth}, redirect:'error', signal:AbortSignal.timeout(5000)
    });
    if (!r.ok) return reply(403, {error:'AUTH'});
    const user = await r.json();
    if (user.id !== subject || !user.email_confirmed_at) return reply(403, {error:'SUBJECT'});
  } catch { return reply(503, {error:'AUTH_UNAVAILABLE'}); }
  if (busy) return reply(429, {error:'BUSY'});
  const workload = new URL(req.url).searchParams.get('pages') ?? '2';
  if (!['2','8'].includes(workload)) return reply(400, {error:'WORKLOAD'});
  busy = true;
  try {
    const before = Deno.memoryUsage(); const start = performance.now();
    const bytes = await renderProbe(regular, bold, Number(workload));
    const wallMs = performance.now() - start; const after = Deno.memoryUsage();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('');
    return reply(200, {pages:Number(workload),bytes:bytes.length,wallMs,before,after,sha256:digest,
      runtime:Deno.version, cpuMs:null, note:'Memory samples are not peak; wall time is not CPU time.'});
  } catch { return reply(500, {error:'RENDER_FAILED'}); }
  finally { busy = false; }
});` }, outfile: 'build/pdf-edge-probe/index.js', bundle: true,
  format: 'esm', platform: 'browser', target: 'es2022', minify: true });
const bytes = (await stat('build/pdf-edge-probe/index.js')).size;
if (bytes > 5_000_000) throw Error('MANAGEMENT_BUNDLE_SIZE_LIMIT');
console.log(JSON.stringify({ bundleBytes: bytes, deployed: false, databaseAccess: false, storageAccess: false }));

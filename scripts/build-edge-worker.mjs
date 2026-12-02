// Offline build only; does not load credentials, deploy or mutate hosted services.
import { build } from 'esbuild';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const ca = await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8');
if (createHash('sha256').update(ca).digest('hex') !== '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7') throw Error('CA_CHANGED');
const fonts = await Promise.all(['Regular', 'Bold'].map(async weight => (await readFile(`public/fonts/NotoSans-${weight}.ttf`)).toString('base64')));
await build({ stdin: { resolveDir: process.cwd(), contents: `
import { createEdgeWorkerHandler } from './src/lib/reports/edge-worker-handler';
const required = name => {const v = Deno.env.get(name); if (!v) throw Error('WORKER_CONFIG'); return v;};
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
Deno.serve(createEdgeWorkerHandler({
 databaseUrl: required('WELLBEING_EDGE_WORKER_DATABASE_URL'), ca: ${JSON.stringify(ca)},
 requestToken: required('WELLBEING_PDF_WORKER_TOKEN'), signingKey: required('WELLBEING_PDF_SIGNING_KEY'),
 machine: {url:'https://bofoowyzlnfhwcstlmgp.supabase.co', publishableKey:required('WELLBEING_AUTH_PUBLISHABLE_KEY'),
 subject:required('WELLBEING_STORAGE_WORKER_SUB'), email:required('WELLBEING_STORAGE_WORKER_EMAIL'), password:required('WELLBEING_STORAGE_WORKER_PASSWORD')},
 fonts: {regular:decode(${JSON.stringify(fonts[0])}), bold:decode(${JSON.stringify(fonts[1])})},
 verification: {enabled:Deno.env.get('WELLBEING_PDF_VERIFICATION_ENABLED')==='true', token:Deno.env.get('WELLBEING_PDF_VERIFICATION_TOKEN')??''}
}));` }, outfile: 'build/edge-worker/index.js', bundle: true, format: 'esm',
  platform: 'neutral', target: 'es2022', minify: true, mainFields: ['module', 'main'],
  external: ['node:*', 'npm:postgres@3.4.7'],
  plugins: [{ name: 'deno-postgres', setup(b) {
    b.onResolve({ filter: /^postgres$/ }, () => ({ path: 'npm:postgres@3.4.7', external: true }));
  } }],
});
const bytes = (await stat('build/edge-worker/index.js')).size;
if (bytes > 4_500_000) throw Error('BUNDLE_HEADROOM');
console.log(JSON.stringify({ bytes, deployed: false, postgres: 'npm:postgres@3.4.7', credentialsLoaded: false }));

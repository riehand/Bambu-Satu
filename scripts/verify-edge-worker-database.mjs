// Operator-only read-only transport acceptance. No owner credential or SQL mutation.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
await build({ entryPoints: ['src/lib/reports/edge-database.ts'], outfile: 'build/edge-worker/database-check.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external' });
const { edgeWorkerDatabase } = await import(pathToFileURL(resolve('build/edge-worker/database-check.mjs')));
let database;
let stage = 'private-config';
try {
  const privateConfig = JSON.parse(await readFile(process.env.WB_RESTRICTED_CREDENTIAL_FILE, 'utf8'));
  if (privateConfig.projectRef !== 'bofoowyzlnfhwcstlmgp') throw Error('TARGET');
  const url = new URL(`postgresql://wb_pdf_worker.bofoowyzlnfhwcstlmgp@${privateConfig.host}:${privateConfig.port}/postgres`);
  url.password = privateConfig.credentials.wb_pdf_worker;
  database = edgeWorkerDatabase(url.toString(), await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8'));
  stage = 'role-and-tls';
  await database.verify();
  stage = 'parameterized-select';
  const payload = "nonclinical ' ; SELECT current_user; --";
  const [row] = await database.db.$queryRaw`SELECT ${payload}::text AS echoed, current_user AS role,
    (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls`;
  const result = { runtime: 'Node transport acceptance; hosted Edge transport NOT TESTED',
    role: row.role, restrictedRoleVerified: true, clientTls: 'required, CA and hostname verified by driver',
    poolerBackendTls: row.tls, parameterized: row.echoed === payload };
  // pg_stat_ssl observes pooler -> Postgres, not our verified TLS socket to Supavisor.
  if (!result.parameterized) throw Error('TRANSPORT_CHECK_FAILED');
  await writeFile('build/edge-worker/database-results.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} catch (e) { console.error(JSON.stringify({ error: 'RESTRICTED_TRANSPORT_CHECK_FAILED', stage,
  code: /^[A-Z_0-9]+$/.test(e.code ?? '') ? e.code : null,
  guard: /^[A-Z_0-9]+$/.test(e.message ?? '') ? e.message : null })); process.exitCode = 1; }
finally { await database?.close(); }

import nextEnv from '@next/env';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const out = { checkedAt: new Date().toISOString(), mutation: false };
try {
  const url = new URL(process.env.DIRECT_URL);
  if (decodeURIComponent(url.username) !== 'postgres.bofoowyzlnfhwcstlmgp' || url.hostname !== 'aws-0-ap-south-1.pooler.supabase.com' || url.port !== '5432') throw Error();
  const env = { ...process.env, PGHOST: url.hostname, PGPORT: '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: 'postgres', PGCONNECT_TIMEOUT: '20', PGSSLMODE: 'verify-full',
    PGSSLROOTCERT: resolve('deployment/hosted/supabase-prod-ca-2021.crt'), PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=5000' };
  const { stdout } = await promisify(execFile)(resolve('.tmp/postgresql17-client-tools/pgsql/bin/psql.exe'), ['-X', '-w', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-c',
    "SELECT enabled FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com'"],
  { env, windowsHide: true, timeout: 25000 });
  env.PGPASSWORD = '';
  out.machine = stdout.trim() === 'f' ? 'DISABLED_VERIFIED' : 'UNKNOWN';
} catch { out.machine = 'READ_ONLY_CONNECTION_UNAVAILABLE'; }
await writeFile('build/edge-worker/machine-state-psql.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));

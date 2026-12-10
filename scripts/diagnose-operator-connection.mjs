// Read-only diagnostics. Never print connection strings or raw database errors.
import nextEnv from '@next/env';
import { resolve4, resolve6 } from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const host = 'aws-0-ap-south-1.pooler.supabase.com';
const url = new URL(process.env.DIRECT_URL);
if (url.hostname !== host || url.port !== '5432' || decodeURIComponent(url.username) !== 'postgres.bofoowyzlnfhwcstlmgp') throw Error('TARGET_MISMATCH');
const caPath = resolve('deployment/hosted/supabase-prod-ca-2021.crt');
const ca = await readFile(caPath, 'utf8');
const out = { at: new Date().toISOString(), mutation: false, host };
out.ipv4 = await resolve4(host);
out.ipv6 = await resolve6(host).catch(e => ({ code: e.code }));
function transport(ip) {
  return new Promise(resolveResult => {
    const result = { ip, tcp: false, postgresSsl: false, tls: false };
    let secure, finished = false;
    const socket = net.connect({ host: ip, port: 5432 });
    const finish = code => { if (finished) return; finished = true; clearTimeout(timer); if (code) result.code = code; secure?.destroy(); socket.destroy(); resolveResult(result); };
    const timer = setTimeout(() => finish('TIMEOUT'), 10000);
    socket.on('error', e => finish(e.code ?? 'TCP_ERROR'));
    socket.once('connect', () => { result.tcp = true; const message = Buffer.alloc(8); message.writeInt32BE(8); message.writeInt32BE(80877103, 4); socket.write(message); });
    socket.once('data', chunk => {
      if (chunk.toString() !== 'S') return finish('POSTGRES_SSL_REJECTED');
      result.postgresSsl = true;
      secure = tls.connect({ socket, servername: host, ca, rejectUnauthorized: true }, () => {
        result.tls = secure.authorized; result.protocol = secure.getProtocol(); finish();
      });
      secure.on('error', e => finish(e.code ?? 'TLS_ERROR'));
    });
  });
}
out.transport = await Promise.all(out.ipv4.map(transport));
out.operator = await Promise.all(out.ipv4.map(async ip => {
  const env = { ...process.env, PGHOST: host, PGHOSTADDR: ip, PGPORT: '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: 'postgres', PGCONNECT_TIMEOUT: '10', PGSSLMODE: 'verify-full',
    PGSSLROOTCERT: caPath, PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=5000' };
  try {
    const { stdout } = await promisify(execFile)(resolve('.tmp/postgresql17-client-tools/pgsql/bin/psql.exe'), ['-X', '-w', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-c',
      "SELECT json_build_object('operator',session_user='postgres','database',current_database()='postgres','machine_count',count(*),'enabled',bool_or(enabled)) FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid AND email='dbangjago088+wbpdfworker@gmail.com'"],
    { env, windowsHide: true, timeout: 16000 });
    return { ip, status: 'CONNECTED', registry: JSON.parse(stdout.trim()) };
  } catch (e) {
    const message = String(e.stderr ?? '');
    const reason = /max.*client|too many|pool.*(full|size)|MaxClients/i.test(message) ? 'POOL_CAPACITY'
      : /password authentication failed/i.test(message) ? 'AUTH_REJECTED'
      : /certificate|SSL error/i.test(message) ? 'TLS_ERROR'
      : /timeout|timed out/i.test(message) || e.killed ? 'CONNECT_TIMEOUT' : 'OTHER_SANITIZED';
    return { ip, status: reason };
  } finally { env.PGPASSWORD = ''; }
}));
await writeFile('build/edge-worker/operator-diagnosis.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));

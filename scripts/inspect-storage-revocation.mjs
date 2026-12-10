// Read-only metadata and restricted-role evaluation against the known nonclinical fixture.
import nextEnv from '@next/env';
import postgres from 'postgres';
import { readFile, writeFile } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const url = new URL(process.env.DIRECT_URL);
if (url.hostname !== 'aws-0-ap-south-1.pooler.supabase.com' || url.port !== '5432' || decodeURIComponent(url.username) !== 'postgres.bofoowyzlnfhwcstlmgp') throw Error('TARGET');
const db = postgres({ host: url.hostname, port: 5432, username: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: 'postgres',
  ssl: { rejectUnauthorized: true, ca: await readFile('deployment/hosted/supabase-prod-ca-2021.crt', 'utf8') }, max: 1, prepare: false, connect_timeout: 30, onnotice() {},
  connection: { statement_timeout: 10000, lock_timeout: 3000, application_name: 'wellbeing-revocation-readonly' } });
const out = { checkedAt: new Date().toISOString(), mutation: false };
try {
  await db.begin('read only', async tx => {
    out.registry = await tx`SELECT enabled FROM wb_machine.identities WHERE id='a5a64568-1257-485e-af89-3f086b52c0c0'::uuid`;
    out.policy = await tx`SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='storage' AND tablename IN ('objects','buckets') AND ('wb_report_storage'=ANY(roles) OR 'public'=ANY(roles))`;
    out.function = await tx`SELECT p.prosecdef,p.provolatile,p.proconfig,p.prosrc,pg_get_userbyid(p.proowner) AS owner FROM pg_proc p WHERE p.oid='wb_machine.storage_enabled()'::regprocedure`;
    out.role = await tx`SELECT rolname,rolsuper,rolbypassrls,rolinherit,rolcanlogin,
      has_function_privilege(oid,'wb_machine.storage_enabled()','EXECUTE') AS can_evaluate,
      has_table_privilege(oid,'storage.objects','SELECT') AS can_select,
      has_table_privilege(oid,'storage.objects','UPDATE') AS can_update,
      has_table_privilege(oid,'storage.objects','DELETE') AS can_delete FROM pg_roles WHERE rolname='wb_report_storage'`;
    out.effectiveMembership = await tx`SELECT rolname FROM pg_roles WHERE rolname<>'wb_report_storage' AND (pg_has_role('wb_report_storage',oid,'USAGE') OR pg_has_role('wb_report_storage',oid,'SET'))`;
    out.rls = await tx`SELECT relname,relrowsecurity,relforcerowsecurity,pg_get_userbyid(relowner) AS owner FROM pg_class WHERE oid IN ('storage.objects'::regclass,'storage.buckets'::regclass,'wb_machine.identities'::regclass)`;
    out.fixture = await tx`SELECT count(*)::integer AS count FROM storage.objects WHERE bucket_id='assessment-reports' AND name='reports/d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf'`;
    // This is a SQL policy simulation, not a hosted JWT/HTTP acceptance claim.
    await tx`SELECT set_config('request.jwt.claims',${JSON.stringify({ sub: 'a5a64568-1257-485e-af89-3f086b52c0c0', role: 'wb_report_storage' })},true)`;
    await tx`SET LOCAL ROLE wb_report_storage`;
    out.disabledRoleEvaluation = await tx`SELECT current_user, current_setting('transaction_isolation') AS isolation, wb_machine.storage_enabled() AS enabled,
      (SELECT count(*)::integer FROM storage.objects WHERE bucket_id='assessment-reports' AND name='reports/d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf') AS visible_fixture_count`;
  });
  out.status = 'READ_ONLY_CHECK_COMPLETE';
} catch(e) { out.status = 'BLOCKED'; out.code = /^[A-Z_0-9]+$/.test(e.code ?? '') ? e.code : 'SANITIZED'; }
finally { await db.end({ timeout: 2 }); }
await writeFile('build/edge-worker/revocation-metadata.json', JSON.stringify(out,null,2));
console.log(JSON.stringify(out));

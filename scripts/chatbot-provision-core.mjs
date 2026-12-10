import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fail, diagnosticCode } from "./chatbot-provision-diagnostics.mjs";
const hashValue = value => createHash("sha256").update(value === null || value === undefined ? "<null>" : String(value)).digest("hex").slice(0, 12);
const policyKey = p => `${p.schemaname}.${p.tablename}.${p.policyname}`;
export function diffPolicies(rows, baselineOverride) {
 let baseline = baselineOverride;
 if (!baseline) {
  try {baseline=JSON.parse(readFileSync(new URL("../deployment/hosted/chatbot-policy-baseline.json",import.meta.url),"utf8"));}catch {fail('BASELINE_UNAVAILABLE');}
 }
 if (!Array.isArray(rows)) return { match: false, categories: ["POLICY_SET_MISMATCH"], missingCount: baseline.length, unexpectedCount: 0, changedCount: 0, orderingMismatch: false, items: [] };
 const expectedMap = new Map(baseline.map(p => [policyKey(p), p]));
 const actualMap = new Map(rows.map(p => [policyKey(p), p]));
 const items = [];
 const categories = new Set();
 let missingCount = 0, unexpectedCount = 0, changedCount = 0;
 for (const [key, exp] of expectedMap) {
  const act = actualMap.get(key);
  if (!act) {
   missingCount++; categories.add("POLICY_SET_MISMATCH");
   items.push({ kind: "MISSING_EXPECTED_POLICY", schemaname: exp.schemaname, tablename: exp.tablename, policyname: exp.policyname });
   continue;
  }
  const changedFields = [];
  const fieldChecks = [
   ["roles", "ROLE_MISMATCH"],
   ["cmd", "COMMAND_MISMATCH"],
   ["permissive", "PERMISSIVE_MISMATCH"],
   ["qual", "USING_EXPRESSION_MISMATCH"],
   ["with_check", "WITH_CHECK_EXPRESSION_MISMATCH"],
  ];
  for (const [field, category] of fieldChecks) {
   if ((act[field] ?? null) !== (exp[field] ?? null)) {
    categories.add(category);
    changedFields.push({ field, category, expectedHash: hashValue(exp[field]), actualHash: hashValue(act[field]) });
   }
  }
  if (changedFields.length > 0) {
   changedCount++;
   items.push({ kind: "CHANGED_POLICY", schemaname: exp.schemaname, tablename: exp.tablename, policyname: exp.policyname, changedFields });
  }
 }
 for (const [key, act] of actualMap) {
  if (!expectedMap.has(key)) {
   unexpectedCount++; categories.add("POLICY_SET_MISMATCH");
   items.push({ kind: "UNEXPECTED_POLICY", schemaname: act.schemaname, tablename: act.tablename, policyname: act.policyname, cmd: act.cmd, permissive: act.permissive, rolesHash: hashValue(act.roles) });
  }
 }
 const orderingMismatch = items.length === 0 && JSON.stringify(rows) !== JSON.stringify(baseline);
 if (orderingMismatch) categories.add("POLICY_ORDERING_MISMATCH");
 const match = items.length === 0 && !orderingMismatch;
 return { match, categories: [...categories], missingCount, unexpectedCount, changedCount, orderingMismatch, items: items.slice(0, 25) };
}
export function policiesMatch(rows) {
 return diffPolicies(rows).match;
}
export const PROJECT = "bofoowyzlnfhwcstlmgp";
export const DURATION = 7776000;
export const HASHES = {
 manage_consent_v1: ["4629eafe755550ba11332f3d451a2390", "wb_chatbot_writer"],
 read_assessment_v1: ["1c563ae60f771bd669a74d0880c1044c", "wb_chatbot_reader"],
 read_latest_assessment_v1: ["8d49867d6c98590fdf5cbbfe66a0cb73", "wb_chatbot_reader"],
};
export function target(value, role) {
 const reject=code=>{const error=new Error('TARGET_REJECTED');error.code=code;throw error;};
 let u; try { u = new URL(value); } catch { reject('URL_INVALID'); }
 let user,password;try{user=decodeURIComponent(u.username);password=decodeURIComponent(u.password);}catch{reject('URL_ENCODING_INVALID');}
 if(!['postgresql:','postgres:'].includes(u.protocol) || u.pathname!=='/postgres' || !password || u.hash)reject('URL_INVALID');
 const direct=u.hostname===`db.${PROJECT}.supabase.co`,pooler=u.hostname==='aws-0-ap-south-1.pooler.supabase.com';
 if(!direct && !pooler)reject('PROJECT_ENDPOINT_MISMATCH');
 if(pooler && !user.endsWith(`.${PROJECT}`))reject('PROJECT_ENDPOINT_MISMATCH');
 if(user!==(direct?role:`${role}.${PROJECT}`))reject('DATABASE_ROLE_MISMATCH');
 if(!(direct?(!u.port||u.port==='5432'):u.port==='5432'))reject('DATABASE_PORT_MISMATCH');
 for(const [key,value] of u.searchParams) {
  if(!(key==='sslmode' && ['require','verify-full'].includes(value) || key==='sslaccept' && value==='strict'))reject('URL_OPTIONS_REJECTED');
 }
 // No query-string options may override TLS/host/user; connection uses parsed fields only.
 return { host:u.hostname, port:5432, username:user, password, database:"postgres" };
}
export function plan(input) {
 const mode = input.mode ?? "preflight";
 if (!["preflight","provision"].includes(mode)) throw Error("MODE_REJECTED");
 target(input.operatorUrl,"postgres");
 if (mode === "provision") {
  if (input.authorization !== `PROVISION DORMANT ${PROJECT}` || input.backupVerified !== true ||
    typeof input.backupReference !== "string" || !input.backupReference.trim() ||
    typeof input.approvalReference !== "string" || !input.approvalReference.trim() ||
    /^(TODO|REPLACE|EXAMPLE|PENDING|TEST|<)/i.test(input.approvalReference.trim())) throw Error("APPROVAL_REQUIRED");
  if (input.provisionPassword === true ? input.chatbotUrl || input.noExistingCredential !== true : !input.chatbotUrl) throw Error("CREDENTIAL_PLAN_REQUIRED");
  if(input.chatbotUrl) target(input.chatbotUrl,"chatbot_app");
  let website; try {website=new URL(input.websiteUrl);}catch{throw Error("WEBSITE_URL_REQUIRED");}
  if(website.username||website.password||website.hash||website.search||website.pathname!=="/"||!(website.protocol==="https:"||website.origin==="http://localhost:3000")) throw Error("WEBSITE_URL_REQUIRED");
 }
 return mode;
}
export function assertSnapshot(s, empty=true) {
 if(s.operator!=="postgres" || s.database!=="postgres") fail("OPERATOR_IDENTITY_MISMATCH");
 if(s.version<170000 || s.version>=180000) fail("POSTGRES_VERSION_MISMATCH");
 if(s.functions.filter(f=>Object.hasOwn(HASHES,f.name)).length!==3)throw Error("GATEWAY_OVERLOAD_DRIFT");
 const wanted=["website_runtime","chatbot_app","wb_chatbot_reader","wb_chatbot_writer"];
 if(s.roles.length!==4 || wanted.some(name=>!s.roles.some(r=>r.rolname===name && !r.rolsuper && !r.rolbypassrls && !r.rolcreaterole && !r.rolcreatedb && r.rolcanlogin === ["website_runtime","chatbot_app"].includes(name) && (!(name.startsWith("wb_chatbot_") || name==="website_runtime") || !r.rolinherit)))) throw Error("ROLE_DRIFT");
 for(const [name,[hash,owner]] of Object.entries(HASHES)) {
  const f=s.functions.find(f=>f.name===name);
  if(!f || f.hash!==hash || f.owner!==owner || !f.definer || f.config?.replaceAll(" ","")!=="search_path=pg_catalog,pg_temp") throw Error("GATEWAY_DRIFT");
 }
 if(s.unsafePaths)fail('RUNTIME_MEMBERSHIP_DRIFT');
 if(s.badExecute)fail('EXECUTE_ACL_DRIFT');
 if(s.badTables)fail('TABLE_ACL_RLS_DRIFT');
 if(s.badAuthority)fail('AUTHORITY_ACL_DRIFT');
 if(s.badPolicies) {
  const error = new Error('RLS_POLICY_BASELINE_MISMATCH');
  error.code = 'RLS_POLICY_BASELINE_MISMATCH';
  if (s.policyDiff) error.policyDiff = s.policyDiff;
  throw error;
 }
 if(s.tableCount!==4)fail('SCHEMA_DRIFT');
 if(!s.periodOk)fail('PERIOD_DRIFT');
 if(empty && (s.keyCount!==0 || s.policyCount!==0)) throw Error("EXISTING_CONFIGURATION");
}
export async function snapshot(tx, stage=()=>{}) {
 stage("METADATA_QUERY");
 const [base]=await tx`SELECT session_user AS operator,current_database() AS database,current_setting('server_version_num')::int AS version,
 (SELECT count(*)::int FROM wb_chatbot.signer_key) AS "keyCount",(SELECT count(*)::int FROM wb_chatbot.release_policy) AS "policyCount",
 (SELECT count(*)::int FROM pg_class WHERE relnamespace='wb_chatbot'::regnamespace AND relkind='r') AS "tableCount",
 (SELECT count(*)=1 AND bool_and(status::text='ACTIVE' AND start_date=DATE '2026-09-01' AND end_date=DATE '2027-01-31' AND assessment_limit=3) FROM public.academic_periods WHERE name='Semester Ganjil 2026/2027') AS "periodOk",
 EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_roles t WHERE r.rolname IN('website_runtime','chatbot_app') AND r.oid<>t.oid AND (pg_has_role(r.oid,t.oid,'USAGE') OR pg_has_role(r.oid,t.oid,'SET'))) AS "unsafePaths",
 EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN pg_roles r WHERE p.pronamespace='wb_chatbot'::regnamespace AND r.rolname IN('website_runtime','chatbot_app','anon','authenticated','service_role') AND has_function_privilege(r.oid,p.oid,'EXECUTE') IS DISTINCT FROM ((r.rolname='website_runtime' AND p.proname='manage_consent_v1') OR(r.rolname='chatbot_app' AND p.proname IN('read_assessment_v1','read_latest_assessment_v1')))) OR EXISTS(SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.pronamespace='wb_chatbot'::regnamespace AND a.grantee=0 AND a.privilege_type='EXECUTE') AS "badExecute",
 EXISTS(SELECT 1 FROM pg_class c CROSS JOIN pg_roles r WHERE c.relkind='r' AND r.rolname IN('website_runtime','chatbot_app') AND (c.relnamespace='wb_chatbot'::regnamespace OR(r.rolname='chatbot_app' AND c.oid IN('public.users'::regclass,'public.assessment_sessions'::regclass,'public.assessment_answers'::regclass,'public.assessment_scores'::regclass,'public.reports'::regclass))) AND (NOT c.relrowsecurity OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER'))) AS "badTables",
 EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='wb_chatbot'::regnamespace AND c.relkind='r' AND c.relowner<>'postgres'::regrole) OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_chatbot' AND nspowner<>'postgres'::regrole) OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN('wb_chatbot_reader','wb_chatbot_writer') AND (NOT has_table_privilege(r.oid,'wb_chatbot.audit_events','INSERT') OR has_schema_privilege(r.oid,'wb_chatbot','CREATE'))) OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN('website_runtime','chatbot_app') AND (NOT has_schema_privilege(r.oid,'wb_chatbot','USAGE') OR has_schema_privilege(r.oid,'wb_chatbot','CREATE'))) AS "badAuthority"`;
 stage("ROLE_QUERY");
 const roles=await tx`SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolinherit FROM pg_roles WHERE rolname IN('website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer')`;
 stage("GATEWAY_QUERY");
 const functions=await tx`SELECT proname AS name,md5(replace(prosrc,chr(13),'')) AS hash,proowner::regrole::text AS owner,prosecdef AS definer,array_to_string(proconfig,',') AS config FROM pg_proc WHERE pronamespace='wb_chatbot'::regnamespace`;
 stage("POLICY_QUERY");
 const policies=await tx`SELECT schemaname,tablename,policyname,permissive,roles::text AS roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='wb_chatbot' OR (schemaname='public' AND (policyname LIKE 'wb_chatbot_%' OR (tablename IN('users','assessment_sessions','assessment_scores','reports') AND roles && ARRAY['public','wb_chatbot_reader','wb_chatbot_writer']::name[]))) ORDER BY schemaname,tablename,policyname`;
 // Exact expression drift is a STOP; operator reviews version-dependent formatting, never auto-accept it.
 stage("POLICY_COMPARE");
 const policyDiff = diffPolicies(policies);
 const badPolicies = !policyDiff.match;
 return {...base,roles,functions,badPolicies,policyDiff};
}
export async function provision(input, deps) {
 deps.stage?.("URL_VALIDATION");
 const mode=plan(input);
 deps.stage?.("READ_ONLY_PREFLIGHT");
 await deps.preflight();
 if(mode==='preflight')return {status:'PREFLIGHT_PASS',mutated:false};
 deps.stage?.('EXISTING_LOGIN');
 if(!input.provisionPassword) await deps.verifyLogin(input.chatbotUrl);
 const key=deps.randomBytes ? deps.randomBytes(32) : randomBytes(32);
 if(!Buffer.isBuffer(key)||key.length!==32) throw Error('KEY_LENGTH');
 let password;
 if(input.provisionPassword) password=randomBytes(32).toString('hex');
 const u=new URL(input.chatbotUrl || input.operatorUrl);
 if(password){u.username=u.hostname.startsWith('db.')?'chatbot_app':`chatbot_app.${PROJECT}`;u.password=password;}
 const chatbotUrl=u.toString();
 try {
  // Seal BEFORE any mutation: uncertain COMMIT must not orphan the only key copy.
  deps.stage?.('PRIVATE_SEAL');
  await deps.seal({project:PROJECT,phase:'PENDING_VERIFICATION',WELLBEING_CHATBOT_DATABASE_URL:chatbotUrl,WELLBEING_CHATBOT_SIGNER_KEY_HEX:key.toString('hex'),WELLBEING_CHATBOT_CONTEXT_ENABLED:false,ASSESSMENT_WEBSITE_URL:input.websiteUrl});
  deps.stage?.('PROVISION_TRANSACTION');
  try { await deps.commit({key,password,approvalReference:input.approvalReference}); }
  catch(error) { return {status:'COMMIT_UNKNOWN_STOP',stage:'PROVISION_TRANSACTION',code:diagnosticCode(error,'PROVISION_TRANSACTION'),mutated:'UNKNOWN',secretPackage:'RETAIN_FOR_OPERATOR_RECONCILIATION'}; }
  deps.stage?.('POST_COMMIT_VERIFY');
  try {await deps.verifyCommitted(key,input.approvalReference);await deps.verifyLogin(chatbotUrl);}
  catch(error) {return {status:'COMMITTED_VERIFICATION_BLOCKED',stage:'POST_COMMIT_VERIFY',code:diagnosticCode(error,'POST_COMMIT_VERIFY'),mutated:true,secretPackage:'RETAIN_FOR_OPERATOR_RECONCILIATION'};}
  return {status:'DORMANT_COMMITTED_VERIFIED',mutated:true,enabled:false};
 } finally {key.fill(0);password=undefined;}
}

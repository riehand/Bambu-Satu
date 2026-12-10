import { expect,it } from "vitest";
import {diagnosticCode,failureReport} from "../scripts/chatbot-provision-diagnostics.mjs";
import {target,PROJECT,policiesMatch,diffPolicies,assertSnapshot,HASHES} from "../scripts/chatbot-provision-core.mjs";
import {readFileSync} from "node:fs";
const url=`postgresql://postgres.${PROJECT}:synthetic@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`;
it.each([
 ['28P01','DATABASE_AUTHENTICATION_FAILED'],['42501','OPERATOR_PRIVILEGE_DENIED'],['CONNECT_TIMEOUT','CONNECTION_TIMEOUT'],['ETIMEDOUT','CONNECTION_TIMEOUT'],['ENOTFOUND','DNS_LOOKUP_FAILED'],['SELF_SIGNED_CERT_IN_CHAIN','TLS_CERTIFICATE_FAILED'],['ERR_TLS_CERT_ALTNAME_INVALID','TLS_CERTIFICATE_FAILED'],['POSTGRES_VERSION_MISMATCH','POSTGRES_VERSION_MISMATCH'],['GATEWAY_DRIFT','GATEWAY_DRIFT'],['ROLE_DRIFT','ROLE_DRIFT'],['EXECUTE_ACL_DRIFT','EXECUTE_ACL_DRIFT'],['RLS_POLICY_BASELINE_MISMATCH','RLS_POLICY_BASELINE_MISMATCH'],['EXISTING_CONFIGURATION','EXISTING_CONFIGURATION'],['UNKNOWN_SECRET','INTERNAL_RUNNER_ERROR']
])('maps %s safely', (code,expected)=>{const error={code,message:'password=SECRET',stack:'SECRET',detail:'SECRET',query:'SECRET',parameters:['SECRET'],cause:{message:'SECRET'}};const result=failureReport(error,'preflight','METADATA_QUERY');expect(result.code).toBe(expected);expect(result.mutated).toBe(false);expect(JSON.stringify(result)).not.toContain('SECRET');});
it('only known exact message constants are accepted',()=>{expect(diagnosticCode(new Error('password SECRET'),'SNAPSHOT_GUARDS')).toBe('INTERNAL_RUNNER_ERROR');expect(diagnosticCode(new Error('ROLE_DRIFT'),'SNAPSHOT_GUARDS')).toBe('ROLE_DRIFT');});
it('preflight and commit uncertainty are not conflated',()=>{expect(failureReport(new Error(),'preflight','INPUT')).toMatchObject({status:'PREFLIGHT_FAILED',mutated:false});expect(failureReport(new Error(),'provision','PROVISION_TRANSACTION',true)).toMatchObject({status:'COMMIT_UNKNOWN_STOP',mutated:'UNKNOWN'});});
it.each([
 ['not a URL','URL_INVALID'],[url.replace('synthetic','%GG'),'URL_ENCODING_INVALID'],[url.replace(PROJECT,'wrongproject'),'PROJECT_ENDPOINT_MISMATCH'],[url.replace('postgres.','website_runtime.'),'DATABASE_ROLE_MISMATCH'],[url.replace(':5432',':6543'),'DATABASE_PORT_MISMATCH'],[url+'?sslmode=disable','URL_OPTIONS_REJECTED'],[url+'?sslrootcert=private-path','URL_OPTIONS_REJECTED']
])('URL failure has distinct safe code', (value,code)=>{try{target(value,'postgres');throw Error('expected rejection');}catch(e){expect(diagnosticCode(e,'URL_VALIDATION')).toBe(code);}});
it('existing verified TLS URL forms still accepted without changing endpoint boundaries',()=>{expect(target(url+'?sslmode=verify-full','postgres').host).toBe('aws-0-ap-south-1.pooler.supabase.com');expect(target(`postgresql://postgres:synthetic@db.${PROJECT}.supabase.co/postgres`,'postgres').port).toBe(5432);});
it('policy mismatch remains fail-closed and has a separate code',()=>{const baseline=JSON.parse(readFileSync('deployment/hosted/chatbot-policy-baseline.json','utf8'));expect(policiesMatch(baseline)).toBe(true);baseline[0].qual='true';expect(policiesMatch(baseline)).toBe(false);
 const s={operator:'postgres',database:'postgres',version:170011,roles:['website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer'].map(rolname=>({rolname,rolcanlogin:!rolname.startsWith('wb_'),rolinherit:false,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false})),functions:Object.entries(HASHES).map(([name,[hash,owner]])=>({name,hash,owner,definer:true,config:'search_path=pg_catalog,pg_temp'})),badPolicies:true};expect(()=>assertSnapshot(s)).toThrow('RLS_POLICY_BASELINE_MISMATCH');});
it('maps nested cause codes and missing schema/object SQLSTATEs without leaking secrets',()=>{
 expect(diagnosticCode({cause:{code:'SELF_SIGNED_CERT_IN_CHAIN',message:'SECRET'}},'METADATA_QUERY')).toBe('TLS_CERTIFICATE_FAILED');
 expect(diagnosticCode({code:'3F000',message:'SECRET'},'METADATA_QUERY')).toBe('REQUIRED_OBJECT_MISSING');
 expect(diagnosticCode({code:'42704',message:'SECRET'},'METADATA_QUERY')).toBe('REQUIRED_OBJECT_MISSING');
 expect(diagnosticCode({code:'CONNECTION_CLOSED',message:'SECRET'},'CONNECT')).toBe('CONNECTION_RESET');
});
it('accepts postgres:// scheme in addition to postgresql:// without relaxing endpoint checks',()=>{
 expect(target(url.replace('postgresql://','postgres://'),'postgres').host).toBe('aws-0-ap-south-1.pooler.supabase.com');
});
it('classifies policy set, ordering, role, command, permissive, USING, and WITH CHECK mismatches safely',()=>{
 const baseline=JSON.parse(readFileSync('deployment/hosted/chatbot-policy-baseline.json','utf8'));
 expect(diffPolicies(baseline).match).toBe(true);
 // Ordering difference
 const reordered=[...baseline.slice(1),baseline[0]];
 expect(diffPolicies(reordered)).toMatchObject({match:false,orderingMismatch:true,categories:['POLICY_ORDERING_MISMATCH']});
 // Missing policy
 expect(diffPolicies(baseline.slice(1))).toMatchObject({match:false,missingCount:1,categories:['POLICY_SET_MISMATCH']});
 // Unexpected PUBLIC policy
 const withPublic=[...baseline,{schemaname:'public',tablename:'users',policyname:'unexpected_public_read',permissive:'PERMISSIVE',roles:'{public}',cmd:'SELECT',qual:'true',with_check:null}];
 expect(diffPolicies(withPublic)).toMatchObject({match:false,unexpectedCount:1,categories:['POLICY_SET_MISMATCH']});
 // Role, command, permissive, USING, WITH CHECK mutations
 const mutated=structuredClone(baseline);
 mutated[0].roles='{public}';
 mutated[1].cmd='ALL';
 mutated[2].permissive='RESTRICTIVE';
 mutated[3].qual='true';
 mutated[6].with_check='true';
 const d=diffPolicies(mutated);
 expect(d.match).toBe(false);
 expect(d.changedCount).toBe(5);
 expect(d.categories).toEqual(expect.arrayContaining(['ROLE_MISMATCH','COMMAND_MISMATCH','PERMISSIVE_MISMATCH','USING_EXPRESSION_MISMATCH','WITH_CHECK_EXPRESSION_MISMATCH']));
 // Safe metadata-only failureReport never leaks raw expressions or secrets
 try{
  assertSnapshot({operator:'postgres',database:'postgres',version:170011,roles:['website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer'].map(rolname=>({rolname,rolcanlogin:!rolname.startsWith('wb_'),rolinherit:false,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false})),functions:Object.entries(HASHES).map(([name,[hash,owner]])=>({name,hash,owner,definer:true,config:'search_path=pg_catalog,pg_temp'})),badPolicies:true,policyDiff:d});
  throw Error('expected');
 }catch(e){
  const rep=failureReport(e,'preflight','SNAPSHOT_GUARDS') as { code: string; mutated: boolean | string; policyDiff?: { changedCount: number } };
  expect(rep.code).toBe('RLS_POLICY_BASELINE_MISMATCH');
  expect(rep.mutated).toBe(false);
  expect(rep.policyDiff?.changedCount).toBe(5);
  expect(JSON.stringify(rep)).not.toContain('true');
 }
});
it('rejects old ::text user role expression while matching ::Role enum baseline hashes',()=>{
 const baseline=JSON.parse(readFileSync('deployment/hosted/chatbot-policy-baseline.json','utf8'));
 expect(diffPolicies(baseline).match).toBe(true);
 const textVariant=structuredClone(baseline);
 const textQual="((id = (NULLIF(current_setting('wellbeing.chatbot_subject'::text, true), ''::text))::uuid) AND is_active AND (role = 'PARTICIPANT'::text))";
 for(const p of textVariant){if(p.policyname==='wb_chatbot_reader_user_lock'||p.policyname==='wb_chatbot_reader_user_read')p.qual=textQual;}
 const d=diffPolicies(textVariant);
 expect(d.match).toBe(false);
 expect(d.changedCount).toBe(2);
 expect(d.categories).toEqual(['USING_EXPRESSION_MISMATCH']);
 expect(d.items[0]?.changedFields?.[0]).toMatchObject({field:'qual',expectedHash:'58f9611c98b3',actualHash:'26f1c985aa9f'});
 expect(d.items[1]?.changedFields?.[0]).toMatchObject({field:'qual',expectedHash:'58f9611c98b3',actualHash:'26f1c985aa9f'});
});

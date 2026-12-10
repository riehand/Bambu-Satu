import { describe,it,expect,vi } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { plan,target,assertSnapshot,policiesMatch,provision,HASHES,PROJECT } from "../scripts/chatbot-provision-core.mjs";
import {encodeChatbotSelection,parseChatbotSelection} from "@/lib/integrations/chatbot/explicit-selection";
import {chatbotNoticeSchema} from "@/lib/integrations/chatbot/consent-contract";
const operatorUrl=`postgresql://postgres.${PROJECT}:synthetic-not-real@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`;
const chatbotUrl=operatorUrl.replace('postgres.','chatbot_app.');
const approved={operatorUrl,chatbotUrl,mode:'provision',authorization:`PROVISION DORMANT ${PROJECT}`,backupVerified:true,backupReference:'synthetic-backup-evidence',approvalReference:'Synthetic-owner-reference',websiteUrl:'http://localhost:3000'};
const good=()=>({operator:'postgres',version:170011,database:'postgres',roles:['website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer'].map(rolname=>({rolname,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolcanlogin:!rolname.startsWith('wb_'),rolinherit:false})),functions:Object.entries(HASHES).map(([name,[hash,owner]])=>({name,hash,owner,definer:true,config:'search_path=pg_catalog,pg_temp'})),unsafePaths:false,badExecute:false,badTables:false,badAuthority:false,badPolicies:false,tableCount:4,periodOk:true,keyCount:0,policyCount:0});
const dependencies=()=>({preflight:vi.fn(async()=>{}),verifyLogin:vi.fn(async()=>{}),seal:vi.fn(async()=>{}),commit:vi.fn(async()=>{}),verifyCommitted:vi.fn(async()=>{}),randomBytes:vi.fn(()=>Buffer.alloc(32,7))});
describe('dormant runner',()=>{
 it('defaults to preflight, generates nothing and never seals/mutates',async()=>{const d=dependencies();expect(plan({operatorUrl})).toBe('preflight');expect(await provision({operatorUrl},d)).toMatchObject({status:'PREFLIGHT_PASS',mutated:false});expect(d.randomBytes).not.toHaveBeenCalled();expect(d.commit).not.toHaveBeenCalled();expect(d.seal).not.toHaveBeenCalled();});
 it('fails before connection/secret generation when approval or verified recovery absent',async()=>{for(const change of [{authorization:''},{approvalReference:''},{approvalReference:'TODO'},{backupVerified:false},{backupReference:''}]){const d=dependencies();await expect(provision({...approved,...change},d)).rejects.toThrow('APPROVAL_REQUIRED');expect(d.preflight).not.toHaveBeenCalled();}});
 it('rejects wrong target, role, port, missing credentials',()=>{for(const url of [operatorUrl.replace(PROJECT,'wrongproject'),operatorUrl.replace(':5432',':6543'),operatorUrl.replace('postgres.','website_runtime.'),'postgresql://postgres:fake@localhost:5432/postgres']) expect(()=>target(url,'postgres')).toThrow('TARGET_REJECTED');});
 it('rejects existing config, owner/ACL/period/version drift',()=>{expect(()=>assertSnapshot(good())).not.toThrow();for(const change of [{keyCount:1},{policyCount:1},{badExecute:true},{badPolicies:true},{unsafePaths:true},{badTables:true},{badAuthority:true},{periodOk:false},{version:160000}])expect(()=>assertSnapshot({...good(),...change})).toThrow();});
 it('pins exact RLS expressions, not just policy names',()=>{const baseline=JSON.parse(readFileSync('deployment/hosted/chatbot-policy-baseline.json','utf8'));expect(policiesMatch(baseline)).toBe(true);baseline[0].qual='true';expect(policiesMatch(baseline)).toBe(false);});
 it('invalid existing credential stops instead of rotating or mutating',async()=>{const d=dependencies();d.verifyLogin.mockRejectedValue(new Error('private password'));await expect(provision(approved,d)).rejects.toThrow();expect(d.commit).not.toHaveBeenCalled();expect(d.randomBytes).not.toHaveBeenCalled();});
 it('validates key length and requires durable sealed secret before commit',async()=>{let d=dependencies();d.randomBytes.mockReturnValue(Buffer.alloc(31));await expect(provision(approved,d)).rejects.toThrow('KEY_LENGTH');expect(d.commit).not.toHaveBeenCalled();d=dependencies();d.seal.mockRejectedValue(new Error('ACL failed'));await expect(provision(approved,d)).rejects.toThrow();expect(d.commit).not.toHaveBeenCalled();});
 it('successful provisioning verifies commit and runtime login; output contains no secrets',async()=>{const d=dependencies();const result=await provision(approved,d);expect(result.status).toBe('DORMANT_COMMITTED_VERIFIED');expect(d.seal.mock.invocationCallOrder[0]).toBeLessThan(d.commit.mock.invocationCallOrder[0]);expect(d.verifyCommitted).toHaveBeenCalledOnce();expect(d.verifyLogin).toHaveBeenCalledTimes(2);expect(JSON.stringify(result)).not.toContain('synthetic-not-real');expect(JSON.stringify(result)).not.toContain('07070707');});
 it('rollback/failed commit remain UNKNOWN without retry or activation',async()=>{const d=dependencies();d.commit.mockRejectedValue(new Error('private secret from server'));const r=await provision(approved,d);expect(r.status).toBe('COMMIT_UNKNOWN_STOP');expect(JSON.stringify(r)).not.toContain('private');expect(d.commit).toHaveBeenCalledOnce();expect(d.verifyCommitted).not.toHaveBeenCalled();expect(d.seal).toHaveBeenCalledOnce();});
 it('verification failure after commit retains sealed package and cannot claim success',async()=>{const d=dependencies();d.verifyCommitted.mockRejectedValue(new Error('connect failed'));expect(await provision(approved,d)).toMatchObject({status:'COMMITTED_VERIFICATION_BLOCKED'});});
 it('refuses password provisioning when existing credential supplied or missing attestation',()=>{expect(()=>plan({...approved,provisionPassword:true,noExistingCredential:true})).toThrow('CREDENTIAL_PLAN_REQUIRED');expect(()=>plan({...approved,chatbotUrl:undefined,provisionPassword:true})).toThrow('CREDENTIAL_PLAN_REQUIRED');});
});
it('explicit reference contains only the selected pair; malformed or missing selection never falls back',()=>{const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';expect(parseChatbotSelection(encodeChatbotSelection(a,b))).toEqual({assessmentSessionId:a,reportId:b});for(const value of ['', 'LATEST_CONSENTED',`WB1:${a}`,`WB1:${a}:${b}:extra`])expect(()=>parseChatbotSelection(value)).toThrow();});
it('notice requires real operator-supplied text and exactly ninety days',()=>{const template=JSON.parse(readFileSync('deployment/hosted/chatbot-approved-notice.template.json','utf8'));expect(chatbotNoticeSchema.safeParse(template).success).toBe(false);const notice={...template,approvalReference:'Synthetic only',recipient:'test',processingScope:'test',retention:'test',withdrawal:'test'};expect(chatbotNoticeSchema.safeParse(notice).success).toBe(true);expect(chatbotNoticeSchema.safeParse({...notice,durationSeconds:60}).success).toBe(false);});

it('CLI wrong-target failure emits neither credential nor exception payload',()=>{
 const secret='SYNTHETIC-DO-NOT-LOG';
 const run=spawnSync(process.execPath,['scripts/chatbot-provision.mjs'],{input:JSON.stringify({operatorUrl:`postgresql://postgres:${secret}@localhost:5432/postgres`}),encoding:'utf8',timeout:5000,windowsHide:true});
 expect(run.status).toBe(1);expect(run.stdout+run.stderr).not.toContain(secret);expect(JSON.parse(run.stderr)).toMatchObject({status:'PREFLIGHT_FAILED',stage:'URL_VALIDATION',code:'PROJECT_ENDPOINT_MISMATCH',mutated:false});
 expect(run.stderr).not.toContain('COMMIT_UNKNOWN');
});
it('CLI strips UTF-8 BOM on stdin and reports INPUT_INVALID on malformed JSON without leaking input',()=>{
 const secret='SYNTHETIC-BOM-SECRET';
 const bomInput='\uFEFF'+JSON.stringify({operatorUrl:`postgresql://postgres:${secret}@localhost:5432/postgres`});
 const okTargetFail=spawnSync(process.execPath,['scripts/chatbot-provision.mjs'],{input:bomInput,encoding:'utf8',timeout:5000,windowsHide:true});
 expect(okTargetFail.status).toBe(1);expect(okTargetFail.stdout+okTargetFail.stderr).not.toContain(secret);
 expect(JSON.parse(okTargetFail.stderr)).toMatchObject({status:'PREFLIGHT_FAILED',stage:'URL_VALIDATION',code:'PROJECT_ENDPOINT_MISMATCH',mutated:false});
 const badJson=spawnSync(process.execPath,['scripts/chatbot-provision.mjs'],{input:`{"operatorUrl":"${secret}"`,encoding:'utf8',timeout:5000,windowsHide:true});
 expect(badJson.status).toBe(1);expect(badJson.stdout+badJson.stderr).not.toContain(secret);
 expect(JSON.parse(badJson.stderr)).toMatchObject({status:'PREFLIGHT_FAILED',stage:'INPUT',code:'INPUT_INVALID',mutated:false});
});

// Only called by the secure interactive wrapper. No .env loading, no automatic execution on import.
import postgres from "postgres";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { PROJECT, DURATION, target, plan, assertSnapshot, snapshot, provision } from "./chatbot-provision-core.mjs";
import { failureReport } from "./chatbot-provision-diagnostics.mjs";
let stage='INPUT', mode='preflight', commitAttempted=false;
const mark=value=>{stage=value;};
let db;
const opened=[];
try {
 const chunks=[];let totalBytes=0;for await(const chunk of process.stdin){const buf=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);totalBytes+=buf.length;if(totalBytes>24000)throw Error('INPUT');chunks.push(buf);}
 const raw=Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,'');
 const input=JSON.parse(raw);mode=input.mode==='provision'?'provision':'preflight';mark('URL_VALIDATION');plan(input);
 mark('TLS_CA_LOAD');
 const ca=await readFile(new URL('../deployment/hosted/supabase-prod-ca-2021.crt',import.meta.url),'utf8');
 const connect=(url,role)=>{const client=postgres({...target(url,role),ssl:{rejectUnauthorized:true,ca},max:1,prepare:false,connect_timeout:25,idle_timeout:2,onnotice(){},debug:false,connection:{statement_timeout:15000,lock_timeout:3000,idle_in_transaction_session_timeout:20000,application_name:'wellbeing-chatbot-provision'}});opened.push(client);return client;};
 mark('CONNECT');db=connect(input.operatorUrl,'postgres');
 const verifyLogin=async url=>{
  const client=connect(url,'chatbot_app');
  try {const [r]=await client`SELECT session_user='chatbot_app' AND NOT(rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb) AS safe FROM pg_roles WHERE rolname=session_user`;if(!r?.safe)throw Error('LOGIN');}finally{await client.end({timeout:2});}
 };
 const result=await provision(input,{
  stage:mark,
  preflight:()=>db.begin('read only',async tx=>{const state=await snapshot(tx,mark);mark('SNAPSHOT_GUARDS');assertSnapshot(state);}),verifyLogin,
  seal:packageValue=>new Promise((resolve,reject)=>{
   const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./chatbot-private-store.ps1',import.meta.url))],{windowsHide:true,stdio:['pipe','pipe','pipe']});
   let output='';child.stdout.on('data',b=>output+=b);child.stderr.resume();child.on('error',()=>reject(Error('STORE')));child.on('close',code=>code===0&&output.trim()==='SEALED'?resolve():reject(Error('STORE')));child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(packageValue));
  }),
  commit:({key,password,approvalReference})=>{commitAttempted=true;return db.begin(async tx=>{
   // Serialize competing first provisioning; advisory lock alone is not sufficient.
   await tx`LOCK TABLE wb_chatbot.signer_key, wb_chatbot.release_policy IN EXCLUSIVE MODE`;
   assertSnapshot(await snapshot(tx));
   // Refuse to send key/password until parameter/statement error logging is suppressed for THIS transaction.
   await tx`SET LOCAL log_statement='none'`;
   await tx`SET LOCAL log_min_error_statement='panic'`;
   await tx`SET LOCAL log_parameter_max_length=0`;
   await tx`SET LOCAL log_parameter_max_length_on_error=0`;
   {
    const [logging]=await tx`SELECT current_setting('pgaudit.log',true) AS audit,current_setting('pgaudit.log_parameter',true) AS parameters`;
    if(logging.parameters==='on' || password && logging.audit && logging.audit!=='none')throw Error('AUDIT_LOGGING_REVIEW_REQUIRED');
   }
   if(password){
    if(!/^[a-f0-9]{64}$/.test(password))throw Error('PASSWORD_FORMAT');
    await tx`SET LOCAL password_encryption='scram-sha-256'`;
    // DDL does not support bind parameters. Only generated hex, never caller text.
    await tx.unsafe("ALTER ROLE chatbot_app PASSWORD '"+password+"'");
   }
   await tx`INSERT INTO wb_chatbot.signer_key(singleton,secret) VALUES(true,${key}::bytea)`;
   await tx`INSERT INTO wb_chatbot.release_policy(singleton,enabled,consent_duration_seconds,approval_reference) VALUES(true,false,${DURATION},${approvalReference})`;
  });},
  verifyCommitted:async (key,approval)=>{
   // Separate connection after acknowledgement. Send only SHA-256 fingerprint, never key bytes again.
   const fingerprint=createHash("sha256").update(key).digest("hex");
   const verifier=connect(input.operatorUrl,'postgres');
   try{await verifier.begin('read only',async tx=>{
    await tx`SET LOCAL log_parameter_max_length=0`;await tx`SET LOCAL log_parameter_max_length_on_error=0`;
    const [r]=await tx`SELECT (SELECT count(*)=1 AND bool_and(octet_length(secret)=32 AND encode(sha256(secret),'hex')=${fingerprint}) FROM wb_chatbot.signer_key) AND (SELECT count(*)=1 AND bool_and(NOT enabled AND consent_duration_seconds=${DURATION} AND approval_reference=${approval}) FROM wb_chatbot.release_policy) AS valid`;
    if(!r?.valid)throw Error('VERIFY');assertSnapshot(await snapshot(tx),false);
   });}finally{await verifier.end({timeout:2});}
  },
 });
 console.log(JSON.stringify({project:PROJECT,...result}));
 if(!['PREFLIGHT_PASS','DORMANT_COMMITTED_VERIFIED'].includes(result.status))process.exitCode=1;
} catch(error) {console.error(JSON.stringify(failureReport(error,mode,stage,commitAttempted)));process.exitCode=1;}
finally {await Promise.allSettled(opened.map(client=>client.end({timeout:2})));}

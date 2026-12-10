import { snapshot } from "../scripts/chatbot-provision-core.mjs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chatbotAssessmentResultV1Schema } from "@/lib/integrations/chatbot/assessment-result-contract";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const a=id(1), b=id(2), inactive=id(3);
const secret=randomBytes(32);
const websiteSecret=randomBytes(32);
let db:PGlite;
let fixtureOwner:string;

const session=(n:number)=>id(100+n), report=(n:number)=>id(200+n);
const sign=(payload:string)=>createHmac("sha256",secret).update(payload,"utf8").digest("hex");
async function assertFixtureIdentity(){
  const {rows}=await db.query<{login:string;role:string}>("SELECT session_user::text AS login, current_user::text AS role");
  expect(rows[0]).toEqual({login:fixtureOwner,role:fixtureOwner});
}
// Only this in-memory test harness impersonates synthetic fixture logins.
// The real gateway still checks session_user; never substitute a GUC or SET ROLE.
async function request(n:number, overrides:Record<string,unknown>={}, options:{badMac?:boolean; replay?:{payload:string;signature:string}; login?:string; capture?:(p:{payload:string;signature:string})=>void}={}){
  const login=options.login??"chatbot_app";
  if(!["chatbot_app","website_runtime"].includes(login))throw new Error("bad test role");
  await assertFixtureIdentity();
  try{
    // Session-level impersonation, outside the managed transaction. Avoid relying
    // on PGlite's LOCAL authorization cleanup or implicit RESET defaults.
    await db.exec("SET SESSION AUTHORIZATION "+login+";");
    return await db.transaction(async tx=>{
      const identity=await tx.query<{login:string;role:string}>("SELECT session_user::text AS login,current_user::text AS role");
      expect(identity.rows[0]).toEqual({login,role:login});
      await tx.exec("SET LOCAL TIME ZONE 'Asia/Jakarta';");
      const {rows}=await tx.query<{pid:string;tx:string;epoch:number}>("SELECT pg_backend_pid()::text AS pid, pg_current_xact_id()::text AS tx, floor(extract(epoch FROM clock_timestamp()))::int AS epoch");
      const binding=rows[0];
      const payload=JSON.stringify({aud:"wellbeing-chatbot-hosted-bofoowyzlnfhwcstlmgp-v1",sub:a,assessmentSessionId:session(n),reportId:report(n),recipient:"WELLBEING_CHATBOT_BACKEND",purpose:"PERSONAL_WELLBEING_SUPPORT",scope:"ASSESSMENT_RESULT_V1",pid:binding.pid,tx:binding.tx,iat:binding.epoch,exp:binding.epoch+30,...overrides});
      const signed=options.replay??{payload,signature:options.badMac?"0".repeat(64):sign(payload)};
      options.capture?.(signed);
      const result=await tx.query<{result:unknown}>("SELECT wb_chatbot.read_assessment_v1($1,$2) AS result",[signed.payload,signed.signature]);
      return chatbotAssessmentResultV1Schema.parse(result.rows[0].result);
    });
  }finally{
    // The fixture connection was originally authenticated as postgres (superuser).
    // Name that original role explicitly rather than using RESET SESSION AUTHORIZATION.
    if(fixtureOwner!=="postgres")throw new Error("UNEXPECTED_LOCAL_FIXTURE_OWNER");
    await db.exec("SET SESSION AUTHORIZATION 'postgres';");
    await assertFixtureIdentity();
  }
}
const denied={code:"42501",message:"CHATBOT_ACCESS_DENIED"};
const consentDenied={code:"42501",message:"CHATBOT_CONSENT_DENIED"};
beforeAll(async()=>{
  db=new PGlite({extensions:{pgcrypto}});
  const identity=await db.query<{login:string}>("SELECT session_user::text AS login");
  fixtureOwner=identity.rows[0].login;
  expect(fixtureOwner).toBe("postgres");
  const initial=await db.query<{superuser:boolean}>("SELECT rolsuper AS superuser FROM pg_roles WHERE rolname=session_user");
  expect(initial.rows[0].superuser).toBe(true);
  await assertFixtureIdentity();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE website_runtime; CREATE ROLE chatbot_app LOGIN;
    CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
    CREATE TYPE public."Role" AS ENUM ('PARTICIPANT', 'PSYCHOLOGIST', 'SUPERADMIN');
    CREATE TABLE public.users(id uuid PRIMARY KEY,role public."Role" NOT NULL,is_active boolean NOT NULL);
    CREATE TABLE public.assessment_sessions(id uuid PRIMARY KEY,participant_id uuid NOT NULL REFERENCES public.users(id),status text NOT NULL,completed_at timestamp(3),UNIQUE(id,participant_id));
    CREATE TABLE public.reports(id uuid PRIMARY KEY,assessment_session_id uuid NOT NULL UNIQUE REFERENCES public.assessment_sessions(id),status text NOT NULL,UNIQUE(id,assessment_session_id));
    CREATE TABLE public.assessment_scores(assessment_session_id uuid PRIMARY KEY REFERENCES public.assessment_sessions(id),depression_score int NOT NULL,depression_category text NOT NULL,anxiety_score int NOT NULL,anxiety_category text NOT NULL,stress_score int NOT NULL,stress_category text NOT NULL,wemwbs_score int NOT NULL);
    ALTER TABLE public.users ENABLE ROW LEVEL SECURITY; ALTER TABLE public.assessment_sessions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY; ALTER TABLE public.assessment_scores ENABLE ROW LEVEL SECURITY;
    CREATE TEMP TABLE wb_chatbot_local_fixture(id boolean);`);
  await db.query("INSERT INTO public.users VALUES ($1,'PARTICIPANT',true),($2,'PARTICIPANT',true),($3,'PARTICIPANT',false)",[a,b,inactive]);
  for(let n=1;n<=9;n++){
    const who=n===6?inactive:n===7?b:a;
    await db.query("INSERT INTO public.assessment_sessions VALUES($1,$2,$3,$4)",[session(n),who,n===8?"IN_PROGRESS":"COMPLETED",n===8?null:"2026-12-01 06:00:00"]);
    await db.query("INSERT INTO public.reports VALUES($1,$2,$3)",[report(n),session(n),n===9?"GENERATED":"PENDING"]);
    await db.query("INSERT INTO public.assessment_scores VALUES($1,10,$2,8,'MILD',16,'MILD',48)",[session(n),n===5?"NORMAL":"MILD"]);
  }
  // Use the existing synthetic website identity fixture, with hosted role/audience names.
  // No real signer key, network access or hosted database connection is used.
  const guard=readFileSync("tests/fixtures/chatbot-website-identity-stage9.sql","utf8")
    .replaceAll("wb_identity_guard_local","wb_identity_guard")
    .replaceAll("wellbeing-website-local-stage9-v1","wellbeing-hosted-bofoowyzlnfhwcstlmgp-v1");
  await db.exec(guard);
  await db.query("INSERT INTO wb_guard.signing_key VALUES(true,decode($1,'hex'))",[websiteSecret.toString("hex")]);
  // Run the exact candidate DDL and ACL verification, not the old Stage 7–9 SQL.
  // Hosted preflight, temporary guard membership and outer rollback are deliberately excluded.
  const candidate=readFileSync("deployment/hosted/chatbot-gateway-stage10c-dry-run.sql","utf8");
  const start=candidate.indexOf("CREATE SCHEMA wb_chatbot;");
  const end=candidate.indexOf("\nROLLBACK;",start);
  expect(start).toBeGreaterThan(0);expect(end).toBeGreaterThan(start);
  const ddl=candidate.slice(start,end);
  expect(ddl).toContain("DO $verify$");
  // PGlite is a local superuser fixture, so the operator-only temporary role grants
  // can use simple membership syntax. Function bodies, policies and ACL checks are unchanged.
  await db.exec(ddl.replaceAll(" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;"," TO CURRENT_USER;"));

},30000);
afterAll(async()=>{await db?.close();});

type State={grantId:string|null;status:string;expiresAt:string|null};
async function manage(op:string,n:number,opts:{sub?:string;affirmative?:boolean;expected?:string;targetReport?:string;purpose?:string;badMac?:boolean;login?:"website_runtime"|"chatbot_app"}={}):Promise<State>{
  await assertFixtureIdentity();
  try{
    const login=opts.login??"website_runtime";
    await db.exec("SET SESSION AUTHORIZATION "+login+";");
    return await db.transaction(async tx=>{
      const identity=await tx.query<{login:string;role:string}>("SELECT session_user::text AS login,current_user::text AS role");
      expect(identity.rows[0]).toEqual({login,role:login});
      const {rows}=await tx.query<{pid:string;tx:string;epoch:number}>("SELECT pg_backend_pid()::text AS pid,pg_current_xact_id()::text AS tx,floor(extract(epoch FROM clock_timestamp()))::int AS epoch");
      const binding=rows[0];
      const payload=JSON.stringify({aud:"wellbeing-hosted-bofoowyzlnfhwcstlmgp-v1",sub:opts.sub??a,pid:binding.pid,tx:binding.tx,iat:binding.epoch,exp:binding.epoch+30,purpose:opts.purpose??"interactive"});
      const mac=opts.badMac?"0".repeat(64):createHmac("sha256",websiteSecret).update(payload).digest("hex");
      await tx.query("SELECT set_config('wellbeing.claim',$1,true),set_config('wellbeing.mac',$2,true)",[payload,mac]);
      const r=await tx.query<{result:State}>("SELECT wb_chatbot.manage_consent_v1($1,$2,$3,$4,$5) AS result",[op,session(n),opts.targetReport??report(n),opts.affirmative??false,opts.expected??null]);
      return r.rows[0].result;
    });
  }finally{
    await db.exec("SET SESSION AUTHORIZATION 'postgres';");await assertFixtureIdentity();
  }
}
async function events(g:string){
  await assertFixtureIdentity();
  const r=await db.query<{action:string}>("SELECT action FROM wb_chatbot.audit_events WHERE consent_id=$1 ORDER BY occurred_at,id",[g]);return r.rows.map(x=>x.action);
}
describe.sequential("Stage 10C candidate runtime — isolated synthetic only",()=>{
  let active:State;
  it("empty policy and key fail closed; website status remains available",async()=>{
    expect(await manage("STATUS",4)).toEqual({grantId:null,status:"NONE",expiresAt:null});
    await expect(manage("GRANT",4,{affirmative:true})).rejects.toMatchObject({code:"42501",message:"CHATBOT_CONSENT_DISABLED"});
    await expect(request(4)).rejects.toMatchObject(denied);
    const {rows}=await db.query("SELECT count(*)::int AS n FROM wb_chatbot.sharing_grants");expect(rows[0]).toEqual({n:0});
  });
  it("approved synthetic policy controls grant duration; missing key denies read",async()=>{
    await db.exec("INSERT INTO wb_chatbot.release_policy VALUES(true,true,3600,'SYNTHETIC-TEST-ONLY')");
    await expect(manage("GRANT",4)).rejects.toMatchObject(consentDenied);
    await expect(manage("GRANT",7,{affirmative:true})).rejects.toMatchObject(consentDenied);
    active=await manage("GRANT",4,{affirmative:true});expect(active.status).toBe("ACTIVE");expect(active.grantId).toBeTruthy();
    const {rows}=await db.query("SELECT extract(epoch FROM expires_at-granted_at)::int AS seconds FROM wb_chatbot.sharing_grants WHERE id=$1",[active.grantId]);
    expect(rows[0]).toEqual({seconds:3600});
    await expect(request(4)).rejects.toMatchObject(denied);
    expect(await events(active.grantId!)).toEqual(["GRANTED"]);
  });
  it("separate synthetic signer enables only verified scoped reads with audit",async()=>{
    await db.query("INSERT INTO wb_chatbot.signer_key VALUES(true,decode($1,'hex'))",[secret.toString("hex")]);
    await expect(request(4,{}, {badMac:true})).rejects.toMatchObject(denied);
    await expect(request(4,{sub:b})).rejects.toMatchObject(denied);
    const result=await request(4);expect(result.subjectUserId).toBe(a);expect(result.report.reportId).toBe(report(4));
    expect(await events(active.grantId!)).toEqual(["GRANTED","ACCESSED"]);
    const {rows}=await db.query("SELECT has_table_privilege('chatbot_app','wb_chatbot.signer_key','SELECT') AS key,has_any_column_privilege('chatbot_app','public.assessment_scores','SELECT') AS scores,has_table_privilege('chatbot_app','wb_chatbot.audit_events','INSERT') AS audit");
    expect(rows[0]).toEqual({key:false,scores:false,audit:false});
  });
  it("disabled policy denies reads and new grants but still permits status and revocation",async()=>{
    await db.exec("UPDATE wb_chatbot.release_policy SET enabled=false");
    await expect(request(4)).rejects.toMatchObject(denied);
    await expect(manage("GRANT",1,{affirmative:true})).rejects.toMatchObject({code:"42501",message:"CHATBOT_CONSENT_DISABLED"});
    expect(await manage("STATUS",4)).toEqual(active);
    expect((await manage("REVOKE",4,{expected:active.grantId!})).status).toBe("REVOKED");
    expect(await events(active.grantId!)).toEqual(["GRANTED","ACCESSED","REVOKED"]);
  });
  it("re-enabling policy cannot restore a revoked grant; explicit regrant required",async()=>{
    await db.exec("UPDATE wb_chatbot.release_policy SET enabled=true");
    await expect(request(4)).rejects.toMatchObject(denied);
    const fresh=await manage("GRANT",4,{affirmative:true});expect(fresh.grantId).not.toBe(active.grantId);
    await expect(manage("REVOKE",4,{expected:active.grantId!})).rejects.toMatchObject({code:"22023",message:"CHATBOT_CONSENT_STALE"});
    expect((await request(4)).report.reportId).toBe(report(4));
  });
});

it("provision runner metadata query matches restricted fixture policies and rollback preserves configuration",async()=>{
 await db.exec(`CREATE TABLE public.assessment_answers(id uuid); ALTER TABLE public.assessment_answers ENABLE ROW LEVEL SECURITY; CREATE TABLE public.academic_periods(name text,status text,start_date date,end_date date,assessment_limit int); INSERT INTO public.academic_periods VALUES('Semester Ganjil 2026/2027','ACTIVE','2026-09-01','2027-01-31',3)`);
 const query=async(strings:TemplateStringsArray,...values:unknown[])=>{let sql=strings[0];for(let i=0;i<values.length;i++)sql+=`$${i+1}`+strings[i+1];return (await db.query(sql,values)).rows;};
 const current=await snapshot(query);
 expect(current.badPolicies).toBe(false);expect(current.badExecute).toBe(false);expect(current.badTables).toBe(false);expect(current.badAuthority).toBe(false);expect(current.unsafePaths).toBe(false);expect(current.periodOk).toBe(true);
 await expect(db.transaction(async tx=>{await tx.exec("UPDATE wb_chatbot.release_policy SET enabled=false");throw Error("synthetic rollback");})).rejects.toThrow('synthetic rollback');
 const after=await snapshot(query);expect(after.keyCount).toBe(current.keyCount);expect(after.policyCount).toBe(current.policyCount);
 const {rows}=await db.query<{enabled:boolean}>("SELECT enabled FROM wb_chatbot.release_policy");expect(rows[0].enabled).toBe(true);
});

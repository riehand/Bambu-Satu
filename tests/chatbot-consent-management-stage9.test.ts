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
const stages=["chatbot-hosted-shape-draft.sql","chatbot-restricted-gateway-stage8.sql","chatbot-website-identity-stage9.sql","chatbot-consent-management-stage9.sql"];
const session=(n:number)=>id(100+n), report=(n:number)=>id(200+n), grant=(n:number)=>id(300+n);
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
      const payload=JSON.stringify({aud:"wellbeing-chatbot-local-stage8-v1",sub:a,assessmentSessionId:session(n),reportId:report(n),recipient:"WELLBEING_CHATBOT_BACKEND",purpose:"PERSONAL_WELLBEING_SUPPORT",scope:"ASSESSMENT_RESULT_V1",pid:binding.pid,tx:binding.tx,iat:binding.epoch,exp:binding.epoch+30,...overrides});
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
    CREATE TABLE public.users(id uuid PRIMARY KEY,role text NOT NULL,is_active boolean NOT NULL);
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
  for(const f of stages)await db.exec(readFileSync("tests/fixtures/"+f,"utf8"));
  await db.query("INSERT INTO wb_chatbot.local_signer_key VALUES(true,decode($1,'hex'))",[secret.toString("hex")]);
  await db.query("INSERT INTO wb_guard.signing_key VALUES(true,decode($1,'hex'))",[websiteSecret.toString("hex")]);
  for(const n of [1,2,3,5,6,7,8,9]){
    const who=n===6?inactive:n===7?b:a;
    await db.query(`INSERT INTO wb_chatbot.sharing_grants(id,participant_id,assessment_session_id,report_id,recipient,purpose,scope,policy_version,granted_at,expires_at)
      VALUES($1,$2,$3,$4,'WELLBEING_CHATBOT_BACKEND','PERSONAL_WELLBEING_SUPPORT','ASSESSMENT_RESULT_V1','chatbot-assessment-sharing-v1',clock_timestamp()-interval '2 hours',clock_timestamp()+($5::int * interval '1 hour'))`,[grant(n),who,session(n),report(n),n===3?-1:1]);
  }
  await db.query("UPDATE wb_chatbot.sharing_grants SET revoked_at=clock_timestamp() WHERE id=$1",[grant(2)]);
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
      const payload=JSON.stringify({aud:"wellbeing-website-local-stage9-v1",sub:opts.sub??a,pid:binding.pid,tx:binding.tx,iat:binding.epoch,exp:binding.epoch+30,purpose:opts.purpose??"interactive"});
      const mac=opts.badMac?"0".repeat(64):createHmac("sha256",websiteSecret).update(payload).digest("hex");
      await tx.query("SELECT set_config('wellbeing.claim',$1,true),set_config('wellbeing.mac',$2,true)",[payload,mac]);
      const r=await tx.query<{result:State}>("SELECT wb_chatbot.manage_consent_local_v1($1,$2,$3,$4,$5) AS result",[op,session(n),opts.targetReport??report(n),opts.affirmative??false,opts.expected??null]);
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
describe.sequential("Stage 9 consent management — synthetic only",()=>{
  let first:State;
  let second:State;
  it("only website_runtime can manage; neither runtime can access storage directly",async()=>{
    for(const role of ["website_runtime","chatbot_app","anon","authenticated","service_role"]){
      const {rows}=await db.query("SELECT has_function_privilege($1,'wb_chatbot.manage_consent_local_v1(text,uuid,uuid,boolean,uuid)','EXECUTE') AS manage,has_any_column_privilege($1,'wb_chatbot.sharing_grants','SELECT') AS grants,has_table_privilege($1,'wb_chatbot.audit_events','INSERT') AS audit",[role]);
      expect(rows[0]).toEqual({manage:role==="website_runtime",grants:false,audit:false});
    }
    await expect(manage("STATUS",4,{login:"chatbot_app"})).rejects.toMatchObject({code:"42501",message:expect.stringMatching(/permission denied for function/)});
  });
  it("shows NONE and requires explicit affirmative consent",async()=>{
    expect(await manage("STATUS",4)).toEqual({grantId:null,status:"NONE",expiresAt:null});
    await expect(manage("GRANT",4)).rejects.toMatchObject(consentDenied);
    await expect(request(4)).rejects.toMatchObject(denied);
  });
  it("rejects invalid website MAC, noninteractive purpose and other user's report",async()=>{
    await expect(manage("GRANT",4,{affirmative:true,badMac:true})).rejects.toMatchObject({code:"42501",message:"Invalid database identity"});
    await expect(manage("GRANT",4,{affirmative:true,purpose:"report-finalize"})).rejects.toMatchObject(consentDenied);
    await expect(manage("GRANT",7,{affirmative:true})).rejects.toMatchObject(consentDenied);
    await expect(manage("GRANT",4,{affirmative:true,targetReport:report(1)})).rejects.toMatchObject(consentDenied);
    await expect(manage("GRANT",6,{affirmative:true,sub:inactive})).rejects.toMatchObject(consentDenied);
    await expect(manage("GRANT",8,{affirmative:true})).rejects.toMatchObject(consentDenied);
  });
  it("grants selected completed report and permits restricted chatbot read",async()=>{
    first=await manage("GRANT",4,{affirmative:true});expect(first.status).toBe("ACTIVE");expect(first.grantId).toBeTruthy();
    expect(await manage("STATUS",4)).toEqual(first);
    expect((await request(4)).report.reportId).toBe(report(4));
    expect(await events(first.grantId!)).toEqual(["GRANTED","ACCESSED"]);
  });
  it("duplicate grant does not renew expiry or append grant audit",async()=>{
    expect(await manage("GRANT",4,{affirmative:true})).toEqual(first);expect(await events(first.grantId!)).toEqual(["GRANTED","ACCESSED"]);
  });
  it("revokes and immediately denies new reads; repeat revoke is idempotent",async()=>{
    expect((await manage("REVOKE",4,{expected:first.grantId!})).status).toBe("REVOKED");
    expect((await manage("REVOKE",4,{expected:first.grantId!})).status).toBe("REVOKED");
    await expect(request(4)).rejects.toMatchObject(denied);
    expect(await events(first.grantId!)).toEqual(["GRANTED","ACCESSED","REVOKED"]);
  });
  it("explicit regrant creates a new ID and stale revoke cannot affect it",async()=>{
    second=await manage("GRANT",4,{affirmative:true});expect(second.grantId).not.toBe(first.grantId);
    await expect(manage("REVOKE",4,{expected:first.grantId!})).rejects.toMatchObject({code:"22023",message:"CHATBOT_CONSENT_STALE"});
    expect(await manage("STATUS",4)).toEqual(second);
    expect((await request(4)).report.reportId).toBe(report(4));
  });
  it("expired grant is denied and explicit regrant records expiration",async()=>{
    expect((await manage("STATUS",3)).status).toBe("EXPIRED");
    await expect(request(3)).rejects.toMatchObject(denied);
    const fresh=await manage("GRANT",3,{affirmative:true});expect(fresh.status).toBe("ACTIVE");expect(fresh.grantId).not.toBe(grant(3));
    expect(await events(grant(3))).toEqual(["GRANTED","EXPIRED"]);
  });
  it("audit failure rolls back revocation",async()=>{
    await db.exec(`CREATE FUNCTION wb_chatbot.local_fail_revoke_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='REVOKED' THEN RAISE EXCEPTION 'SYNTHETIC_REVOKE_AUDIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER local_fail_revoke_audit BEFORE INSERT ON wb_chatbot.audit_events FOR EACH ROW EXECUTE FUNCTION wb_chatbot.local_fail_revoke_audit();`);
    try{await expect(manage("REVOKE",4,{expected:second.grantId!})).rejects.toMatchObject({code:"P0001",message:"SYNTHETIC_REVOKE_AUDIT_FAILURE"});expect(await manage("STATUS",4)).toEqual(second);}
    finally{await db.exec("DROP TRIGGER local_fail_revoke_audit ON wb_chatbot.audit_events; DROP FUNCTION wb_chatbot.local_fail_revoke_audit();");}
  });
});

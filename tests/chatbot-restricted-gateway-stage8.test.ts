import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chatbotAssessmentResultV1Schema } from "@/lib/integrations/chatbot/assessment-result-contract";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const a=id(1), b=id(2), inactive=id(3);
const secret=randomBytes(32);
let db:PGlite;
let fixtureOwner:string;
const stages=["chatbot-hosted-shape-draft.sql","chatbot-restricted-gateway-stage8.sql"];
const session=(n:number)=>id(100+n), report=(n:number)=>id(200+n), grant=(n:number)=>id(300+n);
const sign=(payload:string)=>createHmac("sha256",secret).update(payload,"utf8").digest("hex");
async function assertFixtureIdentity(){
  const {rows}=await db.query<{login:string;role:string}>("SELECT session_user::text AS login, current_user::text AS role");
  expect(rows[0]).toEqual({login:fixtureOwner,role:fixtureOwner});
}
async function auditCount(n:number){
  await assertFixtureIdentity();
  const {rows}=await db.query<{n:number}>("SELECT count(*)::int AS n FROM wb_chatbot.audit_events WHERE consent_id=$1 AND action='ACCESSED'",[grant(n)]);
  return rows[0].n;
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
  for(const n of [1,2,3,5,6,7,8,9]){
    const who=n===6?inactive:n===7?b:a;
    await db.query(`INSERT INTO wb_chatbot.sharing_grants(id,participant_id,assessment_session_id,report_id,recipient,purpose,scope,policy_version,granted_at,expires_at)
      VALUES($1,$2,$3,$4,'WELLBEING_CHATBOT_BACKEND','PERSONAL_WELLBEING_SUPPORT','ASSESSMENT_RESULT_V1','chatbot-assessment-sharing-v1',clock_timestamp()-interval '2 hours',clock_timestamp()+($5::int * interval '1 hour'))`,[grant(n),who,session(n),report(n),n===3?-1:1]);
  }
  await db.query("UPDATE wb_chatbot.sharing_grants SET revoked_at=clock_timestamp() WHERE id=$1",[grant(2)]);
},30000);
afterAll(async()=>{await db?.close();});
describe.sequential("Stage 8 restricted read gateway — synthetic only",()=>{
  it("grants execute only to chatbot runtime; no direct data or key access",async()=>{
    const {rows}=await db.query<{execute:boolean;score:boolean;consent:boolean;audit:boolean;key:boolean;reader:boolean;create:boolean}>(`SELECT has_function_privilege('chatbot_app','wb_chatbot.read_assessment_v1(text,text)','EXECUTE') AS execute,
      has_any_column_privilege('chatbot_app','public.assessment_scores','SELECT') AS score,
      has_table_privilege('chatbot_app','wb_chatbot.sharing_grants','SELECT') AS consent,
      has_any_column_privilege('chatbot_app','wb_chatbot.audit_events','SELECT') AS audit,
      has_table_privilege('chatbot_app','wb_chatbot.local_signer_key','SELECT') AS key,
      pg_has_role('chatbot_app','wb_chatbot_reader_local','SET') AS reader,
      has_schema_privilege('chatbot_app','wb_chatbot','CREATE') AS create`);
    expect(rows[0]).toEqual({execute:true,score:false,consent:false,audit:false,key:false,reader:false,create:false});
    for(const role of ["anon","authenticated","service_role","website_runtime"]){
      const r=await db.query<{allowed:boolean}>("SELECT has_function_privilege($1,'wb_chatbot.read_assessment_v1(text,text)','EXECUTE') AS allowed",[role]);
      expect(r.rows[0].allowed).toBe(false);
    }
  });
  it("returns exactly V1 with PENDING PDF and records one access audit",async()=>{
    const result=await request(1);
    expect(result.subjectUserId).toBe(a);expect(result.report.status).toBe("PENDING");expect(result.completedAt).toBe("2026-12-01T06:00:00.000Z");expect(result.scores.wemwbs.totalScore).toBe(48);
    expect(await auditCount(1)).toBe(1);
  });
  it("also permits GENERATED report metadata without storage path",async()=>{expect((await request(9)).report).toEqual({reportId:report(9),status:"GENERATED"});});
  it("rejects unsigned/forged claims and wrong runtime",async()=>{
    await expect(request(1,{}, {badMac:true})).rejects.toMatchObject(denied);
    await expect(request(1,{}, {login:"website_runtime"})).rejects.toMatchObject({code:"42501",message:expect.stringMatching(/permission denied for (function read_assessment_v1|schema wb_chatbot)/)});
  });
  it("rejects wrong audience, purpose, scope or recipient",async()=>{
    for(const overrides of [{aud:"wrong"},{purpose:"training"},{scope:"RAW"},{recipient:"mobile"}])await expect(request(1,overrides)).rejects.toMatchObject(denied);
  });
  it("rejects wrong PID and expired/future signed assertions",async()=>{
    await expect(request(1,{pid:"-1"})).rejects.toMatchObject(denied);
    await expect(request(1,{iat:1,exp:2})).rejects.toMatchObject(denied);
    await expect(request(1,{iat:4102444800,exp:4102444830})).rejects.toMatchObject(denied);
  });
  it("rejects replay across transactions",async()=>{
    let replay:{payload:string;signature:string}|undefined;
    const before=await auditCount(1);
    await request(1,{}, {capture:p=>{replay=p;}});
    expect(replay).toBeDefined();
    await expect(request(1,{}, {replay})).rejects.toMatchObject(denied);
    expect(await auditCount(1)).toBe(before+1);
  });
  it("rejects cross-user and mismatched report",async()=>{
    await expect(request(7)).rejects.toMatchObject(denied);await expect(request(1,{sub:b})).rejects.toMatchObject(denied);await expect(request(1,{reportId:report(9)})).rejects.toMatchObject(denied);
  });
  it("denies absent, revoked and expired consent without access audit",async()=>{
    for(const n of [2,3,4]){await expect(request(n)).rejects.toMatchObject(denied);expect(await auditCount(n)).toBe(0);}
  });
  it("denies inconsistent score category, inactive profile, incomplete session",async()=>{
    for(const [n,overrides] of [[5,{}],[6,{sub:inactive}],[8,{}]] as const){await expect(request(n,overrides)).rejects.toMatchObject(denied);expect(await auditCount(n)).toBe(0);}
  });
  it("fails closed when access audit cannot be inserted",async()=>{
    const before=await auditCount(1);
    await db.exec(`CREATE FUNCTION wb_chatbot.local_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='ACCESSED' THEN RAISE EXCEPTION 'SYNTHETIC_AUDIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER local_fail_audit BEFORE INSERT ON wb_chatbot.audit_events FOR EACH ROW EXECUTE FUNCTION wb_chatbot.local_fail_audit();`);
    try{await expect(request(1)).rejects.toMatchObject({code:"P0001",message:"SYNTHETIC_AUDIT_FAILURE"});expect(await auditCount(1)).toBe(before);}finally{await db.exec("DROP TRIGGER local_fail_audit ON wb_chatbot.audit_events; DROP FUNCTION wb_chatbot.local_fail_audit();");}
  });
});

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fixtureId as id, syntheticQuestionSet } from "./fixtures/assessment";

let db: PGlite;
let key: Buffer;
let appointment: string;
let standalone: string;
const participant=id(200), psychologist=id(201), stranger=id(202), period=id(400), session=id(300), report=id(800), slot=id(900);
const read = (name: string) => readFileSync(`deployment/hosted/${name}.sql`, "utf8");
const patch=read("web-report-patch");
// Privileged connection only installs isolated fixtures/DDL. Every business assertion
// below changes SESSION AUTHORIZATION to the real non-superuser runtime and uses
// the original HMAC + backend PID + transaction ID identity verifier, not stubs.
async function actor<T>(subject: string, work: () => Promise<T>, validMac=true) {
 await db.exec("BEGIN; SET SESSION AUTHORIZATION website_runtime;");
 try {
  const {rows:[row]}=await db.query<{pid:number;tx:string;epoch:number}>("SELECT pg_backend_pid() AS pid,pg_current_xact_id()::text AS tx,floor(extract(epoch FROM clock_timestamp()))::integer AS epoch");
  const payload=JSON.stringify({sub:subject,aud:"wellbeing-hosted-bofoowyzlnfhwcstlmgp-v1",pid:String(row.pid),tx:row.tx,iat:row.epoch,exp:row.epoch+60,purpose:"interactive"});
  const mac=validMac ? createHmac("sha256",key).update(payload).digest("hex") : "0".repeat(64);
  await db.query("SELECT set_config('wellbeing.claim',$1,true),set_config('wellbeing.mac',$2,true)",[payload,mac]);
  const safety=await db.query("SELECT session_user,current_user,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user");
  expect(safety.rows).toEqual([{session_user:"website_runtime",current_user:"website_runtime",rolsuper:false,rolbypassrls:false}]);
  const result=await work(); await db.exec("COMMIT"); return result;
 } catch(error) { await db.exec("ROLLBACK"); throw error; }
 finally { await db.exec("RESET SESSION AUTHORIZATION"); }
}
beforeAll(async () => {
 db=new PGlite({extensions:{pgcrypto}});
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE SCHEMA chatbot;
 CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
 CREATE TABLE public._prisma_migrations(finished_at timestamptz,rolled_back_at timestamptz);
 INSERT INTO public._prisma_migrations SELECT now(),NULL FROM generate_series(1,8);`);
 // Auth issuance is outside this SQL test. Other seven historical migrations are unchanged.
 for(const name of readdirSync("prisma/migrations").filter(n=>/^20/.test(n)&&!n.includes("supabase_auth")).sort())
  await db.exec(readFileSync(`prisma/migrations/${name}/migration.sql`,"utf8"));
 await db.exec("ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;");
 for(const [uid,role] of [[participant,"PARTICIPANT"],[psychologist,"PSYCHOLOGIST"],[stranger,"PSYCHOLOGIST"]])
  await db.query("INSERT INTO users(id,full_name,email,password_hash,phone_number,role,updated_at) VALUES($1,'Synthetic SQL test',$2,'not-a-credential','0000000000',$3,now())",[uid,`${uid}@example.test`,role]);
 await db.query("INSERT INTO academic_periods(id,name,start_date,end_date,status,assessment_limit,updated_at) VALUES($1,'Synthetic','2020-01-01','2099-12-31','ACTIVE',3,now())",[period]);
 const set=syntheticQuestionSet();
 await db.query("INSERT INTO assessment_question_sets(id,version,dass_instructions,wemwbs_instructions,dass_options,wemwbs_options) VALUES($1,'SYNTHETIC','test','test',$2,$3)",[set.id,JSON.stringify(set.dassOptions),JSON.stringify(set.wemwbsOptions)]);
 for(const q of set.questions) await db.query("INSERT INTO questions(id,question_set_id,instrument,question_number,question_text,scoring_dimension,updated_at) VALUES($1,$2,$3,$4,$5,$6,now())",[q.id,set.id,q.instrument,q.questionNumber,q.questionText,q.scoringDimension]);
 await db.query("UPDATE assessment_question_sets SET is_published=true,approved_at=now(),approved_by='SYNTHETIC',dass_source='SYNTHETIC',wemwbs_licence_reference='SYNTHETIC',translation_reference='SYNTHETIC',presentation_approval_reference='SYNTHETIC' WHERE id=$1",[set.id]);
 await db.query("INSERT INTO assessment_sessions(id,participant_id,academic_period_id,question_set_id,status,processing_consent_at,processing_consent_version,updated_at) VALUES($1,$2,$3,$4,'IN_PROGRESS',now(),'synthetic',now())",[session,participant,period,set.id]);
 for(const q of set.questions) await db.query("INSERT INTO assessment_answers(id,assessment_session_id,question_id,answer_value,updated_at) VALUES($1,$2,$3,$4,now())",[id(500+q.questionNumber+(q.instrument==="WEMWBS"?21:0)),session,q.id,q.instrument==="DASS21"?0:1]);
 await db.query("INSERT INTO assessment_scores(id,assessment_session_id,depression_score,depression_category,anxiety_score,anxiety_category,stress_score,stress_category,wemwbs_score,updated_at) VALUES($1,$2,0,'NORMAL',0,'NORMAL',0,'NORMAL',14,now())",[id(700),session]);
 await db.query("INSERT INTO reports(id,assessment_session_id,updated_at) VALUES($1,$2,now())",[report,session]);
 await db.query("UPDATE assessment_sessions SET status='COMPLETED',completed_at='2026-12-02 03:04:05.123' WHERE id=$1",[session]);
 await db.query("INSERT INTO psychologist_availability(id,psychologist_id,availability_date,session_type,status,updated_at) VALUES($1,$2,current_date+7,'MORNING','AVAILABLE',now())",[slot,psychologist]);
 await db.exec("SET wellbeing.approved_hosted_ref='bofoowyzlnfhwcstlmgp'");
 await db.exec(read("gateways"));
 key=Buffer.from((await db.query<{secret:Uint8Array}>("SELECT secret FROM wb_guard.signing_key WHERE id")).rows[0].secret);
 await db.exec(read("web-report-preflight"));
},30000);
afterAll(async()=>{await db?.close();});

it("rejects gateway drift atomically, then applies the whole patch without changing PDF authorization",async()=>{
 const original=(await db.query("SELECT prosrc FROM pg_proc WHERE oid='wb_guard.booking_report_ready(uuid)'::regprocedure")).rows;
 const pdf=(await db.query("SELECT pg_get_functiondef('wb_pdf.authorize(uuid,uuid,boolean)'::regprocedure) AS definition")).rows;
 await db.exec("BEGIN; CREATE OR REPLACE FUNCTION wb_guard.booking_report_ready(target uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';");
 await expect(db.exec(patch)).rejects.toThrow(/Gateway drift/);
 await db.exec("ROLLBACK");
 expect((await db.query("SELECT prosrc FROM pg_proc WHERE oid='wb_guard.booking_report_ready(uuid)'::regprocedure")).rows).toEqual(original);
 expect((await db.query("SELECT to_regprocedure('wb_guard.web_report(uuid,uuid)') IS NULL AS absent")).rows).toEqual([{absent:true}]);
 await db.exec(patch);
 expect((await db.query("SELECT pg_get_functiondef('wb_pdf.authorize(uuid,uuid,boolean)'::regprocedure) AS definition")).rows).toEqual(pdf);
});
it("preserves narrow score privileges, authority owners, schema ACL and operator membership",async()=>{
 for(const role of ["wb_consent","wb_display_projection"]){
  expect((await db.query("SELECT has_column_privilege($1,'public.assessment_scores','assessment_session_id','SELECT') AS association,has_column_privilege($1,'public.assessment_scores','depression_score','SELECT') AS clinical",[role])).rows).toEqual([{association:true,clinical:false}]);
 }
 expect((await db.query("SELECT proowner::regrole::text AS owner FROM pg_proc WHERE oid='wb_guard.web_report(uuid,uuid)'::regprocedure")).rows).toEqual([{owner:"wb_pdf_access"}]);
 expect((await db.query("SELECT has_schema_privilege('wb_pdf_access','wb_guard','CREATE') AS allowed")).rows).toEqual([{allowed:false}]);
 expect((await db.query("SELECT count(*)::integer AS n FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole)")).rows).toEqual([{n:0}]);
});
it("books a completed PENDING web report using the unchanged restricted booking authority",async()=>{
 const result=await actor(participant,()=>db.query<{data:{appointmentId:string}}>("SELECT wb_guard.book_appointment($1,$2,$3,$4,true,NULL) AS data",[psychologist,session,report,slot]));
 appointment=result.rows[0].data.appointmentId;
 expect(appointment).toBeTruthy();
 expect((await actor(participant,()=>db.query("SELECT status,file_path_or_object_key FROM reports WHERE id=$1",[report]))).rows).toEqual([{status:"PENDING",file_path_or_object_key:null}]);
});
it("grants standalone consent without clinical SELECT for wb_consent",async()=>{
 standalone=(await actor(participant,()=>db.query<{id:string}>("SELECT wb_guard.grant_consent($1,$2,NULL,true) AS id",[report,psychologist]))).rows[0].id;
 expect(standalone).toBeTruthy();
});
it("discovers the appointment using actual display-role RLS, without participant-only helper",async()=>{
 const result=await actor(psychologist,()=>db.query<{data:Array<{reportAccess:{status:string}}>}>('SELECT wb_guard.appointment_views($1) AS data',[appointment]));
 expect(result.rows[0].data[0].reportAccess.status).toBe("AVAILABLE");
 expect((await actor(stranger,()=>db.query<{data:unknown[]}>("SELECT wb_guard.appointment_views($1) AS data",[appointment]))).rows[0].data).toEqual([]);
});
it("discloses authorized scores, records audit, serializes UTC independently of session timezone",async()=>{
 const result=await actor(psychologist,async()=>{
  await db.exec("SET LOCAL TIME ZONE 'Asia/Jakarta'");
  expect((await db.query("SELECT wb_guard.subject() AS id")).rows).toEqual([{id:psychologist}]);
  return db.query<{data:{id:string;assessmentDate:string;scores:unknown}}>("SELECT wb_guard.web_report($1,$2) AS data",[report,appointment]);
 });
 expect(result.rows[0].data.id).toBe(report);
 expect(result.rows[0].data.assessmentDate).toBe("2026-12-02T03:04:05.123Z");
 expect(JSON.stringify(result.rows)).not.toContain("file_path");
 expect((await actor(participant,()=>db.query("SELECT count(*)::integer AS n FROM consent_audit_events WHERE action='ACCESSED'"))).rows).toEqual([{n:1}]);
});
it("denies unsigned identities, unassigned psychologists and scope mismatch",async()=>{
 await expect(actor(psychologist,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,appointment]),false)).rejects.toMatchObject({code:"42501"});
 await expect(actor(stranger,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,appointment]))).rejects.toMatchObject({code:"42501"});
 await expect(actor(psychologist,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,id(999)]))).rejects.toMatchObject({code:"42501"});
});
it("revokes both grants through the actual gateway and denies subsequent disclosure",async()=>{
 await actor(participant,async()=>{
  const grants=await db.query<{id:string}>("SELECT id FROM consents WHERE report_id=$1",[report]);
  for(const grant of grants.rows)await db.query("SELECT wb_guard.revoke_consent($1)",[grant.id]);
 });
 await expect(actor(psychologist,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,appointment]))).rejects.toMatchObject({code:"42501"});
 const result=await actor(psychologist,()=>db.query<{data:Array<{reportAccess:{status:string}}>}>("SELECT wb_guard.appointment_views($1) AS data",[appointment]));
 expect(result.rows[0].data[0].reportAccess.status).toBe("CONSENT_UNAVAILABLE");
});

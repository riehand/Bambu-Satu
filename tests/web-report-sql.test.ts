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
const participant=id(200), psychologist=id(201), stranger=id(202), otherParticipant=id(203), period=id(400), session=id(300), report=id(800), slot=id(900);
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
 for(const [uid,role] of [[participant,"PARTICIPANT"],[psychologist,"PSYCHOLOGIST"],[stranger,"PSYCHOLOGIST"],[otherParticipant,"PARTICIPANT"]])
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


it("implements pending approval, atomic cancellation/rejection, isolated consent expiry and safe retries under restricted grants", async () => {
 // Fixture/DDL only. All application mutations below still use the signed runtime actor.
 await db.exec("SET SESSION AUTHORIZATION postgres");
 // Reproduce the revised Supabase operator membership baseline in this ephemeral
 // fixture only. Business assertions continue to execute as signed website_runtime.
 // PGlite's initial postgres is the bootstrap superuser. Supabase has a separate
 // operator postgres; model that distinction so ADMIN grants do not form a cycle.
 await db.exec(`CREATE ROLE fixture_setup SUPERUSER NOLOGIN;
 SET SESSION AUTHORIZATION fixture_setup;
 ALTER ROLE postgres RENAME TO fixture_bootstrap;
 CREATE ROLE postgres SUPERUSER NOLOGIN;
 CREATE ROLE supabase_admin NOSUPERUSER NOLOGIN;
 GRANT wb_booking,wb_consent,wb_display_projection,wb_identity_guard TO supabase_admin WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
 SET SESSION AUTHORIZATION supabase_admin;
 GRANT wb_booking,wb_consent,wb_display_projection,wb_identity_guard TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
 SET SESSION AUTHORIZATION postgres;
 ALTER FUNCTION wb_guard.d_expire(uuid) OWNER TO postgres;`);
 await db.exec(read("appointment-lifecycle"));
 const secondSlot=id(901);
 await db.query("INSERT INTO psychologist_availability(id,psychologist_id,availability_date,session_type,status,updated_at) VALUES($1,$2,current_date+8,'MORNING','AVAILABLE',now())",[secondSlot,psychologist]);
 // Exact cutoff predicate is tested as its actual NOLOGIN authority, never as superuser.
 await db.exec("SET SESSION AUTHORIZATION wb_booking");
 const boundary=await db.query("SELECT wb_guard.cancellation_allowed('PARTICIPANT','PENDING','2030-01-02 09:00+07','2030-01-01 09:00+07') AS exact, wb_guard.cancellation_allowed('PARTICIPANT','CONFIRMED','2030-01-02 09:00+07','2030-01-01 09:00:00.001+07') AS late, wb_guard.cancellation_allowed('PARTICIPANT','COMPLETED','2030-01-02 09:00+07','2030-01-01 08:00+07') AS terminal");
 expect(boundary.rows).toEqual([{exact:true,late:false,terminal:false}]);
 const request=()=>actor(participant,()=>db.query<{data:{appointmentId:string;status:string}}>("SELECT wb_guard.request_appointment($1,$2,$3,$4,true,NULL) AS data",[psychologist,session,report,secondSlot]));
 const created=(await request()).rows[0].data;
 expect(created.status).toBe("PENDING");
 const target=created.appointmentId;
 const act=(subject:string,operation:string,reason:string|null=null)=>actor(subject,()=>db.query("SELECT wb_guard.appointment_action($1,$2,$3)",[target,operation,reason]));
 await expect(request()).rejects.toThrow(/SLOT_NOT_AVAILABLE/);
 const pending=(await actor(psychologist,()=>db.query<{data:Array<{status:string;consultationSession:unknown;canAccept:boolean}>}>("SELECT wb_guard.appointment_views($1) AS data",[target]))).rows[0].data[0];
 expect(pending).toMatchObject({status:"PENDING",consultationSession:null,canAccept:true});
 // Scenario H: two genuine unrelated identities under original grants/RLS/HMAC.
 // These accounts exist only in the in-memory fixture, never hosted Auth.
 for (const unrelated of [otherParticipant,stranger]) {
  for (const operation of ["ACCEPT","REJECT","CANCEL"]) {
   await expect(act(unrelated,operation,"Synthetic denial check")).rejects.toMatchObject({code:"42501"});
  }
  expect((await actor(unrelated,()=>db.query<{data:unknown[]}>("SELECT wb_guard.appointment_views($1) AS data",[target]))).rows[0].data).toEqual([]);
  expect((await actor(unrelated,()=>db.query("SELECT id FROM appointments WHERE id=$1",[target]))).rows).toEqual([]);
  await expect(actor(unrelated,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,target]))).rejects.toMatchObject({code:"42501"});
 }
 expect((await actor(participant,()=>db.query("SELECT status FROM appointments WHERE id=$1",[target]))).rows).toEqual([{status:"PENDING"}]);
 await expect(act(participant,"ACCEPT")).rejects.toMatchObject({code:"42501"});
 await act(psychologist,"ACCEPT");
 await act(psychologist,"ACCEPT"); // lost response retry cannot create another consultation
 expect((await actor(participant,()=>db.query("SELECT count(*)::int AS n FROM consultation_sessions WHERE appointment_id=$1",[target]))).rows).toEqual([{n:1}]);
 for (const unrelated of [otherParticipant,stranger]) {
  await expect(act(unrelated,"CANCEL","Synthetic denial check")).rejects.toMatchObject({code:"42501"});
  await expect(actor(unrelated,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,target]))).rejects.toMatchObject({code:"42501"});
 }
 expect((await actor(participant,()=>db.query("SELECT status FROM appointments WHERE id=$1",[target]))).rows).toEqual([{status:"CONFIRMED"}]);
 await expect(act(psychologist,"CANCEL","   ")).rejects.toThrow(/CANCELLATION_REASON_REQUIRED/);
 const independent=(await actor(participant,()=>db.query<{id:string}>("SELECT wb_guard.grant_consent($1,$2,NULL,true) AS id",[report,psychologist]))).rows[0].id;
 // Fault injection is confined to the ephemeral fixture; expiry failure must roll back everything.
 await db.exec("SET SESSION AUTHORIZATION postgres; CREATE FUNCTION public.fail_lifecycle_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='EXPIRED' THEN RAISE EXCEPTION 'fixture audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_lifecycle_audit BEFORE INSERT ON public.consent_audit_events FOR EACH ROW EXECUTE FUNCTION public.fail_lifecycle_audit()");
 await expect(act(participant,"CANCEL")).rejects.toThrow(/fixture audit failure/);
 expect((await actor(participant,()=>db.query("SELECT status FROM appointments WHERE id=$1",[target]))).rows).toEqual([{status:"CONFIRMED"}]);
 await db.exec("SET SESSION AUTHORIZATION postgres; DROP TRIGGER fail_lifecycle_audit ON public.consent_audit_events; DROP FUNCTION public.fail_lifecycle_audit()");
 await act(participant,"CANCEL");
 await act(participant,"CANCEL");
 // Repeated cancellation must not append a second expiry event.
 expect((await actor(participant,()=>db.query("SELECT count(*)::int AS n FROM consent_audit_events e JOIN consents c ON c.id=e.consent_id WHERE c.appointment_id=$1 AND e.action='EXPIRED'",[target]))).rows).toEqual([{n:1}]);
 await expect(act(psychologist,"ACCEPT")).rejects.toThrow(/APPOINTMENT_STATE_CONFLICT/);
 const grants=(await actor(participant,()=>db.query<{appointment_id:string|null;expired:boolean}>("SELECT appointment_id,expired_at IS NOT NULL AS expired FROM consents WHERE appointment_id=$1 OR id=$2",[target,independent]))).rows;
 expect(grants.some(g=>g.appointment_id===target && g.expired)).toBe(true);
 expect(grants.some(g=>g.appointment_id===null && !g.expired)).toBe(true);
 const next=(await request()).rows[0].data; // proves eligible slot reopened
 await act(participant,"CANCEL"); // stale retry must not release the new reservation
 await expect(request()).rejects.toThrow(/SLOT_NOT_AVAILABLE/);
 await actor(psychologist,()=>db.query("SELECT wb_guard.appointment_action($1,'REJECT',NULL)",[next.appointmentId]));
 await actor(psychologist,()=>db.query("SELECT wb_guard.appointment_action($1,'REJECT',NULL)",[next.appointmentId]));
 const last=(await request()).rows[0].data;
 await db.exec("SET SESSION AUTHORIZATION postgres");
 await db.query("UPDATE appointments SET scheduled_start_at=clock_timestamp()+interval '23 hours',scheduled_end_at=clock_timestamp()+interval '25 hours' WHERE id=$1",[last.appointmentId]);
 await expect(actor(participant,()=>db.query("SELECT wb_guard.appointment_action($1,'CANCEL',NULL)",[last.appointmentId]))).rejects.toThrow(/CANCELLATION_DEADLINE_PASSED/);
 await actor(psychologist,()=>db.query("SELECT wb_guard.appointment_action($1,'CANCEL','  Berhalangan  ')",[last.appointmentId]));
 const cancelled=(await actor(participant,()=>db.query<{data:Array<{cancellationReason:string;status:string}>}>("SELECT wb_guard.appointment_views($1) AS data",[last.appointmentId]))).rows[0].data[0];
 expect(cancelled).toMatchObject({status:"CANCELLED",cancellationReason:"Berhalangan"});
 // A past pending request may be rejected but its slot must never reopen.
 const past=(await request()).rows[0].data;
 await db.exec("SET SESSION AUTHORIZATION postgres");
 await db.query("UPDATE appointments SET scheduled_start_at=clock_timestamp()-interval '1 hour',scheduled_end_at=clock_timestamp()+interval '1 hour' WHERE id=$1",[past.appointmentId]);
 await actor(psychologist,()=>db.query("SELECT wb_guard.appointment_action($1,'REJECT',NULL)",[past.appointmentId]));
 expect((await actor(psychologist,()=>db.query("SELECT status FROM psychologist_availability WHERE id=$1",[secondSlot]))).rows).toEqual([{status:"BOOKED"}]);
 // Expired appointment grants do not authorize; the standalone grant remains independently valid.
 await actor(participant,()=>db.query("SELECT wb_guard.revoke_consent($1)",[independent]));
 await expect(actor(psychologist,()=>db.query("SELECT wb_guard.web_report($1,$2)",[report,target]))).rejects.toMatchObject({code:"42501"});
},30000);


it("Phase 5 restricted lifecycle and human chat preserve scoped identity, idempotency and terminal privacy", async () => {
 await db.exec("SET SESSION AUTHORIZATION postgres");
 await db.exec(read("consultation-chat"));
 const slot5=id(905);
 await db.query("INSERT INTO psychologist_availability(id,psychologist_id,availability_date,session_type,status,updated_at) VALUES($1,$2,current_date+10,'MORNING','AVAILABLE',now())",[slot5,psychologist]);
 const result=await actor(participant,()=>db.query<{data:{appointmentId:string}}>("SELECT wb_guard.request_appointment($1,$2,$3,$4,true,NULL) AS data",[psychologist,session,report,slot5]));
 const target=result.rows[0].data.appointmentId;
 const transition=(subject:string,action:string)=>actor(subject,()=>db.query("SELECT wb_guard.transition_consultation($1,$2)",[target,action]));
 await expect(transition(participant,"participant-check-in")).rejects.toThrow(/CONSULTATION_TERMINAL/);
 await actor(psychologist,()=>db.query("SELECT wb_guard.appointment_action($1,'ACCEPT',NULL)",[target]));
 await expect(transition(participant,"participant-check-in")).rejects.toThrow(/CONSULTATION_NOT_OPEN/);
 // Test clock fixture only: no hosted data or database clock is changed.
 await db.exec("SET SESSION AUTHORIZATION postgres");
 await db.query("UPDATE appointments SET scheduled_start_at=clock_timestamp()-interval '1 minute',scheduled_end_at=clock_timestamp()+interval '119 minutes' WHERE id=$1",[target]);
 await db.query("UPDATE consultation_sessions s SET scheduled_start_at=a.scheduled_start_at,scheduled_end_at=a.scheduled_end_at FROM appointments a WHERE a.id=s.appointment_id AND a.id=$1",[target]);
 for(const unrelated of [stranger,otherParticipant]) await expect(transition(unrelated,"participant-check-in")).rejects.toMatchObject({code:"42501"});
 await transition(participant,"participant-check-in");
 const first=(await actor(participant,()=>db.query("SELECT participant_checked_in_at FROM consultation_sessions WHERE appointment_id=$1",[target]))).rows;
 await transition(participant,"participant-check-in");
 expect((await actor(participant,()=>db.query("SELECT participant_checked_in_at FROM consultation_sessions WHERE appointment_id=$1",[target]))).rows).toEqual(first);
 await expect(transition(psychologist,"start")).rejects.toThrow(/CHECK_INS_REQUIRED/);
 await transition(psychologist,"psychologist-check-in"); await transition(psychologist,"start"); await transition(psychologist,"start");
 const send=(subject:string,client:string,body:string)=>actor(subject,()=>db.query<{data:{id:string;replayed:boolean}}>("SELECT wb_guard.send_message($1,$2,$3) AS data",[target,client,body]));
 const sent=(await send(participant,id(950),"Synthetic nonclinical message")).rows[0].data;
 expect((await send(participant,id(950),"Synthetic nonclinical message")).rows[0].data).toMatchObject({id:sent.id,replayed:true});
 await expect(send(participant,id(950),"Different content")).rejects.toThrow(/IDEMPOTENCY_CONFLICT/);
 for(const unrelated of [stranger,otherParticipant]) await expect(send(unrelated,id(951),"Denied")).rejects.toMatchObject({code:"42501"});
 const messages=await actor(psychologist,async()=>{ await db.exec("SET LOCAL TIME ZONE 'Asia/Jakarta'"); return db.query<{data:{items:Array<{body:string;own:boolean;createdAt:string}>}}>("SELECT wb_guard.read_messages($1) AS data",[target]); });
 expect(messages.rows[0].data.items).toHaveLength(1);
 expect(messages.rows[0].data.items[0]).toMatchObject({body:"Synthetic nonclinical message",own:false});
 expect(messages.rows[0].data.items[0].createdAt).toMatch(/Z$/);
 await expect(transition(participant,"end")).rejects.toMatchObject({code:"42501"});
 const independent=(await actor(participant,()=>db.query<{id:string}>("SELECT wb_guard.grant_consent($1,$2,NULL,true) AS id",[report,psychologist]))).rows[0].id;
 await transition(psychologist,"end"); await transition(psychologist,"end");
 expect((await actor(participant,()=>db.query("SELECT status,ended_by,end_reason FROM consultation_sessions WHERE appointment_id=$1",[target]))).rows).toEqual([{status:"COMPLETED",ended_by:"PSYCHOLOGIST",end_reason:"PSYCHOLOGIST_COMPLETED"}]);
 await expect(send(participant,id(952),"After close")).rejects.toThrow(/CHAT_CLOSED/);
 await expect(actor(psychologist,()=>db.query("SELECT wb_guard.read_messages($1)",[target]))).rejects.toThrow(/CHAT_CLOSED/);
 expect((await actor(participant,()=>db.query("SELECT expired_at IS NULL AS active FROM consents WHERE id=$1",[independent]))).rows).toEqual([{active:true}]);
 expect((await actor(participant,()=>db.query("SELECT count(*)::int AS n FROM consent_audit_events e JOIN consents c ON c.id=e.consent_id WHERE c.appointment_id=$1 AND e.action='EXPIRED'",[target]))).rows).toEqual([{n:1}]);
},30000);


it("Phase 5 uses database time for early check-in, late/no-show and automatic end without reopening", async () => {
 const create = async (n:number) => {
  await db.exec("SET SESSION AUTHORIZATION postgres");
  const availability=id(n);
  await db.query("INSERT INTO psychologist_availability(id,psychologist_id,availability_date,session_type,status,updated_at) VALUES($1,$2,current_date+$3::integer,'MORNING','AVAILABLE',now())",[availability,psychologist,n-880]);
  const target=(await actor(participant,()=>db.query<{data:{appointmentId:string}}>("SELECT wb_guard.request_appointment($1,$2,$3,$4,true,NULL) AS data",[psychologist,session,report,availability]))).rows[0].data.appointmentId;
  await actor(psychologist,()=>db.query("SELECT wb_guard.appointment_action($1,'ACCEPT',NULL)",[target]));
  return target;
 };
 const timing = async (target:string,minutes:number) => {
  await db.exec("SET SESSION AUTHORIZATION postgres");
  await db.query("WITH t AS MATERIALIZED(SELECT date_trunc('milliseconds',clock_timestamp()) AS at) UPDATE appointments SET scheduled_start_at=t.at+make_interval(mins=>$2::integer),scheduled_end_at=t.at+make_interval(mins=>$2::integer)+interval '2 hours' FROM t WHERE id=$1",[target,minutes]);
  await db.query("UPDATE consultation_sessions s SET scheduled_start_at=a.scheduled_start_at,scheduled_end_at=a.scheduled_end_at FROM appointments a WHERE a.id=s.appointment_id AND a.id=$1",[target]);
 };
 const checkin=await create(906); await timing(checkin,9);
 await actor(participant,()=>db.query("SELECT wb_guard.transition_consultation($1,'participant-check-in')",[checkin]));
 await actor(psychologist,()=>db.query("SELECT wb_guard.transition_consultation($1,'psychologist-check-in')",[checkin]));
 await expect(actor(psychologist,()=>db.query("SELECT wb_guard.transition_consultation($1,'start')",[checkin]))).rejects.toThrow(/CONSULTATION_NOT_OPEN/);
 await timing(checkin,-121);
 await actor(participant,()=>db.query("SELECT wb_guard.refresh_consultations()"));
 expect((await actor(participant,()=>db.query("SELECT status,ended_by,end_reason FROM consultation_sessions WHERE appointment_id=$1",[checkin]))).rows).toEqual([{status:"CLOSED",ended_by:"SYSTEM",end_reason:"SCHEDULED_END_REACHED"}]);
 const absent=await create(907); await timing(absent,-6);
 await actor(participant,()=>db.query("SELECT wb_guard.refresh_consultations()"));
 expect((await actor(participant,()=>db.query("SELECT status FROM consultation_sessions WHERE appointment_id=$1",[absent]))).rows).toEqual([{status:"PSYCHOLOGIST_LATE"}]);
 await timing(absent,-16);
 await actor(participant,()=>db.query("SELECT wb_guard.refresh_consultations()"));
 await actor(participant,()=>db.query("SELECT wb_guard.refresh_consultations()"));
 expect((await actor(participant,()=>db.query("SELECT status,ended_by,end_reason FROM consultation_sessions WHERE appointment_id=$1",[absent]))).rows).toEqual([{status:"NO_SHOW",ended_by:"SYSTEM",end_reason:"PSYCHOLOGIST_NO_SHOW"}]);
 expect((await actor(participant,()=>db.query("SELECT status FROM appointments WHERE id=$1",[absent]))).rows).toEqual([{status:"NO_SHOW"}]);
 await actor(psychologist,()=>db.query("SELECT wb_guard.transition_consultation($1,'start')",[absent]));
 expect((await actor(participant,()=>db.query("SELECT status FROM appointments WHERE id=$1",[absent]))).rows).toEqual([{status:"NO_SHOW"}]);
 expect((await actor(participant,()=>db.query("SELECT count(*)::int AS n FROM consent_audit_events e JOIN consents c ON c.id=e.consent_id WHERE c.appointment_id=$1 AND e.action='EXPIRED'",[absent]))).rows).toEqual([{n:1}]);
},30000);

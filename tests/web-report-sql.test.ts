import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fixtureId as id, syntheticQuestionSet } from "./fixtures/assessment";

let db: PGlite;
let key: Buffer;
let phase6OperatorFixture = false;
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
 finally { await db.exec(phase6OperatorFixture ? "SET SESSION AUTHORIZATION fixture_setup" : "SET SESSION AUTHORIZATION postgres"); }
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

const admin=id(204), inactiveAdmin=id(205);
it("Phase 6 manual patch preserves prior gateways and restricts admin operations to active signed SUPERADMIN",async()=>{
 await db.exec("SET SESSION AUTHORIZATION postgres");
 for(const [uid,active] of [[admin,true],[inactiveAdmin,false]] as const) await db.query("INSERT INTO users(id,full_name,email,password_hash,phone_number,role,is_active,updated_at) VALUES($1,'Admin synthetic',$2,'not-a-credential','0000000000','SUPERADMIN',$3,now())",[uid,`${uid}@example.test`,active]);
 // Match the Supabase bootstrap name while preserving existing authority owners.
 // This is embedded PostgreSQL, not proof from a native hosted PG17 server.
 await db.exec(`SET SESSION AUTHORIZATION fixture_setup;
 ALTER ROLE supabase_admin RENAME TO fixture_membership_issuer;
 ALTER ROLE fixture_bootstrap RENAME TO supabase_admin;
 SET SESSION AUTHORIZATION fixture_membership_issuer;
 REVOKE wb_identity_guard FROM postgres GRANTED BY CURRENT_USER RESTRICT;
 SET SESSION AUTHORIZATION supabase_admin;
 GRANT wb_identity_guard TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
 ALTER ROLE postgres NOSUPERUSER NOBYPASSRLS CREATEROLE;
 ALTER TABLE public.users OWNER TO postgres;
 ALTER TABLE public.academic_periods OWNER TO postgres;
 ALTER TABLE public.assessment_sessions OWNER TO postgres;
 ALTER TABLE public.appointments OWNER TO postgres;
 ALTER TABLE public.consultation_sessions OWNER TO postgres;
 ALTER TABLE public.psychologist_profiles OWNER TO postgres;
 ALTER TABLE public.psychologist_availability OWNER TO postgres;
 GRANT CREATE ON SCHEMA public TO postgres;
 GRANT USAGE ON SCHEMA wb_guard,wb_pdf TO postgres;
 SET SESSION AUTHORIZATION postgres;`);
 phase6OperatorFixture=true;
 expect((await db.query("SELECT rolsuper,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname=current_user")).rows).toEqual([{rolsuper:false,rolcreaterole:true,rolbypassrls:false}]);
 const phase6Patch=read("superadmin-management");
 // Both early unexpected grants and late runtime access must roll back, not weaken guards.
 const injectedGrant="GRANT wb_admin_management TO website_runtime WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;";
 const roleCreation="CREATE ROLE wb_admin_management NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;";
 for(const [badPatch,message] of [
  [phase6Patch.replace(roleCreation,roleCreation+"\n"+injectedGrant),'Unexpected automatic membership'],
  [phase6Patch.replace('REVOKE wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;', 'REVOKE wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;\n'+injectedGrant),'Authority not isolated'],
 ] as const){
  await expect(db.exec(badPatch)).rejects.toThrow(message);
  await db.exec('ROLLBACK');
  expect((await db.query("SELECT to_regrole('wb_admin_management') AS authority,to_regrole('wb_admin_locker') AS locker,to_regclass('wb_guard.admin_events') AS audit")).rows).toEqual([{authority:null,locker:null,audit:null}]);
 }
 await db.exec(phase6Patch);
 expect((await db.query("SELECT proconfig FROM pg_proc WHERE oid='wb_guard.admin_lock()'::regprocedure")).rows[0]).toMatchObject({proconfig:expect.arrayContaining(['lock_timeout=2s'])});
 const memberships=(await db.query("SELECT r.rolname AS authority,m.rolname AS member,g.rolname AS grantor,a.admin_option,a.inherit_option,a.set_option FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor WHERE r.rolname IN('wb_admin_management','wb_admin_locker') ORDER BY r.rolname")).rows;
 expect(memberships).toEqual(['wb_admin_locker','wb_admin_management'].map(authority=>({authority,member:'postgres',grantor:'supabase_admin',admin_option:true,inherit_option:false,set_option:false})));
 expect((await db.query("SELECT pg_has_role('postgres','wb_admin_management','SET') AS operator_set,pg_has_role('postgres','wb_admin_locker','USAGE') AS operator_inherit,pg_has_role('website_runtime','wb_admin_management','MEMBER') AS runtime_member,pg_has_role('website_runtime','wb_admin_locker','SET') AS runtime_set")).rows).toEqual([{operator_set:false,operator_inherit:false,runtime_member:false,runtime_set:false}]);
 await db.exec('SET SESSION AUTHORIZATION fixture_setup');
 for(const subject of [participant,psychologist,inactiveAdmin]) await expect(actor(subject,()=>db.query("SELECT wb_guard.admin_management('users','{}')"))).rejects.toThrow();
 await expect(actor(admin,()=>db.query("SELECT wb_guard.admin_management('users','{}')"),false)).rejects.toThrow();
 const call=(action:string,q:object)=>actor(admin,()=>db.query<{v: Record<string,unknown>}>("SELECT wb_guard.admin_management($1,$2::jsonb) AS v",[action,JSON.stringify(q)]));
 const users=(await call('users',{role:'PARTICIPANT',limit:1})).rows[0].v;
 expect(users.items).toHaveLength(1);expect(users.nextCursor).toBeTruthy();
 expect(Object.keys((users.items as object[])[0]).sort()).toEqual(['active','createdAt','id','name','role','userType']);
 expect((await call('users',{role:'PARTICIPANT',limit:1,cursor:users.nextCursor})).rows[0].v.items).toHaveLength(1);
 expect((await call('user',{id:participant})).rows[0].v.role).toBe('PARTICIPANT');
 await expect(call('users',{role:'OWNER'})).rejects.toThrow();
 await expect(call('users',{limit:10000})).rejects.toThrow();
 await expect(call('users',{clinical:true})).rejects.toThrow();
 for(const table of ['assessment_scores','assessment_answers','consultation_messages','consent_audit_events']) expect((await db.query("SELECT has_table_privilege('wb_admin_management',$1,'SELECT') AS allowed",['public.'+table])).rows).toEqual([{allowed:false}]);
 expect((await db.query("SELECT has_column_privilege('wb_admin_management','public.users','password_hash','SELECT') AS allowed")).rows).toEqual([{allowed:false}]);
 await expect(actor(admin,()=>db.query('SELECT * FROM wb_guard.admin_events'))).rejects.toThrow();
 await expect(actor(admin,()=>db.query('SELECT wb_guard.web_report($1,NULL)',[report]))).rejects.toThrow();
 await expect(actor(admin,()=>db.query('SELECT wb_guard.read_messages($1)',[appointment]))).rejects.toThrow();
},30000);
it("Phase 6 admin projections are bounded, nonclinical and monitoring never finalizes sessions",async()=>{
 const call=(action:string,q:object)=>actor(admin,()=>db.query<{v: Record<string,unknown>}>("SELECT wb_guard.admin_management($1,$2::jsonb) AS v",[action,JSON.stringify(q)]));
 const now=(await db.query<{d:string}>("SELECT to_char(clock_timestamp() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS d")).rows[0].d;
 const q={from:now,to:now};
 const before=(await db.query('SELECT id,status,ended_at FROM consultation_sessions ORDER BY id')).rows;
 const overview=(await call('overview',q)).rows[0].v;expect(overview.totalParticipants).toBe(2);expect(overview.clinicalIndicatorsEnabled).toBe(false);expect(overview.activePeriod).toBeTruthy();
 const psy=(await call('psychologists',{...q,limit:1})).rows[0].v;expect(psy.items).toHaveLength(1);expect(psy.nextCursor).toBeTruthy();
 const appointments=(await call('appointments',{...q,limit:1})).rows[0].v;expect(Array.isArray(appointments.items)).toBe(true);
 for(const row of appointments.items as object[]) expect(Object.keys(row).sort()).toEqual(['consultationStatus','psychologistName','scheduledEndAt','scheduledStartAt','status','storedStatus']);
 if(appointments.nextCursor) expect((await call('appointments',{...q,limit:1,cursor:appointments.nextCursor})).rows[0].v.items).toBeDefined();
 expect((await db.query('SELECT id,status,ended_at FROM consultation_sessions ORDER BY id')).rows).toEqual(before);
 expect((await call('periods',{})).rows[0].v.canCreate).toBe(true);
 await expect(call('overview',{from:'2020-01-01',to:'2030-01-01'})).rejects.toThrow();
});
it("Phase 6 inactive period creation audits atomically without activating or altering usage",async()=>{
 const command={name:'Phase 6 synthetic inactive',startDate:'2100-01-01',endDate:'2100-06-30',assessmentLimit:4};
 const call=(action:string,q:object)=>actor(admin,()=>db.query<{v: Record<string,unknown>}>("SELECT wb_guard.admin_management($1,$2::jsonb) AS v",[action,JSON.stringify(q)]));
 const before=(await db.query('SELECT id,status,completed_at FROM assessment_sessions ORDER BY id')).rows;
 const made=(await call('create-period',command)).rows[0].v;expect(made.status).toBe('INACTIVE');expect(made.assessmentLimit).toBe(4);
 await expect(call('create-period',command)).rejects.toThrow(/PERIOD_DUPLICATE/);
 await expect(call('create-period',{...command,status:'ACTIVE'})).rejects.toThrow();
 const today=(await db.query<{d:string}>("SELECT to_char(clock_timestamp() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS d")).rows[0].d;
 const audit=(await call('audit',{from:today,to:today,actorUserId:admin})).rows[0].v.items as Array<Record<string,unknown>>;
 expect(audit).toHaveLength(1);expect(audit[0]).toMatchObject({action:'PERIOD_CREATED',actorUserId:admin,targetId:made.id,outcome:'SUCCESS'});
 expect(Object.keys(audit[0]).sort()).toEqual(['action','actorUserId','createdAt','id','newValue','outcome','previousValue','reason','targetId','targetType']);
 expect((await db.query('SELECT id,status,completed_at FROM assessment_sessions ORDER BY id')).rows).toEqual(before);
 expect((await db.query("SELECT id FROM academic_periods WHERE status='ACTIVE'")).rows).toEqual([{id:period}]);
 await expect(actor(admin,()=>db.query('UPDATE wb_guard.admin_events SET outcome=outcome'))).rejects.toThrow();
 await expect(actor(admin,()=>db.query('DELETE FROM wb_guard.admin_events'))).rejects.toThrow();
});

it("Phase 6 period transitions enforce dates, unfinished work, historical immutability and quota monotonicity",async()=>{
 const call=(action:string,q:object)=>actor(admin,()=>db.query<{v: Record<string,unknown>}>("SELECT wb_guard.admin_management($1,$2::jsonb) AS v",[action,JSON.stringify(q)]));
 const today=(await db.query<{d:string}>("SELECT to_char(clock_timestamp() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS d")).rows[0].d;
 const made=(await call('create-period',{name:'Current synthetic replacement',startDate:today,endDate:today,assessmentLimit:4})).rows[0].v;
 const unfinished=id(350);
 // Fixture setup only; the assessment remains untouched by every admin command.
 await db.query("INSERT INTO assessment_sessions(id,participant_id,academic_period_id,question_set_id,status,revision,processing_consent_at,processing_consent_version,updated_at) VALUES($1,$2,$3,$4,'IN_PROGRESS',0,now(),'assessment-processing-id-v1',now())",[unfinished,otherParticipant,period,id(100)]);
 await expect(call('activate-period',{id:made.id,expectedActiveId:period,reason:'Approved test transition'})).rejects.toThrow(/PERIOD_HAS_IN_PROGRESS/);
 await expect(call('deactivate-period',{id:period,reason:'Approved test transition'})).rejects.toThrow(/PERIOD_HAS_IN_PROGRESS/);
 await expect(call('account-status',{id:otherParticipant,active:false,expectedActive:true,reason:'Approved test status'})).rejects.toThrow(/ACCOUNT_HAS_ACTIVE_WORK/);
 expect((await db.query("SELECT status FROM assessment_sessions WHERE id=$1",[unfinished])).rows).toEqual([{status:'IN_PROGRESS'}]);
 // Remove only this unsubmitted local fixture; never a hosted operation.
 await db.query('DELETE FROM assessment_sessions WHERE id=$1',[unfinished]);
 await expect(call('increase-quota',{id:period,assessmentLimit:0,reason:'Invalid decrease test'})).rejects.toThrow(/QUOTA_MUST_INCREASE/);
 expect((await call('increase-quota',{id:period,assessmentLimit:100,reason:'Approved increase test'})).rows[0].v.assessmentLimit).toBe(100);
 const before=(await db.query('SELECT id,status,completed_at FROM assessment_sessions ORDER BY id')).rows;
 expect((await call('activate-period',{id:made.id,expectedActiveId:period,reason:'Approved test transition'})).rows[0].v.status).toBe('ACTIVE');
 expect((await db.query("SELECT id FROM academic_periods WHERE status='ACTIVE'")).rows).toEqual([{id:made.id}]);
 await expect(call('edit-period',{id:period,name:'Forbidden history edit',startDate:today,endDate:today,assessmentLimit:1,reason:'Historical edit test'})).rejects.toThrow(/PERIOD_IMMUTABLE/);
 const second=(await call('create-period',{name:'Concurrent intent',startDate:today,endDate:today,assessmentLimit:4})).rows[0].v;
 await expect(call('activate-period',{id:second.id,expectedActiveId:period,reason:'Stale activation intent'})).rejects.toThrow(/ADMIN_STATE_CONFLICT/);
 const future=(await call('create-period',{name:'Future only',startDate:'2101-01-01',endDate:'2101-02-01',assessmentLimit:4})).rows[0].v;
 await expect(call('activate-period',{id:future.id,expectedActiveId:made.id,reason:'Outside date test'})).rejects.toThrow(/PERIOD_OUTSIDE_DATES/);
 expect((await db.query('SELECT id,status,completed_at FROM assessment_sessions ORDER BY id')).rows).toEqual(before);
});
it("Phase 6 account status is audited, protects admins, preserves consent and denies inactive identity/report access",async()=>{
 const call=(q:object)=>actor(admin,()=>db.query("SELECT wb_guard.admin_management('account-status',$1::jsonb)",[JSON.stringify(q)]));
 const before=(await db.query('SELECT id,revoked_at,expired_at FROM consents ORDER BY id')).rows;
 await expect(call({id:admin,active:false,expectedActive:true,reason:'Forbidden self disable'})).rejects.toThrow();
 await expect(call({id:inactiveAdmin,active:true,expectedActive:false,reason:'Forbidden admin enable'})).rejects.toThrow();
 await expect(call({id:participant,active:false,expectedActive:true,reason:'Synthetic active-work denial'})).rejects.toThrow(/ACCOUNT_HAS_ACTIVE_WORK/);
 // Complete the remaining isolated fixture states; no hosted records are touched.
 await db.query("UPDATE appointments SET status='COMPLETED' WHERE participant_id=$1 AND status IN('PENDING','CONFIRMED','IN_PROGRESS')",[participant]);
 await db.query("UPDATE consultation_sessions SET status='COMPLETED',ended_at=clock_timestamp() WHERE appointment_id IN(SELECT id FROM appointments WHERE participant_id=$1) AND status NOT IN('COMPLETED','CLOSED','NO_SHOW')",[participant]);
 await call({id:participant,active:false,expectedActive:true,reason:'Synthetic status acceptance'});
 await expect(actor(participant,()=>db.query('SELECT wb_guard.web_report($1,NULL)',[report]))).rejects.toThrow();
 await expect(actor(psychologist,()=>db.query('SELECT wb_guard.web_report($1,NULL)',[report]))).rejects.toThrow();
 expect((await actor(participant,()=>db.query('SELECT wb_guard.actor_role() AS role'))).rows).toEqual([{role:null}]);
 await expect(call({id:participant,active:false,expectedActive:true,reason:'Stale account intent'})).rejects.toThrow(/ADMIN_STATE_CONFLICT/);
 await call({id:participant,active:true,expectedActive:false,reason:'Restore synthetic account'});
 expect((await db.query('SELECT id,revoked_at,expired_at FROM consents ORDER BY id')).rows).toEqual(before);
 expect((await db.query("SELECT action,previous_value,new_value,reason FROM wb_guard.admin_events WHERE target_id=$1 ORDER BY created_at",[participant])).rows).toEqual([
 {action:'ACCOUNT_STATUS_CHANGED',previous_value:{active:true},new_value:{active:false},reason:'Synthetic status acceptance'},
 {action:'ACCOUNT_STATUS_CHANGED',previous_value:{active:false},new_value:{active:true},reason:'Restore synthetic account'}]);
 await db.exec('SET SESSION AUTHORIZATION wb_admin_locker');
 await expect(db.query('SELECT * FROM users')).rejects.toThrow();
 await expect(db.query('UPDATE users SET is_active=false RETURNING id')).rejects.toThrow();
 await db.exec('SET SESSION AUTHORIZATION fixture_setup');
});

it("Phase 6 audit failure rolls back the administrative mutation",async()=>{
 await db.exec("CREATE FUNCTION public.fail_admin_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture audit failure'; END $$; CREATE TRIGGER fail_admin_audit BEFORE INSERT ON wb_guard.admin_events FOR EACH ROW EXECUTE FUNCTION public.fail_admin_audit()");
 await expect(actor(admin,()=>db.query("SELECT wb_guard.admin_management('create-period',$1::jsonb)",[JSON.stringify({name:'Rollback synthetic period',startDate:'2102-01-01',endDate:'2102-02-01',assessmentLimit:2})]))).rejects.toThrow(/fixture audit failure/);
 expect((await db.query("SELECT count(*)::int AS n FROM academic_periods WHERE name='Rollback synthetic period'")).rows).toEqual([{n:0}]);
 await db.exec('DROP TRIGGER fail_admin_audit ON wb_guard.admin_events; DROP FUNCTION public.fail_admin_audit()');
});

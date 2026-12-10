-- Web reports Phase 1. PREPARED ONLY: owner approval required before hosted execution.
-- Run in psql with ON_ERROR_STOP=1 as the reviewed operator, never website_runtime.
-- Atomic patch; no table/data/policy/migration-ledger changes. Failure rolls back all DDL.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $preflight$ BEGIN
 IF to_regprocedure('wb_guard.web_report(uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'web_report already exists; do not rerun'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.booking_report_ready(uuid)')) IS DISTINCT FROM '83ddf7db3d3dc1c153a01eb68ce8f8e3' THEN RAISE EXCEPTION 'Gateway drift: wb_guard.booking_report_ready; review before applying'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)')) IS DISTINCT FROM '85f134703ab07528bf316b94601ed857' THEN RAISE EXCEPTION 'Gateway drift: wb_guard.book_appointment; review before applying'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.grant_consent(uuid,uuid,uuid,boolean)')) IS DISTINCT FROM 'a67c123d89eab0769311ac7a3a9375e3' THEN RAISE EXCEPTION 'Gateway drift: wb_guard.grant_consent; review before applying'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.appointment_views(uuid)')) IS DISTINCT FROM 'd081f978aa9a4dd0b31f9f2005335579' THEN RAISE EXCEPTION 'Gateway drift: wb_guard.appointment_views; review before applying'; END IF;
 -- Accept only the observed Supabase ADMIN-only baseline (or an empty local baseline).
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole)
   AND (grantor::regrole::text <> 'supabase_admin' OR NOT admin_option OR inherit_option OR set_option)) THEN
   RAISE EXCEPTION 'Unexpected operator membership; expected Supabase ADMIN-only baseline';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_guard' AND nspowner='wb_identity_guard'::regrole) THEN RAISE EXCEPTION 'Schema owner drift: wb_guard'; END IF;
 -- Existence-only readiness is safe only while these validated integrity guarantees hold.
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.assessment_scores'::regclass AND conname='assessment_score_ranges' AND convalidated AND md5(pg_get_constraintdef(oid))='f720e254e59df119b484c5a7fc952b21') THEN RAISE EXCEPTION 'Score constraint drift'; END IF;
 IF (SELECT count(*) FROM pg_attribute WHERE attrelid='public.assessment_scores'::regclass AND attname IN('depression_score','anxiety_score','stress_score','wemwbs_score','depression_category','anxiety_category','stress_category') AND attnotnull AND NOT attisdropped)<>7 THEN RAISE EXCEPTION 'Score nullability drift'; END IF;
 IF (SELECT count(*) FROM pg_attribute WHERE attrelid='public.assessment_scores'::regclass AND attname IN('depression_category','anxiety_category','stress_category') AND atttypid='public."DassCategory"'::regtype)<>3 THEN RAISE EXCEPTION 'Score category type drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.assessment_sessions'::regclass AND attname='completed_at' AND atttypid='timestamp'::regtype) THEN RAISE EXCEPTION 'Completion timestamp type drift'; END IF;
 IF has_schema_privilege('wb_pdf_access','wb_guard','CREATE') THEN RAISE EXCEPTION 'Unexpected preexisting schema CREATE privilege'; END IF;
 IF EXISTS(SELECT 1 FROM (VALUES
 ('wb_guard.booking_report_ready(uuid)','wb_pdf_access'),
 ('wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)','wb_booking'),
 ('wb_guard.grant_consent(uuid,uuid,uuid,boolean)','wb_consent'),
 ('wb_guard.appointment_views(uuid)','wb_display_projection')) expected(signature,owner_name)
 JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature) WHERE p.proowner<>expected.owner_name::regrole) THEN RAISE EXCEPTION 'Gateway owner drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('wb_pdf_access','wb_booking','wb_consent','wb_display_projection','wb_identity_guard') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN RAISE EXCEPTION 'Unsafe authority role'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class WHERE oid IN('public.users'::regclass,'public.assessment_sessions'::regclass,'public.assessment_scores'::regclass,'public.reports'::regclass,'public.appointments'::regclass,'public.consultation_sessions'::regclass,'public.consents'::regclass,'public.consent_audit_events'::regclass) AND (NOT relrowsecurity OR relowner IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole))) THEN RAISE EXCEPTION 'RLS or authority table ownership drift'; END IF;
END $preflight$;
-- Capture only metadata; CREATE OR REPLACE must preserve owners/ACLs.
CREATE TEMP TABLE wb_web_patch_acl ON COMMIT DROP AS
 SELECT oid,proowner,proacl FROM pg_proc WHERE oid IN('wb_guard.booking_report_ready(uuid)'::regprocedure,'wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)'::regprocedure,'wb_guard.grant_consent(uuid,uuid,uuid,boolean)'::regprocedure,'wb_guard.appointment_views(uuid)'::regprocedure);
CREATE TEMP TABLE wb_web_patch_schema ON COMMIT DROP AS SELECT oid,nspowner,nspacl FROM pg_namespace WHERE nspname='wb_guard';

-- Preserve existing grants by grantor; never revoke Supabase ADMIN membership.
CREATE TEMP TABLE wb_web_patch_membership ON COMMIT DROP AS
 SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole);
GRANT wb_identity_guard TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT wb_pdf_access TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT wb_booking TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT wb_consent TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT wb_display_projection TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
DO $membership_check$ BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole) AND grantor=current_user::regrole AND NOT admin_option AND inherit_option AND set_option)<>5 THEN
  RAISE EXCEPTION 'Temporary operator grants not established as expected';
 END IF;
 IF NOT has_schema_privilege(current_user,'wb_guard','CREATE') OR NOT has_schema_privilege(current_user,'wb_guard','CREATE WITH GRANT OPTION') THEN
  RAISE EXCEPTION 'Operator lacks temporary schema owner privileges';
 END IF;
END $membership_check$;
CREATE OR REPLACE FUNCTION wb_guard.booking_report_ready(target uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF wb_guard.actor_role() IS DISTINCT FROM 'PARTICIPANT' THEN RAISE EXCEPTION 'Participant required' USING ERRCODE='42501'; END IF;
 PERFORM set_config('wellbeing.pdf_report',target::text,true);
 RETURN EXISTS(SELECT 1 FROM public.reports r JOIN public.assessment_sessions s ON s.id=r.assessment_session_id JOIN public.assessment_scores sc ON sc.assessment_session_id=s.id WHERE r.id=target AND s.participant_id=wb_guard.subject() AND s.status='COMPLETED' AND s.completed_at IS NOT NULL AND sc.depression_score BETWEEN 0 AND 42 AND sc.anxiety_score BETWEEN 0 AND 42 AND sc.stress_score BETWEEN 0 AND 42 AND sc.wemwbs_score BETWEEN 14 AND 70 AND sc.depression_category IS NOT NULL AND sc.anxiety_category IS NOT NULL AND sc.stress_category IS NOT NULL);
END $$;

CREATE OR REPLACE FUNCTION wb_guard.book_appointment(psychologist_id uuid,assessment_id uuid,report_id uuid,slot_id uuid,affirmative boolean,note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE actor uuid:=wb_guard.d_actor(); latest public.assessment_sessions; r public.reports; slot public.psychologist_availability;
 start_at timestamptz; end_at timestamptz; now_at timestamptz; appointment uuid:=gen_random_uuid(); session uuid:=gen_random_uuid(); consent uuid;
BEGIN
 IF wb_guard.actor_role()<>'PARTICIPANT' OR affirmative IS DISTINCT FROM true THEN RAISE EXCEPTION 'Explicit participant consent required' USING ERRCODE='42501'; END IF;
 IF char_length(note)>500 THEN RAISE EXCEPTION 'Invalid note' USING ERRCODE='22023'; END IF;
 PERFORM id FROM public.users WHERE id=actor FOR UPDATE;
 PERFORM wb_guard.d_lock_pair(actor,psychologist_id);
 SELECT * INTO latest FROM public.assessment_sessions WHERE participant_id=actor AND status='COMPLETED' ORDER BY completed_at DESC,id DESC LIMIT 1;
 SELECT * INTO r FROM public.reports WHERE id=report_id AND assessment_session_id=latest.id;
 IF latest.id IS NULL OR latest.id IS DISTINCT FROM assessment_id OR latest.completed_at IS NULL OR r.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.assessment_scores WHERE assessment_session_id=latest.id) THEN RAISE EXCEPTION 'ASSESSMENT_REPORT_NOT_LATEST' USING ERRCODE='42501'; END IF;
 IF NOT wb_guard.booking_report_ready(report_id) THEN RAISE EXCEPTION 'REPORT_NOT_READY'; END IF;
 SELECT * INTO slot FROM public.psychologist_availability WHERE id=slot_id FOR UPDATE;
 IF slot.id IS NULL OR slot.psychologist_id IS DISTINCT FROM psychologist_id OR slot.status<>'AVAILABLE' THEN RAISE EXCEPTION 'SLOT_NOT_AVAILABLE'; END IF;
 start_at:=(slot.availability_date+CASE slot.session_type WHEN 'MORNING' THEN time '09:00' WHEN 'AFTERNOON' THEN time '13:00' WHEN 'EVENING' THEN time '16:00' END) AT TIME ZONE 'Asia/Jakarta';
 end_at:=start_at+interval '2 hours'; now_at:=clock_timestamp();
 IF start_at IS NULL OR start_at<=now_at THEN RAISE EXCEPTION 'SLOT_START_PASSED'; END IF;
 UPDATE public.psychologist_availability SET status='BOOKED',updated_at=now_at WHERE id=slot.id;
 INSERT INTO public.appointments(id,participant_id,psychologist_id,assessment_session_id,report_id,availability_id,participant_note,status,scheduled_start_at,scheduled_end_at,booked_at,updated_at)
 VALUES(appointment,actor,psychologist_id,latest.id,r.id,slot.id,nullif(note,''),'CONFIRMED',start_at,end_at,now_at,now_at);
 INSERT INTO public.consultation_sessions(id,appointment_id,status,scheduled_start_at,scheduled_end_at,updated_at) VALUES(session,appointment,'SCHEDULED',start_at,end_at,now_at);
 consent:=wb_guard.d_new_consent(actor,latest.id,r.id,psychologist_id,appointment,end_at);
 RETURN jsonb_build_object('appointmentId',appointment,'consultationSessionId',session,'consentId',consent,'status','CONFIRMED','scheduledStartAt',start_at,'scheduledEndAt',end_at);
END $$;

CREATE OR REPLACE FUNCTION wb_guard.grant_consent(report_id uuid,psychologist_id uuid,appointment_id uuid,affirmative boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE actor uuid:=wb_guard.d_actor(); r public.reports; a public.appointments; s public.consultation_sessions;
BEGIN
 IF wb_guard.actor_role()<>'PARTICIPANT' OR affirmative IS DISTINCT FROM true THEN RAISE EXCEPTION 'Affirmative participant consent required' USING ERRCODE='42501'; END IF;
 PERFORM id FROM public.users WHERE id=actor FOR UPDATE;
 PERFORM wb_guard.d_lock_pair(actor,psychologist_id);
 SELECT * INTO r FROM public.reports WHERE id=report_id;
 -- Persisted score ranges, non-null enum categories and immutable official writes are database-enforced.
 IF r.id IS NULL
 OR NOT EXISTS(SELECT 1 FROM public.assessment_sessions x JOIN public.assessment_scores sc ON sc.assessment_session_id=x.id WHERE x.id=r.assessment_session_id AND x.participant_id=actor AND x.status='COMPLETED' AND x.completed_at IS NOT NULL) THEN RAISE EXCEPTION 'Valid completed own report required' USING ERRCODE='42501'; END IF;
 IF appointment_id IS NOT NULL THEN
  a:=wb_guard.d_lock_appointment(appointment_id);
  SELECT * INTO s FROM public.consultation_sessions WHERE consultation_sessions.appointment_id=a.id;
  PERFORM wb_guard.d_expire(a.id);
  IF a.participant_id<>actor OR a.report_id<>r.id OR a.assessment_session_id IS DISTINCT FROM r.assessment_session_id OR a.psychologist_id<>psychologist_id OR a.status NOT IN ('CONFIRMED','IN_PROGRESS') OR s.id IS NULL OR s.ended_at IS NOT NULL OR clock_timestamp()>=a.scheduled_end_at THEN RAISE EXCEPTION 'Appointment consent unavailable'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.consents c WHERE c.participant_id=actor AND c.report_id=r.id AND c.target_user_id=psychologist_id AND c.appointment_id IS NOT DISTINCT FROM grant_consent.appointment_id AND c.revoked_at IS NULL AND c.expired_at IS NULL) THEN RAISE EXCEPTION 'CONSENT_ALREADY_ACTIVE' USING ERRCODE='23505'; END IF;
 RETURN wb_guard.d_new_consent(actor,r.assessment_session_id,r.id,psychologist_id,appointment_id,CASE WHEN appointment_id IS NOT NULL THEN a.scheduled_end_at END);
END $$;

CREATE OR REPLACE FUNCTION wb_guard.appointment_views(target uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb; role_name text:=wb_guard.actor_role();
BEGIN
 IF role_name IS NULL OR role_name NOT IN('PARTICIPANT','PSYCHOLOGIST') THEN RAISE EXCEPTION 'Party required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
 'appointmentId',a.id,'status',a.status,'scheduledStartAt',to_char(a.scheduled_start_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'scheduledEndAt',to_char(a.scheduled_end_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'bookedAt',to_char(a.booked_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'participantNote',a.participant_note,'participant',jsonb_build_object('fullName',p.full_name,'userType',p.user_type),
 'psychologist',jsonb_build_object('id',q.id,'fullName',q.full_name),'consultationMethod',pr.consultation_method,'sessionType',v.session_type,
 'assessmentDate',CASE WHEN g.id IS NOT NULL THEN to_char(s.completed_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END,
 'consultationSession',CASE WHEN cs.id IS NULL THEN NULL ELSE jsonb_build_object('id',cs.id,'status',cs.status,'participantCheckedInAt',to_char(cs.participant_checked_in_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'psychologistCheckedInAt',to_char(cs.psychologist_checked_in_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'startedAt',to_char(cs.started_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'endedAt',to_char(cs.ended_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'endedBy',cs.ended_by,'endReason',cs.end_reason) END,
 'canReconsent',a.status IN('CONFIRMED','IN_PROGRESS') AND cs.id IS NOT NULL AND cs.ended_at IS NULL AND cs.status NOT IN('COMPLETED','CLOSED','NO_SHOW') AND clock_timestamp()<a.scheduled_end_at,
 'reportAccess',CASE WHEN g.id IS NULL THEN jsonb_build_object('status',CASE WHEN EXISTS(SELECT 1 FROM public.consents c WHERE c.appointment_id=a.id AND c.target_user_id=a.psychologist_id AND c.revoked_at IS NULL AND (c.expired_at IS NOT NULL OR c.expires_at<=clock_timestamp() OR a.scheduled_end_at<=clock_timestamp())) THEN 'CONSENT_EXPIRED' ELSE 'CONSENT_UNAVAILABLE' END)
 -- Discovery reads only the score/session association, never clinical score columns.
 WHEN NOT(p.is_active AND q.is_active AND s.status='COMPLETED' AND s.completed_at IS NOT NULL AND r.id IS NOT NULL AND EXISTS(SELECT 1 FROM public.assessment_scores sc WHERE sc.assessment_session_id=s.id)) THEN jsonb_build_object('status','REPORT_UNAVAILABLE')
 ELSE jsonb_build_object('status','AVAILABLE','reportId',r.id,'consentType',g.consent_type) END
 ) || CASE WHEN role_name='PARTICIPANT' THEN jsonb_build_object('reportId',a.report_id,'assessmentSessionId',a.assessment_session_id) ELSE '{}'::jsonb END ORDER BY a.scheduled_start_at,a.id),'[]'::jsonb) INTO result
 FROM public.appointments a JOIN public.users p ON p.id=a.participant_id JOIN public.users q ON q.id=a.psychologist_id
 LEFT JOIN public.psychologist_profiles pr ON pr.user_id=q.id
 JOIN public.psychologist_availability v ON v.id=a.availability_id
 LEFT JOIN public.consultation_sessions cs ON cs.appointment_id=a.id
 LEFT JOIN public.assessment_sessions s ON s.id=a.assessment_session_id AND s.participant_id=a.participant_id
 LEFT JOIN public.reports r ON r.id=a.report_id AND r.assessment_session_id=s.id
 LEFT JOIN LATERAL (SELECT c.id,c.consent_type FROM public.consents c WHERE c.participant_id=a.participant_id AND c.target_user_id=a.psychologist_id AND c.report_id=a.report_id AND c.assessment_session_id=a.assessment_session_id AND c.revoked_at IS NULL AND c.expired_at IS NULL
 AND ((c.consent_type='STANDALONE_REPORT_ACCESS' AND c.appointment_id IS NULL AND c.expires_at IS NULL)
 OR (c.consent_type='APPOINTMENT_REPORT_ACCESS' AND c.appointment_id=a.id AND c.expires_at>clock_timestamp() AND a.status IN('CONFIRMED','IN_PROGRESS') AND a.scheduled_end_at>clock_timestamp() AND cs.id IS NOT NULL AND cs.ended_at IS NULL AND cs.status NOT IN('COMPLETED','CLOSED','NO_SHOW')))
 ORDER BY CASE WHEN c.consent_type='APPOINTMENT_REPORT_ACCESS' THEN 0 ELSE 1 END,c.id LIMIT 1) g ON true
 WHERE target IS NULL OR a.id=target;
 RETURN result;
END $$;

CREATE FUNCTION wb_guard.web_report(target uuid,appointment_scope uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=wb_guard.subject(); role_name text:=wb_guard.actor_role(); r public.reports; s public.assessment_sessions; c public.consents; allowed boolean:=false; stored_score public.assessment_scores;
BEGIN
 IF role_name NOT IN ('PARTICIPANT','PSYCHOLOGIST') OR role_name IS NULL OR wb_guard.purpose() IS DISTINCT FROM 'interactive' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 PERFORM set_config('wellbeing.pdf_report',target::text,true); PERFORM set_config('wellbeing.pdf_actor',actor::text,true);
 SELECT * INTO r FROM public.reports WHERE id=target;
 SELECT * INTO s FROM public.assessment_sessions WHERE id=r.assessment_session_id;
 IF s.id IS NULL OR s.status<>'COMPLETED' OR s.completed_at IS NULL OR NOT EXISTS(SELECT 1 FROM public.assessment_scores sc WHERE sc.assessment_session_id=s.id AND sc.depression_score BETWEEN 0 AND 42 AND sc.anxiety_score BETWEEN 0 AND 42 AND sc.stress_score BETWEEN 0 AND 42 AND sc.wemwbs_score BETWEEN 14 AND 70 AND sc.depression_category IS NOT NULL AND sc.anxiety_category IS NOT NULL AND sc.stress_category IS NOT NULL) THEN RAISE EXCEPTION 'Report unavailable' USING ERRCODE='42501'; END IF;
 PERFORM id FROM public.users WHERE id IN(actor,s.participant_id) ORDER BY id FOR SHARE;
 IF NOT EXISTS(SELECT 1 FROM public.users WHERE id=s.participant_id AND is_active AND role='PARTICIPANT') OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=actor AND is_active) THEN RAISE EXCEPTION 'Inactive actor' USING ERRCODE='42501'; END IF;
 IF role_name='PARTICIPANT' THEN allowed:=s.participant_id=actor;
 ELSE
  IF appointment_scope IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.appointments a WHERE a.id=appointment_scope AND a.psychologist_id=actor AND a.participant_id=s.participant_id AND a.report_id=target AND a.assessment_session_id=s.id) THEN RAISE EXCEPTION 'Appointment scope denied' USING ERRCODE='42501'; END IF;
  FOR c IN SELECT * FROM public.consents WHERE report_id=target AND participant_id=s.participant_id AND target_user_id=actor AND revoked_at IS NULL AND expired_at IS NULL AND (appointment_scope IS NULL OR appointment_id=appointment_scope OR (consent_type='STANDALONE_REPORT_ACCESS' AND appointment_id IS NULL)) ORDER BY id FOR SHARE LOOP
   IF c.assessment_session_id<>s.id OR (c.consent_type='STANDALONE_REPORT_ACCESS' AND (c.appointment_id IS NOT NULL OR c.expires_at IS NOT NULL)) OR (c.consent_type='APPOINTMENT_REPORT_ACCESS' AND (c.appointment_id IS NULL OR c.expires_at IS NULL)) THEN CONTINUE; END IF;
   IF c.expires_at IS NOT NULL AND c.expires_at<=clock_timestamp() THEN CONTINUE; END IF;
   IF c.appointment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.appointments a JOIN public.consultation_sessions cs ON cs.appointment_id=a.id WHERE a.id=c.appointment_id AND a.report_id=target AND a.assessment_session_id=s.id AND a.psychologist_id=actor AND a.participant_id=s.participant_id AND a.status IN ('CONFIRMED','IN_PROGRESS') AND a.scheduled_end_at>clock_timestamp() AND cs.status NOT IN ('COMPLETED','CLOSED','NO_SHOW') AND cs.ended_at IS NULL) THEN CONTINUE; END IF;
   allowed:=true;
   INSERT INTO public.consent_audit_events(id,consent_id,actor_type,actor_user_id,action) VALUES(gen_random_uuid(),c.id,'USER',actor,'ACCESSED');
   EXIT;
  END LOOP;
 END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'Report access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO stored_score FROM public.assessment_scores WHERE assessment_session_id=s.id;
 RETURN jsonb_build_object('id',r.id,'assessmentSessionId',s.id,'assessmentDate',to_char(s.completed_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'generatedAt',NULL,
 'scores',jsonb_build_object('depression',jsonb_build_object('score',stored_score.depression_score,'category',stored_score.depression_category),'anxiety',jsonb_build_object('score',stored_score.anxiety_score,'category',stored_score.anxiety_category),'stress',jsonb_build_object('score',stored_score.stress_score,'category',stored_score.stress_category),'wemwbs',jsonb_build_object('score',stored_score.wemwbs_score)),
 'disclaimer','Hasil ini bukan diagnosis klinis.');
END $$;
GRANT CREATE ON SCHEMA wb_guard TO wb_pdf_access;
ALTER FUNCTION wb_guard.web_report(uuid,uuid) OWNER TO wb_pdf_access;
REVOKE CREATE ON SCHEMA wb_guard FROM wb_pdf_access;
REVOKE ALL ON FUNCTION wb_guard.web_report(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wb_guard.web_report(uuid,uuid) TO website_runtime;
REVOKE wb_pdf_access FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_booking FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_consent FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_display_projection FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $verify$ BEGIN
 IF EXISTS(SELECT 1 FROM wb_web_patch_acl old JOIN pg_proc p USING(oid) WHERE (p.proowner,p.proacl) IS DISTINCT FROM (old.proowner,old.proacl)) THEN RAISE EXCEPTION 'Existing function ACL/owner changed'; END IF;
 IF EXISTS(SELECT 1 FROM wb_web_patch_schema old JOIN pg_namespace n USING(oid) WHERE (n.nspowner,n.nspacl) IS DISTINCT FROM (old.nspowner,old.nspacl)) THEN RAISE EXCEPTION 'Schema ACL/owner changed'; END IF;
 IF EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole) EXCEPT ALL SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM wb_web_patch_membership)
   UNION ALL (SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM wb_web_patch_membership EXCEPT ALL SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_pdf_access'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole))) THEN
  RAISE EXCEPTION 'Operator membership differs from baseline; rolling back';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='wb_guard.web_report(uuid,uuid)'::regprocedure AND (a.grantee NOT IN('wb_pdf_access'::regrole,'website_runtime'::regrole) OR (a.grantee='website_runtime'::regrole AND a.is_grantable))) THEN RAISE EXCEPTION 'Unexpected web report EXECUTE ACL'; END IF;
END $verify$;
COMMIT;

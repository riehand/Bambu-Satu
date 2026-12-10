-- Manual only: verified operator / TLS / private recovery point required.
-- psql -X -v ON_ERROR_STOP=1 -f deployment/hosted/appointment-lifecycle.sql
-- Do NOT use --single-transaction: PostgreSQL must commit a new enum label before use.
-- No baseline, web-report patch, chatbot, Auth, Storage or PDF worker changes.
-- On failure: ROLLBACK current transaction. An unused PENDING enum label may remain;
-- do not delete/recreate the enum. Main transaction is atomic. Fix drift before retry.
-- After successful use: forward repair only; do not revert pending rows/consent history.
-- Keep application booking unavailable until this entire script commits.
BEGIN;
SET LOCAL statement_timeout='30s'; SET LOCAL lock_timeout='5s';
DO $pre$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)') AND md5(replace(prosrc,chr(13),''))='f2508cffaf1f01eb39d1322cceaf510c' AND proowner='wb_booking'::regrole) THEN RAISE EXCEPTION 'Lifecycle prerequisite drift: book_appointment(uuid,uuid,uuid,uuid,boolean,text)'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.appointment_views(uuid)') AND md5(replace(prosrc,chr(13),''))='487a41f1a206fd17379661028b8d81f8' AND proowner='wb_display_projection'::regrole) THEN RAISE EXCEPTION 'Lifecycle prerequisite drift: appointment_views(uuid)'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.d_expire(uuid)') AND md5(replace(prosrc,chr(13),''))='eeabaf7de21f565b69cd8e90f5b8065c' AND proowner=current_user::regrole AND NOT prosecdef) THEN RAISE EXCEPTION 'Lifecycle prerequisite drift: d_expire(uuid)'; END IF;
 IF current_database()<>'postgres' OR to_regprocedure('wb_guard.web_report(uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'Reviewed web report prerequisite missing'; END IF;
 IF to_regprocedure('wb_guard.appointment_action(uuid,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Lifecycle already installed; do not replay'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_guard' AND nspowner='wb_identity_guard'::regrole) THEN RAISE EXCEPTION 'Schema owner drift: wb_guard'; END IF;
 -- Supabase operator baseline: preserve the original admin-only grants.
 IF current_user <> 'postgres' OR
    (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole)) <> 4 OR
    (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole) AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option) <> 4
 THEN RAISE EXCEPTION 'Unexpected operator membership baseline; review without altering it'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('wb_booking','wb_consent','wb_display_projection','wb_identity_guard') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN RAISE EXCEPTION 'Unsafe authority'; END IF;
 IF pg_has_role('website_runtime','wb_booking','MEMBER') OR pg_has_role('anon','wb_booking','MEMBER') OR pg_has_role('authenticated','wb_booking','MEMBER') THEN RAISE EXCEPTION 'Runtime must not inherit internal booking authority'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.psychologist_availability'::regclass AND polname='wb_d_slot' AND polcmd='*' AND polpermissive AND polroles=ARRAY['wb_booking'::regrole::oid]) THEN RAISE EXCEPTION 'Slot policy role/command drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class WHERE oid IN('public.appointments'::regclass,'public.consents'::regclass,'public.psychologist_availability'::regclass) AND NOT relrowsecurity) THEN RAISE EXCEPTION 'RLS required'; END IF;
END $pre$;
ALTER TYPE public."AppointmentStatus" ADD VALUE IF NOT EXISTS 'PENDING';
COMMIT;
BEGIN;
SET LOCAL statement_timeout='30s'; SET LOCAL lock_timeout='5s';
-- Repeat body guards after enum commit; never proceed through concurrent drift.
DO $pre$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)') AND md5(replace(prosrc,chr(13),''))='f2508cffaf1f01eb39d1322cceaf510c' AND proowner='wb_booking'::regrole) THEN RAISE EXCEPTION 'Lifecycle prerequisite drift: book_appointment(uuid,uuid,uuid,uuid,boolean,text)'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.appointment_views(uuid)') AND md5(replace(prosrc,chr(13),''))='487a41f1a206fd17379661028b8d81f8' AND proowner='wb_display_projection'::regrole) THEN RAISE EXCEPTION 'Lifecycle prerequisite drift: appointment_views(uuid)'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.d_expire(uuid)') AND md5(replace(prosrc,chr(13),''))='eeabaf7de21f565b69cd8e90f5b8065c' AND proowner=current_user::regrole AND NOT prosecdef) THEN RAISE EXCEPTION 'Lifecycle prerequisite drift: d_expire(uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_guard' AND nspowner='wb_identity_guard'::regrole) THEN RAISE EXCEPTION 'Schema owner drift: wb_guard'; END IF;
 -- Supabase operator baseline: preserve the original admin-only grants.
 IF current_user <> 'postgres' OR
    (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole)) <> 4 OR
    (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole) AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option) <> 4
 THEN RAISE EXCEPTION 'Unexpected operator membership baseline; review without altering it'; END IF;
END $pre$;
CREATE TEMP TABLE wb_lifecycle_acl ON COMMIT DROP AS SELECT oid,proowner,proacl FROM pg_proc WHERE oid IN('wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)'::regprocedure,'wb_guard.appointment_views(uuid)'::regprocedure,'wb_guard.d_expire(uuid)'::regprocedure);
CREATE TEMP TABLE wb_lifecycle_schema ON COMMIT DROP AS SELECT oid,nspowner,nspacl FROM pg_namespace WHERE nspname='wb_guard';
DO $$ BEGIN IF has_schema_privilege('wb_booking','wb_guard','CREATE') THEN RAISE EXCEPTION 'Unexpected existing CREATE privilege'; END IF; END $$;
CREATE TEMP TABLE wb_lifecycle_memberships ON COMMIT DROP AS
 SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members
 WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole);
GRANT wb_identity_guard TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT wb_booking,wb_consent,wb_display_projection TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
DO $membership$ BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND grantor=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole) AND NOT admin_option AND inherit_option AND set_option) <> 4 THEN RAISE EXCEPTION 'Temporary membership grant failed'; END IF;
 IF NOT has_schema_privilege(current_user,'wb_guard','CREATE') OR NOT has_schema_privilege(current_user,'wb_guard','CREATE WITH GRANT OPTION') THEN RAISE EXCEPTION 'Operator lacks temporary schema owner privileges'; END IF;
END $membership$;
ALTER TABLE public.appointments
 ADD COLUMN cancellation_reason varchar(500),
 ADD COLUMN cancelled_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
 ADD COLUMN resolution_action text CHECK(resolution_action IN('CANCEL','REJECT')),
 ADD COLUMN approved_at timestamptz(3);
ALTER TABLE public.appointments ALTER COLUMN status SET DEFAULT 'PENDING';
DROP INDEX public.appointments_one_active_per_slot_key;
CREATE UNIQUE INDEX appointments_one_active_per_slot_key ON public.appointments(availability_id) WHERE status IN('PENDING','CONFIRMED','IN_PROGRESS');
GRANT UPDATE(status,cancelled_at,cancelled_by,cancellation_reason,resolution_action,approved_at,updated_at) ON public.appointments TO wb_booking;
GRANT UPDATE(expired_at) ON public.consents TO wb_booking;
GRANT SELECT(cancelled_at,cancelled_by,cancellation_reason,resolution_action,approved_at) ON public.appointments TO wb_display_projection;
-- Existing actor-scoped RLS retained. Only the NOLOGIN booking authority can release slots.
ALTER POLICY wb_d_slot ON public.psychologist_availability
 USING((wb_guard.actor_role()='PARTICIPANT' AND EXISTS(SELECT 1 FROM public.users u WHERE u.id=psychologist_id AND u.role='PSYCHOLOGIST' AND u.is_active)) OR (wb_guard.actor_role()='PSYCHOLOGIST' AND psychologist_id=wb_guard.subject()))
 WITH CHECK(status IN('BOOKED','AVAILABLE') AND ((wb_guard.actor_role()='PARTICIPANT' AND EXISTS(SELECT 1 FROM public.users u WHERE u.id=psychologist_id AND u.role='PSYCHOLOGIST' AND u.is_active)) OR (wb_guard.actor_role()='PSYCHOLOGIST' AND psychologist_id=wb_guard.subject())));

-- Pure boundary predicate used by both authoritative mutation and projected UI eligibility.
CREATE FUNCTION wb_guard.cancellation_allowed(actor_role text,appointment_status text,starts_at timestamptz,at_time timestamptz) RETURNS boolean
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(appointment_status IN('PENDING','CONFIRMED') AND CASE actor_role WHEN 'PARTICIPANT' THEN at_time<=starts_at-interval '24 hours' WHEN 'PSYCHOLOGIST' THEN at_time<starts_at ELSE false END,false)
$$;
REVOKE ALL ON FUNCTION wb_guard.cancellation_allowed(text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wb_guard.cancellation_allowed(text,text,timestamptz,timestamptz) TO wb_booking,wb_display_projection;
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
 VALUES(appointment,actor,psychologist_id,latest.id,r.id,slot.id,nullif(note,''),'PENDING',start_at,end_at,now_at,now_at);
 consent:=wb_guard.d_new_consent(actor,latest.id,r.id,psychologist_id,appointment,end_at);
 RETURN jsonb_build_object('appointmentId',appointment,'consultationSessionId',NULL,'consentId',consent,'status','PENDING','scheduledStartAt',start_at,'scheduledEndAt',end_at);
END $$;
CREATE OR REPLACE FUNCTION wb_guard.appointment_views(target uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb; role_name text:=wb_guard.actor_role();
BEGIN
 IF role_name IS NULL OR role_name NOT IN('PARTICIPANT','PSYCHOLOGIST') THEN RAISE EXCEPTION 'Party required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
 'appointmentId',a.id,'status',CASE WHEN a.resolution_action='REJECT' THEN 'REJECTED' ELSE a.status::text END,
 'cancellationReason',a.cancellation_reason,'cancelledBy',a.cancelled_by,'cancelledAt',a.cancelled_at,'approvedAt',a.approved_at,
 'cancelDeadline',to_char((a.scheduled_start_at-interval '24 hours') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'canCancel',wb_guard.cancellation_allowed(role_name,a.status::text,a.scheduled_start_at,clock_timestamp()),
 'canAccept',role_name='PSYCHOLOGIST' AND a.status='PENDING' AND clock_timestamp()<a.scheduled_start_at,
 'canReject',role_name='PSYCHOLOGIST' AND a.status='PENDING',
'scheduledStartAt',to_char(a.scheduled_start_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'scheduledEndAt',to_char(a.scheduled_end_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'bookedAt',to_char(a.booked_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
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
CREATE OR REPLACE FUNCTION wb_guard.d_expire(target uuid) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE a public.appointments; s public.consultation_sessions; c public.consents; boundary record; n integer:=0; now_at timestamptz;
BEGIN
 PERFORM wb_guard.d_actor();
 SELECT * INTO a FROM public.appointments WHERE id=target;
 SELECT * INTO s FROM public.consultation_sessions WHERE appointment_id=target;
 IF a.id IS NULL THEN RAISE EXCEPTION 'Appointment unavailable' USING ERRCODE='42501'; END IF;
 FOR c IN SELECT * FROM public.consents WHERE appointment_id=target AND consent_type='APPOINTMENT_REPORT_ACCESS' AND revoked_at IS NULL AND expired_at IS NULL ORDER BY id FOR UPDATE LOOP
  now_at:=date_trunc('milliseconds',clock_timestamp());
  SELECT * INTO boundary FROM (VALUES
   (c.expires_at,false,1),(a.scheduled_end_at,false,2),(a.cancelled_at,false,3),
   (a.completed_at,s.ended_by='PSYCHOLOGIST',4),
   (CASE WHEN a.status='CANCELLED' AND a.cancelled_at IS NULL THEN a.updated_at END,false,5),
   (CASE WHEN a.status='COMPLETED' AND a.completed_at IS NULL THEN a.updated_at END,s.ended_by='PSYCHOLOGIST',6),
   (CASE WHEN a.status='RESCHEDULED' THEN a.updated_at END,false,7),
   (CASE WHEN a.status='NO_SHOW' THEN coalesce(s.ended_at,s.updated_at,a.updated_at) END,s.ended_by='PSYCHOLOGIST',8),
   (s.ended_at,s.ended_by='PSYCHOLOGIST',9),
   (CASE WHEN s.ended_at IS NULL AND s.status IN ('COMPLETED','CLOSED','NO_SHOW') THEN coalesce(s.updated_at,a.updated_at) END,s.ended_by='PSYCHOLOGIST',10)
  ) AS v(at,by_psychologist,priority) WHERE at>=c.granted_at AND at<=now_at ORDER BY at,priority LIMIT 1;
  IF FOUND THEN
   UPDATE public.consents SET expired_at=boundary.at WHERE id=c.id;
   INSERT INTO public.consent_audit_events(id,consent_id,actor_type,actor_user_id,action,occurred_at)
   VALUES(gen_random_uuid(),c.id,CASE WHEN boundary.by_psychologist THEN 'USER' ELSE 'SYSTEM' END::public."ConsentAuditActorType",CASE WHEN boundary.by_psychologist THEN a.psychologist_id END,'EXPIRED',now_at);
   n:=n+1;
  END IF;
 END LOOP;
 RETURN n;
END $$;

-- Versioned entry point prevents older hosted booking semantics from silently confirming.
CREATE FUNCTION wb_guard.request_appointment(psychologist_id uuid,assessment_id uuid,report_id uuid,slot_id uuid,affirmative boolean,note text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT wb_guard.book_appointment(psychologist_id,assessment_id,report_id,slot_id,affirmative,note)
$$;
CREATE FUNCTION wb_guard.appointment_action(target uuid,operation text,reason text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=wb_guard.d_actor(); role_name text:=wb_guard.actor_role(); a public.appointments; t timestamptz; c public.consents;
BEGIN
 IF operation IS NULL OR operation NOT IN('ACCEPT','REJECT','CANCEL') OR char_length(reason)>500 THEN RAISE EXCEPTION 'INVALID_APPOINTMENT_ACTION' USING ERRCODE='22023'; END IF;
 a:=wb_guard.d_lock_appointment(target);
 IF (role_name='PARTICIPANT' AND (a.participant_id<>actor OR operation<>'CANCEL')) OR (role_name='PSYCHOLOGIST' AND a.psychologist_id<>actor) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF role_name='PSYCHOLOGIST' AND operation='CANCEL' AND nullif(btrim(reason),'') IS NULL THEN RAISE EXCEPTION 'CANCELLATION_REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 -- Same actor/action retries return committed state without touching slots or audit.
 IF (operation='ACCEPT' AND a.status='CONFIRMED' AND a.approved_at IS NOT NULL) OR
    (a.status='CANCELLED' AND a.resolution_action=operation AND a.cancelled_by=actor) THEN
   RETURN jsonb_build_object('appointmentId',a.id,'unchanged',true);
 END IF;
 IF a.status NOT IN('PENDING','CONFIRMED') OR (operation IN('ACCEPT','REJECT') AND a.status<>'PENDING') THEN RAISE EXCEPTION 'APPOINTMENT_STATE_CONFLICT'; END IF;
 -- Lock order: parties, appointment/session, slot, consent. Booking locks the same slot.
 PERFORM id FROM public.psychologist_availability WHERE id=a.availability_id FOR UPDATE;
 t:=clock_timestamp();
 IF (operation='ACCEPT' AND t>=a.scheduled_start_at) OR (operation='CANCEL' AND NOT wb_guard.cancellation_allowed(role_name,a.status::text,a.scheduled_start_at,t)) THEN RAISE EXCEPTION 'CANCELLATION_DEADLINE_PASSED'; END IF;
 IF operation='ACCEPT' THEN
  UPDATE public.appointments SET status='CONFIRMED',approved_at=t,updated_at=t WHERE id=a.id;
  INSERT INTO public.consultation_sessions(id,appointment_id,status,scheduled_start_at,scheduled_end_at,updated_at)
  VALUES(gen_random_uuid(),a.id,'SCHEDULED',a.scheduled_start_at,a.scheduled_end_at,t);
 ELSE
  UPDATE public.appointments SET status='CANCELLED',cancelled_at=t,cancelled_by=actor,cancellation_reason=nullif(btrim(reason),''),resolution_action=operation,updated_at=t WHERE id=a.id;
  UPDATE public.consultation_sessions SET status='CLOSED',ended_at=t,ended_by='SYSTEM',updated_at=t WHERE appointment_id=a.id AND ended_at IS NULL;
  FOR c IN SELECT * FROM public.consents WHERE appointment_id=a.id AND consent_type='APPOINTMENT_REPORT_ACCESS' AND revoked_at IS NULL AND expired_at IS NULL ORDER BY id FOR UPDATE LOOP
   UPDATE public.consents SET expired_at=t WHERE id=c.id;
   INSERT INTO public.consent_audit_events(id,consent_id,actor_type,actor_user_id,action,occurred_at) VALUES(gen_random_uuid(),c.id,'USER',actor,'EXPIRED',t);
  END LOOP;
  IF a.scheduled_start_at>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM public.appointments x WHERE x.availability_id=a.availability_id AND x.id<>a.id AND x.status IN('PENDING','CONFIRMED','IN_PROGRESS')) THEN
   UPDATE public.psychologist_availability SET status='AVAILABLE',updated_at=t WHERE id=a.availability_id AND status='BOOKED';
   IF NOT FOUND THEN RAISE EXCEPTION 'APPOINTMENT_SLOT_INCONSISTENT'; END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('appointmentId',a.id,'unchanged',false);
END $$;
GRANT UPDATE(status,ended_at,ended_by,updated_at) ON public.consultation_sessions TO wb_booking;
GRANT CREATE ON SCHEMA wb_guard TO wb_booking;
ALTER FUNCTION wb_guard.cancellation_allowed(text,text,timestamptz,timestamptz) OWNER TO wb_booking;
ALTER FUNCTION wb_guard.request_appointment(uuid,uuid,uuid,uuid,boolean,text) OWNER TO wb_booking;
ALTER FUNCTION wb_guard.appointment_action(uuid,text,text) OWNER TO wb_booking;
REVOKE CREATE ON SCHEMA wb_guard FROM wb_booking;
REVOKE ALL ON FUNCTION wb_guard.request_appointment(uuid,uuid,uuid,uuid,boolean,text),wb_guard.appointment_action(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION wb_guard.request_appointment(uuid,uuid,uuid,uuid,boolean,text),wb_guard.appointment_action(uuid,text,text) TO website_runtime;
REVOKE wb_booking,wb_consent,wb_display_projection FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $verify$ BEGIN
 IF has_schema_privilege('wb_booking','wb_guard','CREATE') THEN RAISE EXCEPTION 'Temporary schema CREATE privilege remains'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc WHERE oid IN('wb_guard.cancellation_allowed(text,text,timestamptz,timestamptz)'::regprocedure,'wb_guard.request_appointment(uuid,uuid,uuid,uuid,boolean,text)'::regprocedure,'wb_guard.appointment_action(uuid,text,text)'::regprocedure) AND proowner<>'wb_booking'::regrole) THEN RAISE EXCEPTION 'Unexpected lifecycle function owner'; END IF;
 IF EXISTS(SELECT 1 FROM wb_lifecycle_acl old JOIN pg_proc p USING(oid) WHERE (p.proowner,p.proacl) IS DISTINCT FROM (old.proowner,old.proacl)) THEN RAISE EXCEPTION 'Gateway owner/ACL changed'; END IF;
 IF EXISTS(SELECT 1 FROM wb_lifecycle_schema old JOIN pg_namespace n USING(oid) WHERE (n.nspowner,n.nspacl) IS DISTINCT FROM (old.nspowner,old.nspacl)) THEN RAISE EXCEPTION 'Schema owner/ACL changed'; END IF;
 IF EXISTS (
   WITH actual AS (
     SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members
     WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_identity_guard'::regrole)
   ), differences AS (
     (SELECT * FROM actual EXCEPT ALL SELECT * FROM wb_lifecycle_memberships)
     UNION ALL
     (SELECT * FROM wb_lifecycle_memberships EXCEPT ALL SELECT * FROM actual)
   ) SELECT 1 FROM differences
 ) THEN RAISE EXCEPTION 'Operator membership baseline changed or temporary membership remains'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid IN('wb_guard.request_appointment(uuid,uuid,uuid,uuid,boolean,text)'::regprocedure,'wb_guard.appointment_action(uuid,text,text)'::regprocedure) AND (a.grantee NOT IN('website_runtime'::regrole,'wb_booking'::regrole) OR (a.grantee='website_runtime'::regrole AND a.is_grantable))) THEN RAISE EXCEPTION 'Unexpected lifecycle ACL'; END IF;
END $verify$;
COMMIT;

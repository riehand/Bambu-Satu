-- Manual Phase 5 only. NOT APPLIED HOSTED. Keep WELLBEING_CONSULTATION_POLICY unset until review.
-- Set wellbeing.approved_hosted_ref on the verified TLS connection; use psql -X -v ON_ERROR_STOP=1.
-- Recovery: errors roll back this transaction. After success disable the application opt-in,
-- retain messages/audit, and forward-repair; never delete history or rerun older patches.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $$ BEGIN
 IF current_user<>'postgres' OR current_setting('wellbeing.approved_hosted_ref',true) IS DISTINCT FROM 'bofoowyzlnfhwcstlmgp' THEN RAISE EXCEPTION 'Verified operator/target required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.appointment_action(uuid,text,text)') AND proowner='wb_booking'::regrole AND md5(replace(prosrc,chr(13),''))='9632bdce106021d582375e0fea989258') THEN RAISE EXCEPTION 'Phase 4 gateway drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='wb_guard.d_expire(uuid)'::regprocedure AND NOT prosecdef AND proowner=current_user::regrole AND md5(replace(prosrc,chr(13),''))='29b930e4f1fc320e5b25e239ac286631') THEN RAISE EXCEPTION 'Consent expiry prerequisite drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='wb_guard'::regnamespace AND proname IN('refresh_consultation','refresh_consultations','transition_consultation','d_chat_open','send_message','read_messages','confirm_message')) THEN RAISE EXCEPTION 'Phase 5 object already exists; do not replay'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='public.guard_consultation_message()'::regprocedure AND NOT prosecdef AND md5(replace(prosrc,chr(13),''))='67d85abc537272fecf4fdf41be9b0067') THEN RAISE EXCEPTION 'Message trigger drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('wb_booking','wb_identity_guard') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN RAISE EXCEPTION 'Unsafe internal authority'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class WHERE oid IN('public.appointments'::regclass,'public.consultation_sessions'::regclass,'public.consultation_messages'::regclass,'public.consents'::regclass) AND NOT relrowsecurity) THEN RAISE EXCEPTION 'RLS required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_guard' AND nspowner='wb_identity_guard'::regrole) OR has_schema_privilege('wb_booking','wb_guard','CREATE') OR has_schema_privilege('wb_booking','public','CREATE') THEN RAISE EXCEPTION 'Schema ownership/ACL drift'; END IF;
 IF (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_identity_guard'::regrole))<>2 OR
    (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid IN('wb_booking'::regrole,'wb_identity_guard'::regrole) AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)<>2 THEN RAISE EXCEPTION 'Operator ADMIN-only baseline drift'; END IF;
END $$;
CREATE TEMP TABLE phase5_members ON COMMIT DROP AS SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=current_user::regrole;
CREATE TEMP TABLE phase5_schema ON COMMIT DROP AS SELECT oid,nspowner,nspacl FROM pg_namespace WHERE nspname IN('public','wb_guard');
CREATE TEMP TABLE phase5_functions ON COMMIT DROP AS SELECT oid,proowner,proacl,prosrc,prosecdef,proconfig FROM pg_proc WHERE pronamespace='wb_guard'::regnamespace;
GRANT wb_booking,wb_identity_guard TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT CREATE ON SCHEMA wb_guard,public TO wb_booking;
-- Reuse internal NOLOGIN booking authority and its existing party-scoped RLS/lock order.
-- No clinical column grants, runtime role memberships, or direct message access.
GRANT UPDATE(completed_at) ON public.appointments TO wb_booking;
GRANT UPDATE(participant_checked_in_at,psychologist_checked_in_at,started_at,end_reason) ON public.consultation_sessions TO wb_booking;
GRANT SELECT,INSERT ON public.consultation_messages TO wb_booking;
CREATE POLICY wb_phase5_messages ON public.consultation_messages FOR ALL TO wb_booking
 USING(EXISTS(SELECT 1 FROM public.consultation_sessions s WHERE s.id=consultation_session_id))
 WITH CHECK(sender_id=wb_guard.subject() AND EXISTS(SELECT 1 FROM public.consultation_sessions s WHERE s.id=consultation_session_id));
-- The existing d_expire body/owner/ACL stays intact. This private invoker helper
-- reuses its reviewed expiry algorithm under the booking authority.
CREATE FUNCTION wb_guard.phase5_expire(target uuid) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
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

-- Baseline from BUSINESS RULES: check-in -10 min, psychologist late +5, no-show +15.
-- Participant-specific late/no-show threshold is intentionally not invented.
CREATE FUNCTION wb_guard.refresh_consultation(target uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE a public.appointments; s public.consultation_sessions; t timestamptz;
BEGIN
 a:=wb_guard.d_lock_appointment(target);
 SELECT * INTO s FROM public.consultation_sessions WHERE appointment_id=a.id;
 IF a.status NOT IN('CONFIRMED','IN_PROGRESS') OR s.id IS NULL OR s.ended_at IS NOT NULL THEN RETURN; END IF;
 IF s.scheduled_start_at<>a.scheduled_start_at OR s.scheduled_end_at<>a.scheduled_end_at OR a.scheduled_end_at-a.scheduled_start_at<>interval '2 hours' THEN RAISE EXCEPTION 'CONSULTATION_INCONSISTENT'; END IF;
 IF (a.status='IN_PROGRESS' AND (s.status<>'IN_PROGRESS' OR s.started_at IS NULL OR s.participant_checked_in_at IS NULL OR s.psychologist_checked_in_at IS NULL)) OR (a.status='CONFIRMED' AND (s.started_at IS NOT NULL OR s.status NOT IN('SCHEDULED','READY','PARTICIPANT_LATE','PSYCHOLOGIST_LATE'))) THEN RAISE EXCEPTION 'CONSULTATION_INCONSISTENT'; END IF;
 t:=clock_timestamp();
 IF a.status='CONFIRMED' AND s.psychologist_checked_in_at IS NULL AND t>=a.scheduled_start_at+interval '15 minutes' THEN
  UPDATE public.consultation_sessions SET status='NO_SHOW',ended_at=t,ended_by='SYSTEM',end_reason='PSYCHOLOGIST_NO_SHOW',updated_at=t WHERE id=s.id;
  UPDATE public.appointments SET status='NO_SHOW',updated_at=t WHERE id=a.id;
  PERFORM wb_guard.phase5_expire(a.id);
 ELSIF t>=a.scheduled_end_at THEN
  UPDATE public.consultation_sessions SET status='CLOSED',ended_at=t,ended_by='SYSTEM',end_reason='SCHEDULED_END_REACHED',updated_at=t WHERE id=s.id;
  UPDATE public.appointments SET status='COMPLETED',completed_at=t,updated_at=t WHERE id=a.id;
  PERFORM wb_guard.phase5_expire(a.id);
 ELSIF a.status='CONFIRMED' AND s.psychologist_checked_in_at IS NULL AND t>=a.scheduled_start_at+interval '5 minutes' THEN
  UPDATE public.consultation_sessions SET status='PSYCHOLOGIST_LATE',updated_at=t WHERE id=s.id AND status<>'PSYCHOLOGIST_LATE';
 END IF;
END $$;
CREATE FUNCTION wb_guard.refresh_consultations() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE target uuid;
BEGIN
 PERFORM wb_guard.d_actor();
 FOR target IN SELECT a.id FROM public.appointments a JOIN public.consultation_sessions s ON s.appointment_id=a.id WHERE a.status IN('CONFIRMED','IN_PROGRESS') AND s.ended_at IS NULL AND clock_timestamp()>=a.scheduled_start_at+interval '5 minutes' ORDER BY a.id LOOP
  PERFORM wb_guard.refresh_consultation(target);
 END LOOP;
END $$;
CREATE FUNCTION wb_guard.transition_consultation(appointment_id uuid,action text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE role_name text:=wb_guard.actor_role(); a public.appointments; s public.consultation_sessions; t timestamptz;
BEGIN
 IF action IS NULL OR action NOT IN('participant-check-in','psychologist-check-in','start','end') THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023'; END IF;
 IF (action='participant-check-in' AND role_name<>'PARTICIPANT') OR (action<>'participant-check-in' AND role_name<>'PSYCHOLOGIST') THEN RAISE EXCEPTION 'Forbidden action' USING ERRCODE='42501'; END IF;
 a:=wb_guard.d_lock_appointment(appointment_id);
 IF a.status NOT IN('CONFIRMED','IN_PROGRESS','COMPLETED','NO_SHOW') THEN RAISE EXCEPTION 'CONSULTATION_TERMINAL'; END IF;
 PERFORM wb_guard.refresh_consultation(a.id);
 SELECT * INTO a FROM public.appointments WHERE id=a.id;
 SELECT * INTO s FROM public.consultation_sessions WHERE consultation_sessions.appointment_id=a.id;
 IF s.id IS NULL THEN RAISE EXCEPTION 'CONSULTATION_INCONSISTENT'; END IF;
 -- Return terminal evidence rather than throwing away automatic finalization via rollback.
 IF s.ended_at IS NOT NULL THEN RETURN jsonb_build_object('appointmentId',a.id,'status',s.status); END IF;
 t:=clock_timestamp();
 IF t<a.scheduled_start_at-interval '10 minutes' OR (action IN('start','end') AND t<a.scheduled_start_at) THEN RAISE EXCEPTION 'CONSULTATION_NOT_OPEN'; END IF;
 IF action='start' THEN
  IF a.status='IN_PROGRESS' AND s.status='IN_PROGRESS' THEN RETURN jsonb_build_object('appointmentId',a.id,'status',s.status); END IF;
  IF a.status<>'CONFIRMED' OR s.started_at IS NOT NULL OR s.participant_checked_in_at IS NULL OR s.psychologist_checked_in_at IS NULL THEN RAISE EXCEPTION 'CHECK_INS_REQUIRED'; END IF;
  UPDATE public.consultation_sessions SET status='IN_PROGRESS',started_at=t,updated_at=t WHERE id=s.id;
  UPDATE public.appointments SET status='IN_PROGRESS',updated_at=t WHERE id=a.id;
 ELSIF action='end' THEN
  IF a.status<>'IN_PROGRESS' OR s.status<>'IN_PROGRESS' THEN RAISE EXCEPTION 'CONSULTATION_NOT_STARTED'; END IF;
  UPDATE public.consultation_sessions SET status='COMPLETED',ended_at=t,ended_by='PSYCHOLOGIST',end_reason='PSYCHOLOGIST_COMPLETED',updated_at=t WHERE id=s.id;
  UPDATE public.appointments SET status='COMPLETED',completed_at=t,updated_at=t WHERE id=a.id;
  PERFORM wb_guard.phase5_expire(a.id);
 ELSE
  IF (action='participant-check-in' AND s.participant_checked_in_at IS NOT NULL) OR (action='psychologist-check-in' AND s.psychologist_checked_in_at IS NOT NULL) THEN RETURN jsonb_build_object('appointmentId',a.id,'status',s.status); END IF;
  IF a.status<>'CONFIRMED' THEN RAISE EXCEPTION 'CONSULTATION_ALREADY_STARTED'; END IF;
  UPDATE public.consultation_sessions SET participant_checked_in_at=CASE WHEN action='participant-check-in' THEN t ELSE participant_checked_in_at END,psychologist_checked_in_at=CASE WHEN action='psychologist-check-in' THEN t ELSE psychologist_checked_in_at END,updated_at=t WHERE id=s.id;
  UPDATE public.consultation_sessions SET status=CASE WHEN participant_checked_in_at IS NOT NULL AND psychologist_checked_in_at IS NOT NULL THEN 'READY' WHEN psychologist_checked_in_at IS NULL AND t>=a.scheduled_start_at+interval '5 minutes' THEN 'PSYCHOLOGIST_LATE' ELSE 'SCHEDULED' END::public."ConsultationSessionStatus" WHERE id=s.id;
 END IF;
 RETURN jsonb_build_object('appointmentId',a.id);
END $$;
-- Existing trigger body remains intact. Deferred firing occurs after definer returns;
-- a constrained trigger owner is required so RLS checks do not silently see zero rows.
ALTER FUNCTION public.guard_consultation_message() OWNER TO wb_booking;
ALTER FUNCTION public.guard_consultation_message() SECURITY DEFINER;
ALTER FUNCTION public.guard_consultation_message() SET search_path=pg_catalog,public,pg_temp;
REVOKE ALL ON FUNCTION public.guard_consultation_message() FROM PUBLIC,website_runtime;
CREATE FUNCTION wb_guard.d_chat_open(target uuid) RETURNS public.consultation_sessions LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE a public.appointments; s public.consultation_sessions; t timestamptz;
BEGIN
 a:=wb_guard.d_lock_appointment(target);
 SELECT * INTO s FROM public.consultation_sessions WHERE appointment_id=a.id;
 t:=clock_timestamp();
 IF s.id IS NULL OR a.status<>'IN_PROGRESS' OR s.status<>'IN_PROGRESS' OR s.started_at IS NULL OR s.ended_at IS NOT NULL OR s.participant_checked_in_at IS NULL OR s.psychologist_checked_in_at IS NULL
 OR s.scheduled_start_at<>a.scheduled_start_at OR s.scheduled_end_at<>a.scheduled_end_at OR t<a.scheduled_start_at OR t>=a.scheduled_end_at THEN RAISE EXCEPTION 'CHAT_CLOSED'; END IF;
 RETURN s;
END $$;
REVOKE ALL ON FUNCTION wb_guard.d_chat_open(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_guard.d_chat_open(uuid) TO wb_booking;
CREATE FUNCTION wb_guard.send_message(appointment_id uuid,client_id uuid,message_body text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE actor uuid:=wb_guard.d_actor(); s public.consultation_sessions; m public.consultation_messages; normalized text;
BEGIN
 IF client_id IS NULL OR message_body IS NULL OR (SELECT coalesce(sum(CASE WHEN ascii(ch)>65535 THEN 2 ELSE 1 END),0) FROM regexp_split_to_table(message_body,'') AS ch)>2000 THEN RAISE EXCEPTION 'Invalid message' USING ERRCODE='22023'; END IF;
 -- ECMAScript trim whitespace, matching the existing Zod command boundary.
 normalized:=btrim(message_body,E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
 IF char_length(normalized)=0 THEN RAISE EXCEPTION 'Invalid message' USING ERRCODE='22023'; END IF;
 s:=wb_guard.d_chat_open(appointment_id);
 SELECT * INTO m FROM public.consultation_messages WHERE consultation_session_id=s.id AND sender_id=actor AND client_message_id=client_id;
 IF FOUND THEN
  IF m.body<>normalized THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  PERFORM wb_guard.d_chat_open(appointment_id);
  RETURN jsonb_build_object('id',m.id,'body',m.body,'createdAt',to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'clientMessageId',m.client_message_id,'replayed',true);
 END IF;
 INSERT INTO public.consultation_messages(id,consultation_session_id,sender_id,client_message_id,body) VALUES(gen_random_uuid(),s.id,actor,client_id,normalized) RETURNING * INTO m;
 RETURN jsonb_build_object('id',m.id,'body',m.body,'createdAt',to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'clientMessageId',m.client_message_id,'replayed',false);
END $$;
CREATE FUNCTION wb_guard.confirm_message(appointment_id uuid,message_id uuid,client_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE actor uuid:=wb_guard.d_actor();
BEGIN
 -- Scoped acknowledgement only. No post-session body/history retrieval.
 RETURN EXISTS(SELECT 1 FROM public.consultation_messages m JOIN public.consultation_sessions s ON s.id=m.consultation_session_id JOIN public.appointments a ON a.id=s.appointment_id
 WHERE a.id=confirm_message.appointment_id AND m.id=message_id AND m.sender_id=actor AND m.client_message_id=client_id);
END $$;
CREATE FUNCTION wb_guard.read_messages(appointment_id uuid,page_size integer DEFAULT 30,cursor_id uuid DEFAULT NULL,direction text DEFAULT 'before') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard,pg_temp AS $$
DECLARE actor uuid:=wb_guard.d_actor(); s public.consultation_sessions; cursor_row public.consultation_messages; items jsonb; more boolean; next_id uuid; latest_id uuid;
BEGIN
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 50 OR direction IS NULL OR direction NOT IN ('before','after') THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 s:=wb_guard.d_chat_open(appointment_id);
 IF cursor_id IS NOT NULL THEN
  SELECT * INTO cursor_row FROM public.consultation_messages WHERE id=cursor_id AND consultation_session_id=s.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_CURSOR' USING ERRCODE='22023'; END IF;
 END IF;
 WITH candidates AS (
  SELECT m.*,row_number() OVER(ORDER BY CASE WHEN direction='after' THEN m.created_at END ASC,CASE WHEN direction='after' THEN m.id END ASC,CASE WHEN direction='before' THEN m.created_at END DESC,CASE WHEN direction='before' THEN m.id END DESC) AS rn
  FROM public.consultation_messages m WHERE consultation_session_id=s.id AND (cursor_id IS NULL OR (direction='after' AND (m.created_at,m.id)>(cursor_row.created_at,cursor_row.id)) OR (direction='before' AND (m.created_at,m.id)<(cursor_row.created_at,cursor_row.id)))
 ), page AS (SELECT * FROM candidates WHERE rn<=page_size+1)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'body',body,'createdAt',to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'own',sender_id=actor,'senderRole',CASE WHEN sender_id=actor THEN wb_guard.actor_role() ELSE CASE WHEN wb_guard.actor_role()='PARTICIPANT' THEN 'PSYCHOLOGIST' ELSE 'PARTICIPANT' END END,'clientMessageId',CASE WHEN sender_id=actor THEN client_message_id END) ORDER BY created_at,id) FILTER(WHERE rn<=page_size),'[]'::jsonb),
 count(*)>page_size,(array_agg(id ORDER BY rn DESC) FILTER(WHERE rn<=page_size))[1],(array_agg(id ORDER BY created_at DESC,id DESC) FILTER(WHERE rn<=page_size))[1]
 INTO items,more,next_id,latest_id FROM page;
 PERFORM wb_guard.d_chat_open(appointment_id); -- recheck wall clock after read
 RETURN jsonb_build_object('items',items,'nextCursor',CASE WHEN more THEN next_id END,'latestCursor',coalesce(latest_id,cursor_id));
END $$;
ALTER FUNCTION wb_guard.send_message(uuid,uuid,text) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.send_message(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_guard.send_message(uuid,uuid,text) TO website_runtime;
ALTER FUNCTION wb_guard.confirm_message(uuid,uuid,uuid) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.confirm_message(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_guard.confirm_message(uuid,uuid,uuid) TO website_runtime;
ALTER FUNCTION wb_guard.read_messages(uuid,integer,uuid,text) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.read_messages(uuid,integer,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_guard.read_messages(uuid,integer,uuid,text) TO website_runtime;
ALTER FUNCTION wb_guard.phase5_expire(uuid) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.phase5_expire(uuid) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.refresh_consultation(uuid) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.refresh_consultation(uuid) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.refresh_consultations() OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.refresh_consultations() FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.transition_consultation(uuid,text) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.transition_consultation(uuid,text) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.d_chat_open(uuid) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.d_chat_open(uuid) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.send_message(uuid,uuid,text) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.send_message(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.read_messages(uuid,integer,uuid,text) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.read_messages(uuid,integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
ALTER FUNCTION wb_guard.confirm_message(uuid,uuid,uuid) OWNER TO wb_booking;
REVOKE ALL ON FUNCTION wb_guard.confirm_message(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.refresh_consultations() TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.transition_consultation(uuid,text) TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.send_message(uuid,uuid,text) TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.read_messages(uuid,integer,uuid,text) TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.confirm_message(uuid,uuid,uuid) TO website_runtime;
REVOKE CREATE ON SCHEMA wb_guard,public FROM wb_booking;
REVOKE wb_booking,wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM phase5_functions old JOIN pg_proc p USING(oid) WHERE (p.proowner,p.proacl,p.prosrc,p.prosecdef,p.proconfig) IS DISTINCT FROM (old.proowner,old.proacl,old.prosrc,old.prosecdef,old.proconfig)) THEN RAISE EXCEPTION 'Existing gateway changed'; END IF;
 IF EXISTS(SELECT 1 FROM phase5_schema old JOIN pg_namespace n USING(oid) WHERE (n.nspowner,n.nspacl) IS DISTINCT FROM (old.nspowner,old.nspacl)) THEN RAISE EXCEPTION 'Schema ACL/owner changed'; END IF;
 IF EXISTS(WITH actual AS(SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE member=current_user::regrole), differences AS((SELECT * FROM actual EXCEPT ALL SELECT * FROM phase5_members) UNION ALL (SELECT * FROM phase5_members EXCEPT ALL SELECT * FROM actual)) SELECT 1 FROM differences) THEN RAISE EXCEPTION 'Operator membership changed'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p WHERE p.pronamespace='wb_guard'::regnamespace AND p.oid NOT IN(SELECT oid FROM phase5_functions) AND p.proowner<>'wb_booking'::regrole) THEN RAISE EXCEPTION 'Unexpected new function owner'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.pronamespace='wb_guard'::regnamespace AND p.oid NOT IN(SELECT oid FROM phase5_functions) AND (a.grantee NOT IN('wb_booking'::regrole,'website_runtime'::regrole) OR (a.grantee='website_runtime'::regrole AND a.is_grantable))) THEN RAISE EXCEPTION 'Unexpected new function ACL'; END IF;
 IF has_table_privilege('website_runtime','public.consultation_messages','SELECT') OR has_table_privilege('website_runtime','public.consultation_messages','INSERT') THEN RAISE EXCEPTION 'Direct runtime chat access forbidden'; END IF;
END $$;
COMMIT;

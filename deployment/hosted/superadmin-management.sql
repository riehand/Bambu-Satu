-- Phase 6 manual patch. Never execute automatically at build/startup.
-- Verify project/TLS and a private recovery point before execution. One transaction;
-- ON_ERROR_STOP rolls back on failure. After COMMIT disable affected admin actions
-- and forward-repair; do not delete audit/history or replay earlier patches.
-- This patch does not alter academic-period rows. Hosted acceptance must NOT
-- replace/deactivate Semester Ganjil 2026/2027 or change its quota without explicit
-- owner authorization. Replacement/concurrency fixtures belong in isolated PostgreSQL.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $$ BEGIN
 IF current_user<>'postgres' OR current_setting('wellbeing.approved_hosted_ref',true) IS DISTINCT FROM 'bofoowyzlnfhwcstlmgp' THEN RAISE EXCEPTION 'Verified target/operator required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolcreaterole AND NOT rolsuper) THEN RAISE EXCEPTION 'Non-superuser CREATEROLE operator required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.operational_counts(date,date)') AND proowner='wb_operational_monitor'::regrole AND md5(replace(prosrc,chr(13),''))='104e448eb6abc3e4d1959225cdc7e5a5') THEN RAISE EXCEPTION 'Operational gateway drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.appointment_action(uuid,text,text)') AND proowner='wb_booking'::regrole AND md5(replace(prosrc,chr(13),''))='9632bdce106021d582375e0fea989258') THEN RAISE EXCEPTION 'Phase 4 prerequisite drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_guard.transition_consultation(uuid,text)') AND proowner='wb_booking'::regrole AND md5(replace(prosrc,chr(13),''))='e72cc588d4c8b723c1a1e98f5b5be02f') THEN RAISE EXCEPTION 'Phase 5 gateway drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_index WHERE indexrelid=to_regclass('public.academic_periods_one_active') AND indisunique AND indisvalid) THEN RAISE EXCEPTION 'Single active period constraint missing'; END IF;
 IF to_regrole('wb_admin_locker') IS NOT NULL OR to_regprocedure('wb_guard.admin_lock()') IS NOT NULL OR to_regrole('wb_admin_management') IS NOT NULL OR to_regclass('wb_guard.admin_events') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='wb_guard'::regnamespace AND proname='admin_management') THEN RAISE EXCEPTION 'Phase 6 collision; do not replay'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_guard' AND nspowner='wb_identity_guard'::regrole) THEN RAISE EXCEPTION 'Schema owner drift'; END IF;
 IF (SELECT count(*) FROM pg_auth_members WHERE member=current_user::regrole AND roleid='wb_identity_guard'::regrole)<>1 OR NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=current_user::regrole AND roleid='wb_identity_guard'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option) THEN RAISE EXCEPTION 'Operator membership drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class WHERE oid IN('public.users'::regclass,'public.academic_periods'::regclass,'public.assessment_sessions'::regclass,'public.appointments'::regclass,'public.consultation_sessions'::regclass,'public.psychologist_profiles'::regclass,'public.psychologist_availability'::regclass) AND NOT relrowsecurity) THEN RAISE EXCEPTION 'RLS prerequisite missing'; END IF;
END $$;
CREATE TEMP TABLE phase6_members ON COMMIT DROP AS SELECT * FROM pg_auth_members WHERE member=current_user::regrole;
CREATE TEMP TABLE phase6_new_members ON COMMIT DROP AS SELECT * FROM pg_auth_members WHERE false;
CREATE TEMP TABLE phase6_schema ON COMMIT DROP AS SELECT oid,nspowner,nspacl FROM pg_namespace WHERE nspname IN('public','wb_guard');
CREATE TEMP TABLE phase6_functions ON COMMIT DROP AS SELECT oid,proowner,proacl,prosrc,prosecdef,proconfig FROM pg_proc WHERE pronamespace IN('wb_guard'::regnamespace,'wb_pdf'::regnamespace);
GRANT wb_identity_guard TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
CREATE ROLE wb_admin_management NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
-- PG17 CREATEROLE grants ADMIN-only from the bootstrap superuser. Never revoke it.
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE roleid='wb_admin_management'::regrole OR member='wb_admin_management'::regrole)<>1 OR NOT EXISTS(
  SELECT 1 FROM pg_auth_members WHERE roleid='wb_admin_management'::regrole AND member=current_user::regrole
  AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option
 ) THEN RAISE EXCEPTION 'Unexpected automatic membership: wb_admin_management'; END IF;
END $$;
INSERT INTO phase6_new_members SELECT * FROM pg_auth_members WHERE roleid='wb_admin_management'::regrole;
GRANT wb_admin_management TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT USAGE ON SCHEMA public,wb_guard TO wb_admin_management;
GRANT CREATE ON SCHEMA wb_guard TO wb_admin_management;
GRANT EXECUTE ON FUNCTION wb_guard.subject(),wb_guard.actor_role() TO wb_admin_management;
GRANT UPDATE(is_active) ON public.users TO wb_admin_management;
GRANT UPDATE(name,start_date,end_date,status,assessment_limit,updated_at) ON public.academic_periods TO wb_admin_management;
GRANT SELECT(id,full_name,role,user_type,is_active,created_at) ON public.users TO wb_admin_management;
GRANT SELECT(user_id,professional_title,qualification,areas_of_focus,languages,consultation_method) ON public.psychologist_profiles TO wb_admin_management;
GRANT SELECT(psychologist_id,availability_date,status) ON public.psychologist_availability TO wb_admin_management;
GRANT SELECT(id,name,start_date,end_date,status,assessment_limit,created_at,updated_at),INSERT(id,name,start_date,end_date,status,assessment_limit,updated_at) ON public.academic_periods TO wb_admin_management;
GRANT SELECT(id,participant_id,academic_period_id,status,started_at,completed_at) ON public.assessment_sessions TO wb_admin_management;
GRANT SELECT(id,participant_id,status,resolution_action,psychologist_id,assessment_session_id,scheduled_start_at,scheduled_end_at) ON public.appointments TO wb_admin_management;
GRANT SELECT(appointment_id,status) ON public.consultation_sessions TO wb_admin_management;
CREATE POLICY wb_admin_read ON public.users FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_read ON public.psychologist_profiles FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_read ON public.psychologist_availability FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_read ON public.academic_periods FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_read ON public.assessment_sessions FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_read ON public.appointments FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_read ON public.consultation_sessions FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY wb_admin_period_create ON public.academic_periods FOR INSERT TO wb_admin_management WITH CHECK(wb_guard.actor_role()='SUPERADMIN' AND status='INACTIVE');
CREATE POLICY wb_admin_user_update ON public.users FOR UPDATE TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN' AND role IN('PARTICIPANT','PSYCHOLOGIST')) WITH CHECK(role IN('PARTICIPANT','PSYCHOLOGIST'));
CREATE POLICY wb_admin_period_update ON public.academic_periods FOR UPDATE TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN') WITH CHECK(wb_guard.actor_role()='SUPERADMIN');
-- New starts require the database's WIB date. Existing sessions retain resume/submit access.
CREATE POLICY wb_phase6_start_dates ON public.assessment_sessions AS RESTRICTIVE FOR INSERT TO website_runtime WITH CHECK(EXISTS(SELECT 1 FROM public.academic_periods p WHERE p.id=academic_period_id AND p.status='ACTIVE' AND (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN p.start_date AND p.end_date));
CREATE TABLE wb_guard.admin_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN('PERIOD_CREATED','PERIOD_EDITED','PERIOD_ACTIVATED','PERIOD_DEACTIVATED','QUOTA_INCREASED','ACCOUNT_STATUS_CHANGED')), target_type text NOT NULL CHECK(target_type IN('ACADEMIC_PERIOD','USER')),
 target_id uuid NOT NULL, previous_value jsonb, new_value jsonb, reason text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), outcome text NOT NULL CHECK(outcome='SUCCESS')
);
CREATE INDEX admin_events_created_idx ON wb_guard.admin_events(created_at,id);
CREATE INDEX admin_events_actor_idx ON wb_guard.admin_events(actor_user_id,created_at);
ALTER TABLE wb_guard.admin_events OWNER TO wb_identity_guard;
ALTER TABLE wb_guard.admin_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wb_guard.admin_events FROM PUBLIC,anon,authenticated,service_role,website_runtime;
GRANT SELECT,INSERT ON wb_guard.admin_events TO wb_admin_management;
CREATE POLICY admin_events_read ON wb_guard.admin_events FOR SELECT TO wb_admin_management USING(wb_guard.actor_role()='SUPERADMIN');
CREATE POLICY admin_events_insert ON wb_guard.admin_events FOR INSERT TO wb_admin_management WITH CHECK(wb_guard.actor_role()='SUPERADMIN' AND actor_user_id=wb_guard.subject());
-- PostgreSQL LOCK requires table-level privileges (column grants are insufficient).
-- This isolated NOLOGIN authority has no data policies: a restrictive false policy
-- denies every row operation even if unrelated permissive policies exist.
CREATE ROLE wb_admin_locker NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
-- PG17 CREATEROLE grants ADMIN-only from the bootstrap superuser. Never revoke it.
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE roleid='wb_admin_locker'::regrole OR member='wb_admin_locker'::regrole)<>1 OR NOT EXISTS(
  SELECT 1 FROM pg_auth_members WHERE roleid='wb_admin_locker'::regrole AND member=current_user::regrole
  AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option
 ) THEN RAISE EXCEPTION 'Unexpected automatic membership: wb_admin_locker'; END IF;
END $$;
INSERT INTO phase6_new_members SELECT * FROM pg_auth_members WHERE roleid='wb_admin_locker'::regrole;
GRANT wb_admin_locker TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT USAGE,CREATE ON SCHEMA wb_guard TO wb_admin_locker;
GRANT USAGE ON SCHEMA public TO wb_admin_locker;
GRANT EXECUTE ON FUNCTION wb_guard.actor_role() TO wb_admin_locker;
GRANT UPDATE ON public.users,public.academic_periods,public.assessment_sessions,public.appointments,public.consultation_sessions TO wb_admin_locker;
CREATE POLICY wb_admin_lock_only ON public.users AS RESTRICTIVE TO wb_admin_locker USING(false) WITH CHECK(false);
CREATE POLICY wb_admin_lock_only ON public.academic_periods AS RESTRICTIVE TO wb_admin_locker USING(false) WITH CHECK(false);
CREATE POLICY wb_admin_lock_only ON public.assessment_sessions AS RESTRICTIVE TO wb_admin_locker USING(false) WITH CHECK(false);
CREATE POLICY wb_admin_lock_only ON public.appointments AS RESTRICTIVE TO wb_admin_locker USING(false) WITH CHECK(false);
CREATE POLICY wb_admin_lock_only ON public.consultation_sessions AS RESTRICTIVE TO wb_admin_locker USING(false) WITH CHECK(false);
CREATE FUNCTION wb_guard.admin_lock() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET lock_timeout='2s' AS $$
BEGIN
 IF wb_guard.actor_role() IS DISTINCT FROM 'SUPERADMIN' THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 LOCK TABLE public.users IN EXCLUSIVE MODE;
 LOCK TABLE public.academic_periods IN EXCLUSIVE MODE;
 LOCK TABLE public.assessment_sessions,public.appointments,public.consultation_sessions IN SHARE MODE;
END $$;
ALTER FUNCTION wb_guard.admin_lock() OWNER TO wb_admin_locker;
REVOKE ALL ON FUNCTION wb_guard.admin_lock() FROM PUBLIC,anon,authenticated,service_role,website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.admin_lock() TO wb_admin_management;
REVOKE CREATE ON SCHEMA wb_guard FROM wb_admin_locker;
REVOKE wb_admin_locker FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
CREATE FUNCTION wb_guard.admin_management(operation text,q jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,wb_guard,pg_temp SET lock_timeout='2s' AS $$
DECLARE actor uuid; d1 date; d2 date; t1 timestamptz; t2 timestamptz; per uuid; lim integer:=10; cur uuid; at_time timestamptz;
 old_period public.academic_periods; target_period public.academic_periods; target_user record; old_value jsonb; action_name text; today date;
 items jsonb; active jsonb; result jsonb; last_id uuid; last_time timestamptz; new_id uuid; allowed text[]; cursor_obj jsonb;
BEGIN
 actor:=wb_guard.subject();
 IF wb_guard.actor_role() IS DISTINCT FROM 'SUPERADMIN' THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF q IS NULL OR jsonb_typeof(q)<>'object' OR operation IS NULL THEN RAISE EXCEPTION 'Invalid command' USING ERRCODE='22023'; END IF;
 allowed:=CASE operation
 WHEN 'overview' THEN ARRAY['from','to','periodId']
 WHEN 'periods' THEN ARRAY['limit','cursor','status'] WHEN 'period' THEN ARRAY['id']
 WHEN 'create-period' THEN ARRAY['name','startDate','endDate','assessmentLimit']
 WHEN 'edit-period' THEN ARRAY['id','name','startDate','endDate','assessmentLimit','reason']
 WHEN 'activate-period' THEN ARRAY['id','expectedActiveId','reason'] WHEN 'deactivate-period' THEN ARRAY['id','reason']
 WHEN 'increase-quota' THEN ARRAY['id','assessmentLimit','reason'] WHEN 'account-status' THEN ARRAY['id','active','expectedActive','reason']
 WHEN 'users' THEN ARRAY['limit','cursor','search','role','status','userType'] WHEN 'user' THEN ARRAY['id']
 WHEN 'psychologists' THEN ARRAY['from','to','limit','cursor','active']
 WHEN 'appointments' THEN ARRAY['from','to','periodId','limit','cursor','status']
 WHEN 'audit' THEN ARRAY['from','to','limit','cursor','action','actorUserId'] END;
 IF allowed IS NULL OR EXISTS(SELECT 1 FROM jsonb_object_keys(q) k WHERE NOT k=ANY(allowed)) THEN RAISE EXCEPTION 'Unsupported operation/fields' USING ERRCODE='22023'; END IF;
 IF q ? 'limit' THEN lim:=(q->>'limit')::integer; END IF;
 IF lim IS NULL OR lim NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid limit' USING ERRCODE='22023'; END IF;
 IF operation IN('overview','psychologists','appointments','audit') THEN
  IF coalesce(q->>'from','')!~'^\d{4}-\d{2}-\d{2}$' OR coalesce(q->>'to','')!~'^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Invalid dates' USING ERRCODE='22023'; END IF;
  d1:=(q->>'from')::date; d2:=(q->>'to')::date;
  IF d2<d1 OR d2-d1>=93 THEN RAISE EXCEPTION 'Invalid range' USING ERRCODE='22023'; END IF;
  t1:=d1::timestamp AT TIME ZONE 'Asia/Jakarta';t2:=(d2+1)::timestamp AT TIME ZONE 'Asia/Jakarta';
 END IF;
 per:=(q->>'periodId')::uuid;
 IF per IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.academic_periods WHERE id=per) THEN RAISE EXCEPTION 'PERIOD_NOT_FOUND'; END IF;
 IF operation='appointments' AND q ? 'cursor' THEN
  cursor_obj:=convert_from(decode(rpad(translate(q->>'cursor','-_','+/'),((length(q->>'cursor')+3)/4)*4,'='),'base64'),'UTF8')::jsonb;
  cur:=(cursor_obj->>'id')::uuid;at_time:=(cursor_obj->>'at')::timestamptz;
  IF cur IS NULL OR at_time IS NULL THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 ELSE cur:=(q->>'cursor')::uuid; END IF;
 IF operation IN('periods','period','overview') THEN
  SELECT jsonb_build_object('id',id,'name',name,'startDate',start_date,'endDate',end_date,'assessmentLimit',assessment_limit,'status',status) INTO active FROM public.academic_periods WHERE status='ACTIVE';
 END IF;
 IF operation IN('create-period','edit-period','activate-period','deactivate-period','increase-quota','account-status') THEN
  -- Match existing workflows' user-first locking; exclude concurrent starts/bookings and
  -- drain ongoing writes before checking prerequisites. Short lock timeout fails closed.
  PERFORM wb_guard.admin_lock();
  IF wb_guard.actor_role() IS DISTINCT FROM 'SUPERADMIN' THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
  today:=(clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date;
  IF operation<>'create-period' AND coalesce(length(btrim(q->>'reason')),0) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'ADMIN_REASON_REQUIRED'; END IF;
 END IF;
 IF operation='account-status' THEN
  IF jsonb_typeof(q->'active') IS DISTINCT FROM 'boolean' OR jsonb_typeof(q->'expectedActive') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid status' USING ERRCODE='22023'; END IF;
  SELECT id,role,is_active INTO target_user FROM public.users WHERE id=(q->>'id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;
  IF target_user.id=actor OR target_user.role NOT IN('PARTICIPANT','PSYCHOLOGIST') THEN RAISE EXCEPTION 'Protected account' USING ERRCODE='42501'; END IF;
  IF target_user.is_active IS DISTINCT FROM (q->>'expectedActive')::boolean THEN RAISE EXCEPTION 'ADMIN_STATE_CONFLICT'; END IF;
  IF target_user.is_active=(q->>'active')::boolean THEN RETURN jsonb_build_object('id',target_user.id,'active',target_user.is_active); END IF;
  IF NOT (q->>'active')::boolean AND (
   EXISTS(SELECT 1 FROM public.assessment_sessions WHERE participant_id=target_user.id AND status='IN_PROGRESS') OR
   EXISTS(SELECT 1 FROM public.appointments WHERE (participant_id=target_user.id OR psychologist_id=target_user.id) AND status IN('PENDING','CONFIRMED','IN_PROGRESS')) OR
   EXISTS(SELECT 1 FROM public.consultation_sessions c JOIN public.appointments a ON a.id=c.appointment_id WHERE (a.participant_id=target_user.id OR a.psychologist_id=target_user.id) AND c.status NOT IN('COMPLETED','CLOSED','NO_SHOW'))
  ) THEN RAISE EXCEPTION 'ACCOUNT_HAS_ACTIVE_WORK'; END IF;
  UPDATE public.users SET is_active=(q->>'active')::boolean WHERE id=target_user.id;
  INSERT INTO wb_guard.admin_events(actor_user_id,action,target_type,target_id,previous_value,new_value,reason,outcome) VALUES(actor,'ACCOUNT_STATUS_CHANGED','USER',target_user.id,jsonb_build_object('active',target_user.is_active),jsonb_build_object('active',(q->>'active')::boolean),btrim(q->>'reason'),'SUCCESS');
  RETURN jsonb_build_object('id',target_user.id,'active',(q->>'active')::boolean);
 ELSIF operation IN('edit-period','activate-period','deactivate-period','increase-quota') THEN
  SELECT * INTO target_period FROM public.academic_periods WHERE id=(q->>'id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'PERIOD_NOT_FOUND'; END IF;
  old_value:=jsonb_build_object('name',target_period.name,'startDate',target_period.start_date,'endDate',target_period.end_date,'status',target_period.status,'assessmentLimit',target_period.assessment_limit);
  IF operation IN('edit-period','activate-period') AND (target_period.status<>'INACTIVE' OR target_period.end_date<today OR EXISTS(SELECT 1 FROM public.assessment_sessions WHERE academic_period_id=target_period.id) OR EXISTS(SELECT 1 FROM wb_guard.admin_events WHERE target_id=target_period.id AND action IN('PERIOD_ACTIVATED','PERIOD_DEACTIVATED'))) THEN RAISE EXCEPTION 'PERIOD_IMMUTABLE'; END IF;
  IF operation='edit-period' THEN
   IF coalesce(length(btrim(q->>'name')),0) NOT BETWEEN 1 AND 120 OR coalesce(q->>'assessmentLimit','')!~'^\d+$' OR (q->>'assessmentLimit')::bigint>2147483647 THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
   d1:=(q->>'startDate')::date;d2:=(q->>'endDate')::date;
   IF d1 IS NULL OR d2 IS NULL OR d2<d1 OR d2<today THEN RAISE EXCEPTION 'PERIOD_OUTSIDE_DATES'; END IF;
   UPDATE public.academic_periods SET name=btrim(q->>'name'),start_date=d1,end_date=d2,assessment_limit=(q->>'assessmentLimit')::integer,updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE id=target_period.id;
   action_name:='PERIOD_EDITED';
  ELSIF operation='activate-period' THEN
   IF today NOT BETWEEN target_period.start_date AND target_period.end_date THEN RAISE EXCEPTION 'PERIOD_OUTSIDE_DATES'; END IF;
   SELECT * INTO old_period FROM public.academic_periods WHERE status='ACTIVE';
   IF NOT q ? 'expectedActiveId' OR old_period.id IS DISTINCT FROM (q->>'expectedActiveId')::uuid THEN RAISE EXCEPTION 'ADMIN_STATE_CONFLICT'; END IF;
   IF EXISTS(SELECT 1 FROM public.assessment_sessions WHERE academic_period_id=old_period.id AND status='IN_PROGRESS') THEN RAISE EXCEPTION 'PERIOD_HAS_IN_PROGRESS'; END IF;
   IF old_period.id IS NOT NULL THEN
    UPDATE public.academic_periods SET status='INACTIVE',updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE id=old_period.id;
    INSERT INTO wb_guard.admin_events(actor_user_id,action,target_type,target_id,previous_value,new_value,reason,outcome) VALUES(actor,'PERIOD_DEACTIVATED','ACADEMIC_PERIOD',old_period.id,'{"status":"ACTIVE"}','{"status":"INACTIVE"}',btrim(q->>'reason'),'SUCCESS');
   END IF;
   UPDATE public.academic_periods SET status='ACTIVE',updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE id=target_period.id;
   action_name:='PERIOD_ACTIVATED';
  ELSIF operation='deactivate-period' THEN
   IF target_period.status<>'ACTIVE' THEN RAISE EXCEPTION 'ADMIN_STATE_CONFLICT'; END IF;
   IF EXISTS(SELECT 1 FROM public.assessment_sessions WHERE academic_period_id=target_period.id AND status='IN_PROGRESS') THEN RAISE EXCEPTION 'PERIOD_HAS_IN_PROGRESS'; END IF;
   UPDATE public.academic_periods SET status='INACTIVE',updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE id=target_period.id;
   action_name:='PERIOD_DEACTIVATED';
  ELSE
   IF target_period.status<>'ACTIVE' OR today NOT BETWEEN target_period.start_date AND target_period.end_date THEN RAISE EXCEPTION 'PERIOD_IMMUTABLE'; END IF;
   IF coalesce(q->>'assessmentLimit','')!~'^\d+$' OR (q->>'assessmentLimit')::bigint>2147483647 OR (q->>'assessmentLimit')::bigint<=target_period.assessment_limit THEN RAISE EXCEPTION 'QUOTA_MUST_INCREASE'; END IF;
   UPDATE public.academic_periods SET assessment_limit=(q->>'assessmentLimit')::integer,updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE id=target_period.id;
   action_name:='QUOTA_INCREASED';
  END IF;
  SELECT jsonb_build_object('id',id,'name',name,'startDate',start_date,'endDate',end_date,'status',status,'assessmentLimit',assessment_limit) INTO result FROM public.academic_periods WHERE id=target_period.id;
  INSERT INTO wb_guard.admin_events(actor_user_id,action,target_type,target_id,previous_value,new_value,reason,outcome) VALUES(actor,action_name,'ACADEMIC_PERIOD',target_period.id,old_value,result-'id',btrim(q->>'reason'),'SUCCESS');
  RETURN result;
 END IF;
 IF operation='overview' THEN
  SELECT jsonb_build_object(
   'totalParticipants',count(*) FILTER(WHERE role='PARTICIPANT'),
   'activeParticipants',count(*) FILTER(WHERE role='PARTICIPANT' AND is_active),
   'students',count(*) FILTER(WHERE role='PARTICIPANT' AND user_type='STUDENT'),
   'lecturers',count(*) FILTER(WHERE role='PARTICIPANT' AND user_type='LECTURER'),
   'activePsychologists',count(*) FILTER(WHERE role='PSYCHOLOGIST' AND is_active)) INTO result FROM public.users;
  result:=result||jsonb_build_object('assessmentsStarted',(SELECT count(*) FROM public.assessment_sessions WHERE (per IS NULL OR academic_period_id=per) AND started_at>=t1 AT TIME ZONE 'UTC' AND started_at<t2 AT TIME ZONE 'UTC'),
   'assessmentsCompleted',(SELECT count(*) FROM public.assessment_sessions WHERE (per IS NULL OR academic_period_id=per) AND status='COMPLETED' AND completed_at>=t1 AT TIME ZONE 'UTC' AND completed_at<t2 AT TIME ZONE 'UTC'),
   'appointments',(SELECT coalesce(jsonb_agg(v),'[]'::jsonb) FROM (SELECT CASE WHEN a.resolution_action='REJECT' THEN 'REJECTED' ELSE a.status::text END AS status,count(*) AS count FROM public.appointments a JOIN public.assessment_sessions s ON s.id=a.assessment_session_id WHERE a.scheduled_start_at>=t1 AND a.scheduled_start_at<t2 AND (per IS NULL OR s.academic_period_id=per) GROUP BY 1) v),
   'consultations',(SELECT coalesce(jsonb_agg(v),'[]'::jsonb) FROM (SELECT c.status,count(*) AS count FROM public.consultation_sessions c JOIN public.appointments a ON a.id=c.appointment_id JOIN public.assessment_sessions s ON s.id=a.assessment_session_id WHERE a.scheduled_start_at>=t1 AND a.scheduled_start_at<t2 AND (per IS NULL OR s.academic_period_id=per) GROUP BY c.status) v),
   'availability',(SELECT coalesce(jsonb_agg(v),'[]'::jsonb) FROM (SELECT a.status,count(*) AS count FROM public.psychologist_availability a JOIN public.users u ON u.id=a.psychologist_id WHERE u.role='PSYCHOLOGIST' AND u.is_active AND a.availability_date BETWEEN d1 AND d2 GROUP BY a.status) v),
   'activePeriod',active,'clinicalIndicatorsEnabled',false,'scope',q);
  RETURN result;
 ELSIF operation IN('periods','period') THEN
  IF q ? 'status' AND (q->>'status' IS NULL OR q->>'status' NOT IN('ACTIVE','INACTIVE')) THEN RAISE EXCEPTION 'Invalid status' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(v ORDER BY v.id),'[]'::jsonb) INTO items FROM (SELECT id,name,start_date AS "startDate",end_date AS "endDate",assessment_limit AS "assessmentLimit",status FROM public.academic_periods WHERE (operation<>'period' OR id=(q->>'id')::uuid) AND (cur IS NULL OR id>cur) AND (NOT q ? 'status' OR status::text=q->>'status') ORDER BY id LIMIT lim+1) v;
  IF operation='period' THEN IF jsonb_array_length(items)=0 OR NOT q ? 'id' THEN RAISE EXCEPTION 'PERIOD_NOT_FOUND'; END IF;RETURN items->0; END IF;
  RETURN jsonb_build_object('items',items-(CASE WHEN jsonb_array_length(items)>lim THEN lim ELSE -2147483648 END),'nextCursor',CASE WHEN jsonb_array_length(items)>lim THEN items->(lim-1)->>'id' END,'activePeriod',active,'canCreate',true);
 ELSIF operation='create-period' THEN
  IF coalesce(length(btrim(q->>'name')),0) NOT BETWEEN 1 AND 120 OR coalesce(q->>'startDate','')!~'^\d{4}-\d{2}-\d{2}$' OR coalesce(q->>'endDate','')!~'^\d{4}-\d{2}-\d{2}$' OR coalesce(q->>'assessmentLimit','')!~'^\d+$' THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
  d1:=(q->>'startDate')::date;d2:=(q->>'endDate')::date;
  IF d2<d1 OR (q->>'assessmentLimit')::bigint>2147483647 THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;

  IF wb_guard.actor_role() IS DISTINCT FROM 'SUPERADMIN' THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
  IF d2<today THEN RAISE EXCEPTION 'PERIOD_OUTSIDE_DATES'; END IF;
  IF EXISTS(SELECT 1 FROM public.academic_periods WHERE name=btrim(q->>'name') AND start_date=d1 AND end_date=d2) THEN RAISE EXCEPTION 'PERIOD_DUPLICATE'; END IF;
  new_id:=gen_random_uuid();
  INSERT INTO public.academic_periods(id,name,start_date,end_date,assessment_limit,status,updated_at) VALUES(new_id,btrim(q->>'name'),d1,d2,(q->>'assessmentLimit')::integer,'INACTIVE',clock_timestamp() AT TIME ZONE 'UTC');
  INSERT INTO wb_guard.admin_events(actor_user_id,action,target_type,target_id,new_value,reason,outcome) VALUES(actor,'PERIOD_CREATED','ACADEMIC_PERIOD',new_id,jsonb_build_object('name',btrim(q->>'name'),'startDate',d1,'endDate',d2,'assessmentLimit',(q->>'assessmentLimit')::integer,'status','INACTIVE'),'Initial creation','SUCCESS');
  RETURN jsonb_build_object('id',new_id,'name',btrim(q->>'name'),'startDate',d1,'endDate',d2,'assessmentLimit',(q->>'assessmentLimit')::integer,'status','INACTIVE');
 ELSIF operation IN('users','user') THEN
  IF coalesce(length(q->>'search'),0)>100 OR (q ? 'role' AND (q->>'role' IS NULL OR q->>'role' NOT IN('PARTICIPANT','PSYCHOLOGIST','SUPERADMIN'))) OR (q ? 'status' AND (q->>'status' IS NULL OR q->>'status' NOT IN('ACTIVE','INACTIVE'))) OR (q ? 'userType' AND (q->>'userType' IS NULL OR q->>'userType' NOT IN('STUDENT','LECTURER'))) THEN RAISE EXCEPTION 'Invalid user filter' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(v ORDER BY v.id),'[]'::jsonb) INTO items FROM (SELECT id,full_name AS name,role,user_type AS "userType",is_active AS active,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt" FROM public.users WHERE (operation<>'user' OR id=(q->>'id')::uuid) AND (cur IS NULL OR id>cur) AND (NOT q ? 'role' OR role::text=q->>'role') AND (NOT q ? 'userType' OR user_type::text=q->>'userType') AND (NOT q ? 'status' OR is_active=(q->>'status'='ACTIVE')) AND (coalesce(q->>'search','')='' OR strpos(lower(full_name),lower(q->>'search'))>0) ORDER BY id LIMIT lim+1) v;
  IF operation='user' THEN IF jsonb_array_length(items)=0 OR NOT q ? 'id' THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;RETURN items->0; END IF;
 ELSIF operation='psychologists' THEN
  IF q ? 'active' AND (q->>'active' IS NULL OR q->>'active' NOT IN('all','true','false')) THEN RAISE EXCEPTION 'Invalid active filter' USING ERRCODE='22023'; END IF;
  WITH page AS (SELECT id,full_name,is_active FROM public.users WHERE role='PSYCHOLOGIST' AND (cur IS NULL OR id>cur) AND (coalesce(q->>'active','all')='all' OR is_active=(q->>'active'='true')) ORDER BY id LIMIT lim+1),
  slots AS (SELECT a.psychologist_id,a.status,count(*) AS n FROM public.psychologist_availability a JOIN page p ON p.id=a.psychologist_id WHERE a.availability_date BETWEEN d1 AND d2 GROUP BY 1,2),
  ap AS (SELECT a.psychologist_id,count(*) AS n FROM public.appointments a JOIN page p ON p.id=a.psychologist_id WHERE a.scheduled_start_at>=t1 AND a.scheduled_start_at<t2 GROUP BY 1),
  cs AS (SELECT a.psychologist_id,count(*) AS n FROM public.appointments a JOIN page p ON p.id=a.psychologist_id JOIN public.consultation_sessions c ON c.appointment_id=a.id WHERE a.scheduled_start_at>=t1 AND a.scheduled_start_at<t2 GROUP BY 1)
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'active',p.is_active,
   'profile',CASE WHEN f.user_id IS NOT NULL THEN jsonb_build_object('professionalTitle',f.professional_title,'qualification',f.qualification,'areasOfFocus',f.areas_of_focus,'languages',f.languages,'consultationMethod',f.consultation_method) END,
   'profileComplete',coalesce(length(btrim(f.professional_title))>0 AND length(btrim(f.qualification))>0 AND cardinality(f.areas_of_focus)>0 AND cardinality(f.languages)>0 AND f.consultation_method IS NOT NULL,false),
   'availability',(SELECT coalesce(jsonb_agg(jsonb_build_object('status',status,'count',n)),'[]'::jsonb) FROM slots WHERE psychologist_id=p.id),
   'appointmentCount',coalesce(ap.n,0),'consultationCount',coalesce(cs.n,0)) ORDER BY p.id),'[]'::jsonb) INTO items FROM page p LEFT JOIN public.psychologist_profiles f ON f.user_id=p.id LEFT JOIN ap ON ap.psychologist_id=p.id LEFT JOIN cs ON cs.psychologist_id=p.id;
 ELSIF operation='appointments' THEN
  IF q ? 'status' AND (q->>'status' IS NULL OR q->>'status' NOT IN('PENDING','CONFIRMED','REJECTED','CANCELLED','IN_PROGRESS','COMPLETED','NO_SHOW','RESCHEDULED')) THEN RAISE EXCEPTION 'Invalid appointment status' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(v ORDER BY v."scheduledStartAt",v.id),'[]'::jsonb) INTO items FROM (
   SELECT a.id,CASE WHEN a.resolution_action='REJECT' THEN 'REJECTED' ELSE a.status::text END AS status,a.status AS "storedStatus",
   to_char(a.scheduled_start_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "scheduledStartAt",to_char(a.scheduled_end_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "scheduledEndAt",u.full_name AS "psychologistName",c.status AS "consultationStatus"
   FROM public.appointments a JOIN public.assessment_sessions s ON s.id=a.assessment_session_id JOIN public.users u ON u.id=a.psychologist_id LEFT JOIN public.consultation_sessions c ON c.appointment_id=a.id
   WHERE a.scheduled_start_at>=t1 AND a.scheduled_start_at<t2 AND (per IS NULL OR s.academic_period_id=per) AND (cur IS NULL OR (a.scheduled_start_at,a.id)>(at_time,cur)) AND (NOT q ? 'status' OR (CASE WHEN a.resolution_action='REJECT' THEN 'REJECTED' ELSE a.status::text END)=q->>'status') ORDER BY a.scheduled_start_at,a.id LIMIT lim+1) v;
  result:=jsonb_build_object('nextCursor',CASE WHEN jsonb_array_length(items)>lim THEN rtrim(translate(replace(encode(convert_to(jsonb_build_object('id',items->(lim-1)->>'id','at',items->(lim-1)->>'scheduledStartAt')::text,'UTF8'),'base64'),chr(10),''),'+/','-_'),'=') END);
  SELECT coalesce(jsonb_agg(value-'id' ORDER BY ord),'[]'::jsonb) INTO items FROM jsonb_array_elements(items) WITH ORDINALITY v(value,ord) WHERE ord<=lim;
  RETURN result||jsonb_build_object('items',items);
 ELSIF operation='audit' THEN
  IF q ? 'action' AND (q->>'action' IS NULL OR q->>'action' NOT IN('PERIOD_CREATED','PERIOD_EDITED','PERIOD_ACTIVATED','PERIOD_DEACTIVATED','QUOTA_INCREASED','ACCOUNT_STATUS_CHANGED')) THEN RAISE EXCEPTION 'Invalid audit action' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(v ORDER BY v.id),'[]'::jsonb) INTO items FROM (SELECT id,action,actor_user_id AS "actorUserId",target_type AS "targetType",target_id AS "targetId",previous_value AS "previousValue",new_value AS "newValue",reason,outcome,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt" FROM wb_guard.admin_events WHERE created_at>=t1 AND created_at<t2 AND (NOT q ? 'action' OR action=q->>'action') AND (cur IS NULL OR id>cur) AND (NOT q ? 'actorUserId' OR actor_user_id=(q->>'actorUserId')::uuid) ORDER BY id LIMIT lim+1) v;
 END IF;
 RETURN jsonb_build_object('items',items-(CASE WHEN jsonb_array_length(items)>lim THEN lim ELSE -2147483648 END),'nextCursor',CASE WHEN jsonb_array_length(items)>lim THEN items->(lim-1)->>'id' END);
END $$;
ALTER FUNCTION wb_guard.admin_management(text,jsonb) OWNER TO wb_admin_management;
REVOKE ALL ON FUNCTION wb_guard.admin_management(text,jsonb) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
GRANT EXECUTE ON FUNCTION wb_guard.admin_management(text,jsonb) TO website_runtime;
REVOKE CREATE ON SCHEMA wb_guard FROM wb_admin_management;
REVOKE wb_admin_management FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $$ BEGIN
 IF EXISTS(((SELECT * FROM phase6_members UNION ALL SELECT * FROM phase6_new_members) EXCEPT SELECT * FROM pg_auth_members WHERE member=current_user::regrole) UNION ALL (SELECT * FROM pg_auth_members WHERE member=current_user::regrole EXCEPT (SELECT * FROM phase6_members UNION ALL SELECT * FROM phase6_new_members))) THEN RAISE EXCEPTION 'Membership restoration failed'; END IF;
 IF EXISTS(SELECT 1 FROM phase6_schema s JOIN pg_namespace n USING(oid) WHERE s.nspowner<>n.nspowner OR ARRAY(SELECT x FROM unnest(s.nspacl) x ORDER BY x::text) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(n.nspacl) x WHERE x::text NOT LIKE 'wb_admin_management=%' AND x::text NOT LIKE 'wb_admin_locker=%' ORDER BY x::text)) THEN RAISE EXCEPTION 'Schema changed'; END IF;
 IF EXISTS(SELECT 1 FROM phase6_functions s JOIN pg_proc p USING(oid) WHERE s.proowner<>p.proowner OR ARRAY(SELECT x FROM unnest(s.proacl) x ORDER BY x::text) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(p.proacl) x WHERE x::text NOT LIKE 'wb_admin_management=%' AND x::text NOT LIKE 'wb_admin_locker=%' ORDER BY x::text) OR s.prosrc<>p.prosrc OR s.prosecdef<>p.prosecdef OR s.proconfig IS DISTINCT FROM p.proconfig) THEN RAISE EXCEPTION 'Existing gateway changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='wb_guard.admin_management(text,jsonb)'::regprocedure AND proowner='wb_admin_management'::regrole AND prosecdef) THEN RAISE EXCEPTION 'Gateway owner invalid'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='wb_guard.admin_management(text,jsonb)'::regprocedure AND a.grantee NOT IN('wb_admin_management'::regrole,'website_runtime'::regrole)) THEN RAISE EXCEPTION 'Unexpected function ACL'; END IF;
 IF EXISTS((SELECT * FROM pg_auth_members WHERE roleid='wb_admin_management'::regrole OR member='wb_admin_management'::regrole) EXCEPT SELECT * FROM phase6_new_members WHERE roleid='wb_admin_management'::regrole) OR has_schema_privilege('wb_admin_management','wb_guard','CREATE') THEN RAISE EXCEPTION 'Authority not isolated'; END IF;
 IF EXISTS((SELECT * FROM pg_auth_members WHERE roleid='wb_admin_locker'::regrole OR member='wb_admin_locker'::regrole) EXCEPT SELECT * FROM phase6_new_members WHERE roleid='wb_admin_locker'::regrole) OR has_schema_privilege('wb_admin_locker','wb_guard','CREATE') THEN RAISE EXCEPTION 'Lock authority not isolated'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('wb_admin_management'::regrole),('wb_admin_locker'::regrole)) a(id)
 WHERE r.rolname IN('website_runtime','anon','authenticated','service_role') AND (pg_has_role(r.oid,a.id,'MEMBER') OR pg_has_role(r.oid,a.id,'USAGE') OR pg_has_role(r.oid,a.id,'SET'))) THEN RAISE EXCEPTION 'Runtime authority path'; END IF;
 IF pg_has_role(current_user,'wb_admin_management','USAGE') OR pg_has_role(current_user,'wb_admin_management','SET') OR pg_has_role(current_user,'wb_admin_locker','USAGE') OR pg_has_role(current_user,'wb_admin_locker','SET') THEN RAISE EXCEPTION 'Temporary operator access remains'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='wb_guard.admin_lock()'::regprocedure AND a.grantee NOT IN('wb_admin_locker'::regrole,'wb_admin_management'::regrole)) THEN RAISE EXCEPTION 'Unexpected lock function ACL'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a WHERE c.oid='wb_guard.admin_events'::regclass AND a.grantee NOT IN('wb_identity_guard'::regrole,'wb_admin_management'::regrole)) THEN RAISE EXCEPTION 'Unexpected audit ACL'; END IF;
 IF has_any_column_privilege('wb_admin_locker','public.users','SELECT') OR has_any_column_privilege('wb_admin_management','public.assessment_scores','SELECT') OR has_any_column_privilege('wb_admin_management','public.consultation_messages','SELECT') THEN RAISE EXCEPTION 'Unexpected column privileges'; END IF;
 IF EXISTS(SELECT 1 FROM phase6_functions f JOIN pg_proc p USING(oid) CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE a.grantee IN('wb_admin_management'::regrole,'wb_admin_locker'::regrole) AND p.oid NOT IN('wb_guard.subject()'::regprocedure,'wb_guard.actor_role()'::regprocedure)) THEN RAISE EXCEPTION 'Unexpected existing gateway grant'; END IF;
 IF has_column_privilege('wb_admin_management','public.users','email','SELECT') OR has_column_privilege('wb_admin_management','public.users','password_hash','SELECT') OR has_column_privilege('wb_admin_management','public.users','role','UPDATE') OR has_any_column_privilege('wb_admin_management','public.assessment_answers','SELECT') THEN RAISE EXCEPTION 'Unexpected personal/clinical privileges'; END IF;
 IF has_table_privilege('website_runtime','wb_guard.admin_events','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('wb_admin_management','public.assessment_scores','SELECT') OR has_table_privilege('wb_admin_management','public.consultation_messages','SELECT') THEN RAISE EXCEPTION 'Unexpected sensitive privileges'; END IF;
END $$;
COMMIT;

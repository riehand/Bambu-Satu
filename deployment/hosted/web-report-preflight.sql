-- Metadata only. No user/assessment rows, secrets or mutation. Use the reviewed operator/TLS connection.
-- Project identity must also be verified from the operator connection host/project ref, not a caller-set GUC.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='3s';
SELECT current_database() AS database_name,current_user AS operator,session_user AS login,
 (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
 to_regprocedure('wb_guard.web_report(uuid,uuid)') IS NULL AS new_function_absent;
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
SELECT p.oid::regprocedure AS function,p.proowner::regrole AS owner,
 md5(replace(p.prosrc,chr(13),'')) AS body_md5,p.prosecdef,p.proconfig,p.proacl
FROM pg_proc p WHERE p.oid IN(
 'wb_guard.booking_report_ready(uuid)'::regprocedure,
 'wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)'::regprocedure,
 'wb_guard.grant_consent(uuid,uuid,uuid,boolean)'::regprocedure,
 'wb_guard.appointment_views(uuid)'::regprocedure,
 'wb_pdf.authorize(uuid,uuid,boolean)'::regprocedure);
SELECT r.rolname,r.rolcanlogin,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,r.rolinherit,
 has_schema_privilege(r.oid,'public','USAGE') AS public_usage,
 has_schema_privilege(r.oid,'wb_guard','USAGE') AS guard_usage,
 has_schema_privilege(r.oid,'wb_guard','CREATE') AS guard_create,
 pg_has_role(current_user,r.oid,'USAGE') AS operator_inherits,
 pg_has_role(current_user,r.oid,'SET') AS operator_can_set
FROM pg_roles r WHERE r.rolname IN('website_runtime','wb_booking','wb_consent','wb_display_projection','wb_pdf_access','wb_identity_guard');
SELECT nspname AS schema_name,nspowner::regrole AS schema_owner,nspacl,has_schema_privilege(current_user,oid,'CREATE') AS operator_create FROM pg_namespace WHERE nspname='wb_guard';
SELECT member::regrole AS member,roleid::regrole AS authority,grantor::regrole AS grantor,admin_option,inherit_option,set_option
FROM pg_auth_members WHERE member IN(current_user::regrole,'website_runtime'::regrole,'wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_pdf_access'::regrole,'wb_identity_guard'::regrole)
 OR roleid IN('wb_booking'::regrole,'wb_consent'::regrole,'wb_display_projection'::regrole,'wb_pdf_access'::regrole,'wb_identity_guard'::regrole);
-- PASS: both narrow roles can read association, cannot read any clinical column.
SELECT r.name AS role,a.attname AS column,
 has_column_privilege(r.name,'public.assessment_scores',a.attname,'SELECT') AS effective_select,
 (a.attname IN('assessment_session_id') OR (r.name='wb_consent' AND a.attname='id') OR r.name='wb_pdf_access') AS expected_select
FROM (VALUES('wb_consent'),('wb_display_projection'),('wb_pdf_access')) r(name)
CROSS JOIN pg_attribute a WHERE a.attrelid='public.assessment_scores'::regclass AND a.attnum>0 AND NOT a.attisdropped;
-- Required web reader SELECT and row-lock privileges; expected all true.
SELECT t.name,has_table_privilege('wb_pdf_access',t.name,'SELECT') AS reader_select
FROM (VALUES('public.reports'),('public.assessment_sessions'),('public.assessment_scores'),('public.consents'),('public.appointments'),('public.consultation_sessions')) t(name);
SELECT has_column_privilege('wb_pdf_access','public.users','id','SELECT') AND has_column_privilege('wb_pdf_access','public.users','role','SELECT') AND has_column_privilege('wb_pdf_access','public.users','is_active','SELECT') AS user_identity_read,
 has_column_privilege('wb_pdf_access','public.users','id','UPDATE') AS user_lock,
 has_column_privilege('wb_pdf_access','public.consents','id','UPDATE') AS consent_lock,
 has_table_privilege('wb_pdf_access','public.consent_audit_events','INSERT') AS audit_insert;
SELECT required.role,required.signature,has_function_privilege(required.role,to_regprocedure(required.signature),'EXECUTE') AS allowed
FROM (VALUES
 ('wb_pdf_access','wb_guard.subject()'),('wb_pdf_access','wb_guard.actor_role()'),('wb_pdf_access','wb_guard.purpose()'),
 ('wb_booking','wb_guard.booking_report_ready(uuid)'),('wb_consent','wb_guard.d_actor()'),('wb_consent','wb_guard.d_lock_pair(uuid,uuid)'),
 ('wb_consent','wb_guard.d_new_consent(uuid,uuid,uuid,uuid,uuid,timestamp with time zone)'),('wb_consent','wb_guard.d_expire(uuid)'),
 ('wb_display_projection','wb_guard.subject()'),('wb_display_projection','wb_guard.actor_role()'),
 ('website_runtime','wb_guard.book_appointment(uuid,uuid,uuid,uuid,boolean,text)'),('website_runtime','wb_guard.grant_consent(uuid,uuid,uuid,boolean)'),('website_runtime','wb_guard.appointment_views(uuid)')) required(role,signature);
SELECT c.oid::regclass AS table_name,c.relowner::regrole AS owner,c.relrowsecurity AS rls_enabled,c.relforcerowsecurity AS forced
FROM pg_class c WHERE c.oid IN('public.users'::regclass,'public.assessment_sessions'::regclass,'public.assessment_scores'::regclass,'public.reports'::regclass,'public.appointments'::regclass,'public.consultation_sessions'::regclass,'public.consents'::regclass,'public.consent_audit_events'::regclass,'public.psychologist_availability'::regclass);
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname='public' AND roles && ARRAY['wb_pdf_access','wb_booking','wb_consent','wb_display_projection','wb_identity_guard','website_runtime']::name[] ORDER BY tablename,policyname;
SELECT conname,convalidated,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.assessment_scores'::regclass;
SELECT tgname,tgenabled,tgfoid::regprocedure AS function FROM pg_trigger WHERE tgrelid='public.assessment_scores'::regclass AND NOT tgisinternal;
SELECT defaclrole::regrole,defaclnamespace::regnamespace,defaclacl FROM pg_default_acl WHERE defaclobjtype='f' AND defaclrole IN(current_user::regrole,'wb_pdf_access'::regrole);
ROLLBACK;

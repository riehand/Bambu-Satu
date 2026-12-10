-- Manual operator metadata preflight; project bofoowyzlnfhwcstlmgp only.
-- Use verified project endpoint + TLS verify-full. No credential in command history.
-- Requires psql 17. Missing required objects are blockers, not permission to replay migrations.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='3s';
SET LOCAL idle_in_transaction_session_timeout='30s';
SELECT current_database() AS database, session_user AS operator, current_setting('server_version') AS version,
 current_setting('transaction_read_only') AS read_only;
SELECT ssl,version,cipher FROM pg_stat_ssl WHERE pid=pg_backend_pid();
-- Project ref must additionally be verified in connection endpoint/Dashboard; database name alone is not identity.
SELECT rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolbypassrls,rolconnlimit
 FROM pg_roles WHERE rolname IN('website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer');
SELECT roleid::regrole AS authority,member::regrole AS member,grantor::regrole AS grantor,
 admin_option,inherit_option,set_option FROM pg_auth_members
 WHERE roleid IN(SELECT oid FROM pg_roles WHERE rolname IN('website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer'))
 OR member IN(SELECT oid FROM pg_roles WHERE rolname IN('website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer'));
SELECT r.rolname,t.rolname AS reachable,pg_has_role(r.oid,t.oid,'USAGE') AS inherited,pg_has_role(r.oid,t.oid,'SET') AS can_set
 FROM pg_roles r CROSS JOIN pg_roles t WHERE r.rolname IN('website_runtime','chatbot_app') AND r.oid<>t.oid
 AND (pg_has_role(r.oid,t.oid,'USAGE') OR pg_has_role(r.oid,t.oid,'SET'));
SELECT n.nspname,n.nspowner::regrole,n.nspacl,r.rolname,
 has_schema_privilege(r.oid,n.oid,'USAGE') AS usage,has_schema_privilege(r.oid,n.oid,'CREATE') AS create_allowed
 FROM pg_namespace n CROSS JOIN pg_roles r WHERE n.nspname IN('wb_chatbot','wb_guard','public','extensions')
 AND r.rolname IN('website_runtime','chatbot_app','wb_chatbot_reader','wb_chatbot_writer');
SELECT p.oid::regprocedure AS gateway,p.proowner::regrole AS owner,p.prosecdef,p.provolatile,p.proconfig,p.proacl,
 md5(replace(p.prosrc,chr(13),'')) AS body_md5
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='wb_chatbot' OR (n.nspname='wb_guard' AND p.proname IN('web_report','booking_report_ready','grant_consent','appointment_views'));
SELECT p.oid::regprocedure AS gateway,r.rolname,has_function_privilege(r.oid,p.oid,'EXECUTE') AS effective_execute
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN pg_roles r
 WHERE n.nspname='wb_chatbot' AND r.rolname IN('website_runtime','chatbot_app','anon','authenticated','service_role');
SELECT c.oid::regclass AS relation,c.relowner::regrole,c.relrowsecurity,c.relforcerowsecurity,c.relacl
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='wb_chatbot' AND c.relkind='r';
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
 WHERE schemaname='wb_chatbot' OR (schemaname='public' AND policyname LIKE 'wb_chatbot_%');
SELECT r.rolname,c.oid::regclass AS relation,
 has_any_column_privilege(r.oid,c.oid,'SELECT') AS column_select,
 has_any_column_privilege(r.oid,c.oid,'INSERT,UPDATE,REFERENCES') AS column_write,
 has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER') AS destructive
 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE r.rolname IN('website_runtime','chatbot_app') AND c.relkind='r'
 AND (n.nspname='wb_chatbot' OR(n.nspname='public' AND c.relname IN('users','assessment_sessions','assessment_answers','assessment_scores','reports')));
SELECT r.rolname,c.oid::regclass AS relation,a.attname,
 has_column_privilege(r.oid,c.oid,a.attnum,'SELECT') AS can_read,
 has_column_privilege(r.oid,c.oid,a.attnum,'INSERT') AS can_insert,
 has_column_privilege(r.oid,c.oid,a.attnum,'UPDATE') AS can_update
 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
 WHERE r.rolname IN('wb_chatbot_reader','wb_chatbot_writer') AND c.relkind='r'
 AND (n.nspname='wb_chatbot' OR(n.nspname='public' AND c.relname IN('users','assessment_sessions','assessment_scores','reports')));
-- No key bytes, grant rows, audit contents or clinical scores returned.
SELECT 'SELECT count(*) AS key_rows, coalesce(bool_and(octet_length(secret)=32),false) AS key_length_valid FROM wb_chatbot.signer_key'
 WHERE to_regclass('wb_chatbot.signer_key') IS NOT NULL \gexec
SELECT 'SELECT singleton,enabled,consent_duration_seconds,length(trim(approval_reference))>0 AS approval_reference_present FROM wb_chatbot.release_policy'
 WHERE to_regclass('wb_chatbot.release_policy') IS NOT NULL \gexec
SELECT to_regprocedure('wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)') IS NOT NULL AS management_exists,
 to_regprocedure('wb_chatbot.read_assessment_v1(text,text)') IS NOT NULL AS explicit_exists,
 to_regprocedure('wb_chatbot.read_latest_assessment_v1(text,text)') IS NOT NULL AS latest_exists;
-- Content metadata only. Presence is not proof of legal/institutional approval.
SELECT s.version,s.is_published,s.approved_at IS NOT NULL AS approval_date_present,
 nullif(trim(s.approved_by),'') IS NOT NULL AS approver_present,
 nullif(trim(s.dass_source),'') IS NOT NULL AS dass_source_present,
 nullif(trim(s.wemwbs_licence_reference),'') IS NOT NULL AS licence_present,
 nullif(trim(s.translation_reference),'') IS NOT NULL AS translation_present,
 nullif(trim(s.presentation_approval_reference),'') IS NOT NULL AS presentation_approval_present,
 jsonb_array_length(s.dass_options::jsonb) AS dass_option_count,jsonb_array_length(s.wemwbs_options::jsonb) AS wemwbs_option_count,
 count(*) FILTER(WHERE q.instrument='DASS21' AND q.is_active) AS dass_items,
 count(*) FILTER(WHERE q.instrument='WEMWBS' AND q.is_active) AS wemwbs_items,
 min(q.question_number) FILTER(WHERE q.instrument='DASS21') AS dass_first,
 max(q.question_number) FILTER(WHERE q.instrument='DASS21') AS dass_last,
 min(q.question_number) FILTER(WHERE q.instrument='WEMWBS') AS wemwbs_first,
 max(q.question_number) FILTER(WHERE q.instrument='WEMWBS') AS wemwbs_last
 FROM public.assessment_question_sets s LEFT JOIN public.questions q ON q.question_set_id=s.id GROUP BY s.id;
SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.assessment_scores'::regclass;
SELECT tgname,tgenabled FROM pg_trigger WHERE tgrelid IN('public.questions'::regclass,'public.assessment_question_sets'::regclass) AND NOT tgisinternal;
SELECT name,status,start_date,end_date,assessment_limit FROM public.academic_periods
 WHERE name='Semester Ganjil 2026/2027';
ROLLBACK;
-- Reviewed read_assessment_v1 prosrc MD5: 1c563ae60f771bd669a74d0880c1044c (chatbot-gateway-stage10d-dormant.sql)
-- Reviewed manage_consent_v1 prosrc MD5: 4629eafe755550ba11332f3d451a2390 (chatbot-gateway-stage10d-dormant.sql)
-- Reviewed read_latest_assessment_v1 prosrc MD5: 8d49867d6c98590fdf5cbbfe66a0cb73 (chatbot-latest-stage10f.sql)

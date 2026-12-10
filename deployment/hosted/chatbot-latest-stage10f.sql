-- Stage 10F: add latest-consented reader only. Default rehearsal, no sharing activation.
\set ON_ERROR_STOP on
\if :{?deploy}
\else
\set deploy off
\endif
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $preflight$ BEGIN
 IF session_user<>'postgres' OR current_user<>'postgres' OR current_database()<>'postgres' OR current_setting('server_version_num')::int<170000 THEN RAISE EXCEPTION 'Unexpected operator or database'; END IF;
 IF to_regprocedure('wb_chatbot.read_latest_assessment_v1(text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Latest gateway already exists'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('wb_chatbot.read_assessment_v1(text,text)') AND prosecdef AND proowner='wb_chatbot_reader'::regrole AND md5(replace(prosrc,chr(13),''))='1c563ae60f771bd669a74d0880c1044c') THEN RAISE EXCEPTION 'Existing read gateway drift'; END IF;
 IF EXISTS(SELECT 1 FROM wb_chatbot.release_policy) OR EXISTS(SELECT 1 FROM wb_chatbot.signer_key) OR EXISTS(SELECT 1 FROM wb_chatbot.sharing_grants) OR EXISTS(SELECT 1 FROM wb_chatbot.audit_events) THEN RAISE EXCEPTION 'Not dormant: review before migration'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='wb_chatbot_reader' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolinherit) THEN RAISE EXCEPTION 'Reader role drift'; END IF;
 IF has_schema_privilege('wb_chatbot_reader','wb_chatbot','CREATE') OR NOT has_schema_privilege('chatbot_app','wb_chatbot','USAGE') THEN RAISE EXCEPTION 'Schema privilege drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole AND member=current_user::regrole AND grantor=current_user::regrole) THEN RAISE EXCEPTION 'Unexpected existing self-grant'; END IF;
END $preflight$;
CREATE TEMP TABLE wb_latest_memberships ON COMMIT DROP AS SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole;
GRANT wb_chatbot_reader TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
-- BEGIN LATEST BODY (also exercised by local tests)
CREATE FUNCTION wb_chatbot.read_latest_assessment_v1(payload text, signature text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  claim jsonb; secret_value bytea; actual bytea; supplied bytea; diff integer:=0; i integer;
  now_epoch bigint; actor uuid; session_id uuid;
  g wb_chatbot.sharing_grants%ROWTYPE; result jsonb;
BEGIN
  IF session_user <> 'chatbot_app' OR payload IS NULL OR octet_length(payload)>2048
    OR signature IS NULL OR signature !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM wb_chatbot.release_policy WHERE singleton AND enabled) THEN RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
  SELECT secret INTO secret_value FROM wb_chatbot.signer_key WHERE singleton;
  IF secret_value IS NULL THEN RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
  actual:=extensions.hmac(convert_to(payload,'UTF8'),secret_value,'sha256');
  supplied:=decode(signature,'hex');
  FOR i IN 0..31 LOOP diff:=diff | (get_byte(actual,i) # get_byte(supplied,i)); END LOOP;
  IF diff<>0 THEN RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
  BEGIN
    claim:=payload::jsonb;
    now_epoch:=floor(extract(epoch FROM clock_timestamp()))::bigint;
    IF jsonb_typeof(claim) IS DISTINCT FROM 'object'
      OR claim->>'aud' IS DISTINCT FROM 'wellbeing-chatbot-hosted-bofoowyzlnfhwcstlmgp-v1'
      OR claim->>'purpose' IS DISTINCT FROM 'PERSONAL_WELLBEING_SUPPORT'
      OR claim->>'scope' IS DISTINCT FROM 'ASSESSMENT_RESULT_V1'
      OR claim->>'recipient' IS DISTINCT FROM 'WELLBEING_CHATBOT_BACKEND'
      OR claim->>'selection' IS DISTINCT FROM 'LATEST_CONSENTED'
      OR claim ? 'assessmentSessionId' OR claim ? 'reportId'
      OR claim->>'pid' IS DISTINCT FROM pg_backend_pid()::text
      OR claim->>'tx' IS DISTINCT FROM pg_current_xact_id()::text
      OR claim->>'iat' IS NULL OR claim->>'exp' IS NULL
      OR (claim->>'iat')::bigint>now_epoch OR (claim->>'exp')::bigint<=now_epoch
      OR (claim->>'exp')::bigint-(claim->>'iat')::bigint NOT BETWEEN 1 AND 30 THEN
      RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
    END IF;
    actor:=(claim->>'sub')::uuid;
    IF actor IS NULL THEN
      RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
    END IF;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END;
  PERFORM set_config('wellbeing.chatbot_subject',actor::text,true);
  -- Serialize with profile deactivation and revocation. Same lock order required in future grant/revoke gateway.
  PERFORM u.id FROM public.users u WHERE u.id=actor AND u.role='PARTICIPANT' AND u.is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
  -- Select newest completed assessment with an active grant, after locking the actor.
  -- Do not silently fall back when the selected result has corrupt scores.
  SELECT sg.* INTO g FROM wb_chatbot.sharing_grants sg
    JOIN public.assessment_sessions s ON s.id=sg.assessment_session_id AND s.participant_id=sg.participant_id
    WHERE sg.participant_id=actor AND s.status='COMPLETED' AND s.completed_at IS NOT NULL AND isfinite(s.completed_at)
      AND sg.recipient='WELLBEING_CHATBOT_BACKEND' AND sg.purpose='PERSONAL_WELLBEING_SUPPORT'
      AND sg.scope='ASSESSMENT_RESULT_V1' AND sg.policy_version='chatbot-assessment-sharing-v1'
      AND sg.revoked_at IS NULL AND sg.expired_at IS NULL
      AND sg.granted_at<=clock_timestamp() AND sg.expires_at>clock_timestamp()
    ORDER BY s.completed_at DESC, s.id DESC, sg.id DESC LIMIT 1 FOR UPDATE OF sg;
  IF NOT FOUND OR g.granted_at>clock_timestamp() OR g.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;
  session_id:=g.assessment_session_id;
  SELECT jsonb_build_object('schemaVersion','1','subjectUserId',actor,'assessmentSessionId',s.id,
      'completedAt',to_char(s.completed_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'scores',jsonb_build_object('dass21',jsonb_build_object(
        'depression',jsonb_build_object('score',sc.depression_score,'category',sc.depression_category),
        'anxiety',jsonb_build_object('score',sc.anxiety_score,'category',sc.anxiety_category),
        'stress',jsonb_build_object('score',sc.stress_score,'category',sc.stress_category)),
        'wemwbs',jsonb_build_object('totalScore',sc.wemwbs_score)),
      'report',jsonb_build_object('reportId',r.id,'status',r.status)) INTO result
  FROM public.assessment_sessions s
  JOIN public.assessment_scores sc ON sc.assessment_session_id=s.id
  JOIN public.reports r ON r.assessment_session_id=s.id
  WHERE s.id=session_id AND s.participant_id=actor AND s.status='COMPLETED'
    AND s.completed_at IS NOT NULL AND isfinite(s.completed_at) AND r.id=g.report_id
    AND r.status IN ('PENDING','GENERATED')
    AND sc.depression_score BETWEEN 0 AND 42 AND sc.depression_score%2=0
    AND sc.anxiety_score BETWEEN 0 AND 42 AND sc.anxiety_score%2=0
    AND sc.stress_score BETWEEN 0 AND 42 AND sc.stress_score%2=0
    AND sc.wemwbs_score BETWEEN 14 AND 70
    AND sc.depression_category::text=CASE WHEN sc.depression_score<=9 THEN 'NORMAL' WHEN sc.depression_score<=13 THEN 'MILD' WHEN sc.depression_score<=20 THEN 'MODERATE' WHEN sc.depression_score<=27 THEN 'SEVERE' ELSE 'EXTREMELY_SEVERE' END
    AND sc.anxiety_category::text=CASE WHEN sc.anxiety_score<=7 THEN 'NORMAL' WHEN sc.anxiety_score<=9 THEN 'MILD' WHEN sc.anxiety_score<=14 THEN 'MODERATE' WHEN sc.anxiety_score<=19 THEN 'SEVERE' ELSE 'EXTREMELY_SEVERE' END
    AND sc.stress_category::text=CASE WHEN sc.stress_score<=14 THEN 'NORMAL' WHEN sc.stress_score<=18 THEN 'MILD' WHEN sc.stress_score<=25 THEN 'MODERATE' WHEN sc.stress_score<=33 THEN 'SEVERE' ELSE 'EXTREMELY_SEVERE' END;
  IF result IS NULL OR NOT EXISTS(SELECT 1 FROM wb_chatbot.release_policy WHERE singleton AND enabled) OR g.expires_at<=clock_timestamp()
    OR (claim->>'exp')::bigint<=floor(extract(epoch FROM clock_timestamp()))::bigint THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;
  INSERT INTO wb_chatbot.audit_events(consent_id,actor_user_id,action,occurred_at)
    VALUES(g.id,actor,'ACCESSED',clock_timestamp());
  PERFORM set_config('wellbeing.chatbot_subject','',true);
  RETURN result;
END $$;
GRANT CREATE ON SCHEMA wb_chatbot TO wb_chatbot_reader;
ALTER FUNCTION wb_chatbot.read_latest_assessment_v1(text,text) OWNER TO wb_chatbot_reader;
REVOKE CREATE ON SCHEMA wb_chatbot FROM wb_chatbot_reader;
REVOKE ALL ON FUNCTION wb_chatbot.read_latest_assessment_v1(text,text) FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
GRANT EXECUTE ON FUNCTION wb_chatbot.read_latest_assessment_v1(text,text) TO chatbot_app;
-- END LATEST BODY
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole AND member=current_user::regrole AND grantor=current_user::regrole AND NOT admin_option AND inherit_option AND set_option)<>1 THEN RAISE EXCEPTION 'Temporary membership drift'; END IF;
END $$;
REVOKE wb_chatbot_reader FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $$ BEGIN
 IF EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole EXCEPT ALL SELECT * FROM wb_latest_memberships) UNION ALL (SELECT * FROM wb_latest_memberships EXCEPT ALL SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole)) THEN RAISE EXCEPTION 'Membership restoration failed'; END IF;
END $$;
DO $verify$ DECLARE r text; f record; t record; expected boolean; BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='wb_chatbot.read_latest_assessment_v1(text,text)'::regprocedure AND proowner='wb_chatbot_reader'::regrole AND prosecdef AND replace(array_to_string(proconfig,','),' ','')='search_path=pg_catalog,pg_temp') THEN RAISE EXCEPTION 'Latest reader ownership/configuration drift'; END IF;
 IF has_schema_privilege('wb_chatbot_reader','wb_chatbot','CREATE') THEN RAISE EXCEPTION 'Reader retains CREATE'; END IF;
 FOREACH r IN ARRAY ARRAY['website_runtime','chatbot_app','anon','authenticated','service_role'] LOOP
  IF pg_has_role(r,'wb_chatbot_reader','SET') OR pg_has_role(r,'wb_chatbot_writer','SET') OR pg_has_role(r,'wb_chatbot_reader','USAGE') OR pg_has_role(r,'wb_chatbot_writer','USAGE') OR has_schema_privilege(r,'wb_chatbot','CREATE') THEN RAISE EXCEPTION 'Unsafe runtime authority: %',r; END IF;
  FOR t IN SELECT c.oid,c.relname,c.relrowsecurity FROM pg_class c WHERE c.relnamespace='wb_chatbot'::regnamespace AND c.relkind='r' LOOP
   IF NOT t.relrowsecurity OR has_any_column_privilege(r,t.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(r,t.oid,'DELETE,TRUNCATE,TRIGGER') THEN RAISE EXCEPTION 'Unexpected table access: % %',r,t.relname; END IF;
  END LOOP;
  FOR f IN SELECT p.oid,p.proname FROM pg_proc p WHERE p.pronamespace='wb_chatbot'::regnamespace LOOP
   expected:=(r='website_runtime' AND f.proname='manage_consent_v1') OR (r='chatbot_app' AND f.proname IN('read_assessment_v1','read_latest_assessment_v1'));
   IF has_function_privilege(r,f.oid,'EXECUTE') IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Unexpected function access: % %',r,f.proname; END IF;
  END LOOP;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_class c WHERE c.oid IN('public.users'::regclass,'public.assessment_sessions'::regclass,'public.assessment_scores'::regclass,'public.reports'::regclass) AND (NOT c.relrowsecurity OR has_any_column_privilege('chatbot_app',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege('chatbot_app',c.oid,'DELETE,TRUNCATE,TRIGGER'))) THEN RAISE EXCEPTION 'Clinical access drift'; END IF;
 IF EXISTS(SELECT 1 FROM wb_chatbot.release_policy) OR EXISTS(SELECT 1 FROM wb_chatbot.signer_key) OR EXISTS(SELECT 1 FROM wb_chatbot.sharing_grants) OR EXISTS(SELECT 1 FROM wb_chatbot.audit_events) THEN RAISE EXCEPTION 'Sharing must remain dormant'; END IF;
END $verify$;
SELECT p.oid::regprocedure AS gateway,p.proowner::regrole AS owner,p.prosecdef AS security_definer,has_function_privilege('website_runtime',p.oid,'EXECUTE') AS website_execute,has_function_privilege('chatbot_app',p.oid,'EXECUTE') AS chatbot_execute FROM pg_proc p WHERE p.oid IN('wb_chatbot.read_latest_assessment_v1(text,text)'::regprocedure,'wb_chatbot.read_assessment_v1(text,text)'::regprocedure,'wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)'::regprocedure) ORDER BY 1;
\if :deploy
COMMIT;
SELECT 'STAGE 10F COMMITTED - SHARING STILL DORMANT' AS result;
\else
ROLLBACK;
DO $$ BEGIN IF to_regprocedure('wb_chatbot.read_latest_assessment_v1(text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback verification failed'; END IF; END $$;
SELECT 'STAGE 10F REHEARSAL PASSED - NO NEW OBJECT PERSISTED' AS result;
\endif

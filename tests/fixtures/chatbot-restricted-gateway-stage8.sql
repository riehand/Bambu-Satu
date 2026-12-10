-- LOCAL SYNTHETIC ONLY. Requires Stage 7 fixture and local pgcrypto.
-- Not a migration; no hosted execution, no real signer key.
BEGIN;
DO $$ BEGIN
  IF to_regclass('pg_temp.wb_chatbot_local_fixture') IS NULL THEN
    RAISE EXCEPTION 'LOCAL_FIXTURE_REQUIRED';
  END IF;
END $$;
CREATE ROLE wb_chatbot_reader_local NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE TABLE wb_chatbot.local_signer_key (
  singleton boolean PRIMARY KEY CHECK (singleton),
  secret bytea NOT NULL CHECK (octet_length(secret)=32)
);
ALTER TABLE wb_chatbot.local_signer_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wb_chatbot.local_signer_key FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
GRANT USAGE ON SCHEMA wb_chatbot,public,extensions TO wb_chatbot_reader_local;
GRANT EXECUTE ON FUNCTION extensions.hmac(bytea,bytea,text) TO wb_chatbot_reader_local;
GRANT SELECT ON wb_chatbot.local_signer_key TO wb_chatbot_reader_local;
CREATE POLICY local_key_read ON wb_chatbot.local_signer_key FOR SELECT TO wb_chatbot_reader_local USING (true);
GRANT SELECT ON wb_chatbot.sharing_grants TO wb_chatbot_reader_local;
-- Row locks require UPDATE privilege on at least one column. Actual updates denied by RLS.
GRANT UPDATE(revoked_at) ON wb_chatbot.sharing_grants TO wb_chatbot_reader_local;
CREATE POLICY local_grant_read ON wb_chatbot.sharing_grants FOR SELECT TO wb_chatbot_reader_local USING (true);
CREATE POLICY local_grant_lock ON wb_chatbot.sharing_grants FOR UPDATE TO wb_chatbot_reader_local USING (true) WITH CHECK (false);
GRANT INSERT ON wb_chatbot.audit_events TO wb_chatbot_reader_local;
CREATE POLICY local_audit_insert ON wb_chatbot.audit_events FOR INSERT TO wb_chatbot_reader_local WITH CHECK (action='ACCESSED' AND actor_user_id IS NOT NULL);
GRANT SELECT(id,role,is_active),UPDATE(id) ON public.users TO wb_chatbot_reader_local;
GRANT SELECT(id,participant_id,status,completed_at) ON public.assessment_sessions TO wb_chatbot_reader_local;
GRANT SELECT(assessment_session_id,depression_score,depression_category,anxiety_score,anxiety_category,stress_score,stress_category,wemwbs_score) ON public.assessment_scores TO wb_chatbot_reader_local;
GRANT SELECT(id,assessment_session_id,status) ON public.reports TO wb_chatbot_reader_local;
CREATE POLICY local_user_read ON public.users FOR SELECT TO wb_chatbot_reader_local USING (true);
CREATE POLICY local_user_lock ON public.users FOR UPDATE TO wb_chatbot_reader_local USING (true) WITH CHECK (false);
CREATE POLICY local_session_read ON public.assessment_sessions FOR SELECT TO wb_chatbot_reader_local USING (true);
CREATE POLICY local_score_read ON public.assessment_scores FOR SELECT TO wb_chatbot_reader_local USING (true);
CREATE POLICY local_report_read ON public.reports FOR SELECT TO wb_chatbot_reader_local USING (true);

CREATE FUNCTION wb_chatbot.read_assessment_v1(payload text, signature text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  claim jsonb; secret_value bytea; actual bytea; supplied bytea; diff integer:=0; i integer;
  now_epoch bigint; actor uuid; session_id uuid; requested_report uuid;
  g wb_chatbot.sharing_grants%ROWTYPE; result jsonb;
BEGIN
  IF session_user <> 'chatbot_app' OR payload IS NULL OR octet_length(payload)>2048
    OR signature IS NULL OR signature !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;
  SELECT secret INTO STRICT secret_value FROM wb_chatbot.local_signer_key WHERE singleton;
  actual:=extensions.hmac(convert_to(payload,'UTF8'),secret_value,'sha256');
  supplied:=decode(signature,'hex');
  FOR i IN 0..31 LOOP diff:=diff | (get_byte(actual,i) # get_byte(supplied,i)); END LOOP;
  IF diff<>0 THEN RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
  BEGIN
    claim:=payload::jsonb;
    now_epoch:=floor(extract(epoch FROM clock_timestamp()))::bigint;
    IF jsonb_typeof(claim) IS DISTINCT FROM 'object'
      OR claim->>'aud' IS DISTINCT FROM 'wellbeing-chatbot-local-stage8-v1'
      OR claim->>'purpose' IS DISTINCT FROM 'PERSONAL_WELLBEING_SUPPORT'
      OR claim->>'scope' IS DISTINCT FROM 'ASSESSMENT_RESULT_V1'
      OR claim->>'recipient' IS DISTINCT FROM 'WELLBEING_CHATBOT_BACKEND'
      OR claim->>'pid' IS DISTINCT FROM pg_backend_pid()::text
      OR claim->>'tx' IS DISTINCT FROM pg_current_xact_id()::text
      OR claim->>'iat' IS NULL OR claim->>'exp' IS NULL
      OR (claim->>'iat')::bigint>now_epoch OR (claim->>'exp')::bigint<=now_epoch
      OR (claim->>'exp')::bigint-(claim->>'iat')::bigint NOT BETWEEN 1 AND 30 THEN
      RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
    END IF;
    actor:=(claim->>'sub')::uuid; session_id:=(claim->>'assessmentSessionId')::uuid; requested_report:=(claim->>'reportId')::uuid;
    IF actor IS NULL OR session_id IS NULL OR requested_report IS NULL THEN
      RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
    END IF;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END;
  -- Serialize with profile deactivation and revocation. Same lock order required in future grant/revoke gateway.
  PERFORM u.id FROM public.users u WHERE u.id=actor AND u.role='PARTICIPANT' AND u.is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
  SELECT sg.* INTO g FROM wb_chatbot.sharing_grants sg
    WHERE sg.participant_id=actor AND sg.assessment_session_id=session_id AND sg.report_id=requested_report
      AND sg.recipient='WELLBEING_CHATBOT_BACKEND' AND sg.purpose='PERSONAL_WELLBEING_SUPPORT'
      AND sg.scope='ASSESSMENT_RESULT_V1' AND sg.policy_version='chatbot-assessment-sharing-v1'
      AND sg.revoked_at IS NULL AND sg.expired_at IS NULL
    FOR UPDATE;
  IF NOT FOUND OR g.granted_at>clock_timestamp() OR g.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;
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
  IF result IS NULL OR g.expires_at<=clock_timestamp()
    OR (claim->>'exp')::bigint<=floor(extract(epoch FROM clock_timestamp()))::bigint THEN
    RAISE EXCEPTION 'CHATBOT_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;
  INSERT INTO wb_chatbot.audit_events(consent_id,actor_user_id,action,occurred_at)
    VALUES(g.id,actor,'ACCESSED',clock_timestamp());
  RETURN result;
END $$;
GRANT CREATE ON SCHEMA wb_chatbot TO wb_chatbot_reader_local;
ALTER FUNCTION wb_chatbot.read_assessment_v1(text,text) OWNER TO wb_chatbot_reader_local;
REVOKE CREATE ON SCHEMA wb_chatbot FROM wb_chatbot_reader_local;
REVOKE ALL ON FUNCTION wb_chatbot.read_assessment_v1(text,text) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
GRANT USAGE ON SCHEMA wb_chatbot TO chatbot_app;
GRANT EXECUTE ON FUNCTION wb_chatbot.read_assessment_v1(text,text) TO chatbot_app;
COMMIT;

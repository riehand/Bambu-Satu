-- LOCAL SYNTHETIC ONLY. Stage 7/8 plus verified website identity fixture required.
BEGIN;
DO $$ BEGIN
  IF to_regclass('pg_temp.wb_chatbot_local_fixture') IS NULL THEN RAISE EXCEPTION 'LOCAL_FIXTURE_REQUIRED'; END IF;
END $$;
CREATE ROLE wb_chatbot_writer_local NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT USAGE ON SCHEMA wb_chatbot,public,wb_guard TO wb_chatbot_writer_local;
GRANT EXECUTE ON FUNCTION wb_guard.subject(),wb_guard.actor_role(),wb_guard.purpose() TO wb_chatbot_writer_local;
GRANT SELECT(id,role,is_active),UPDATE(id) ON public.users TO wb_chatbot_writer_local;
GRANT SELECT(id,participant_id,status,completed_at) ON public.assessment_sessions TO wb_chatbot_writer_local;
GRANT SELECT(id,assessment_session_id,status) ON public.reports TO wb_chatbot_writer_local;
GRANT SELECT(assessment_session_id) ON public.assessment_scores TO wb_chatbot_writer_local;
CREATE POLICY local_writer_user ON public.users FOR SELECT TO wb_chatbot_writer_local USING(id=wb_guard.subject());
CREATE POLICY local_writer_user_lock ON public.users FOR UPDATE TO wb_chatbot_writer_local USING(id=wb_guard.subject() AND is_active) WITH CHECK(false);
CREATE POLICY local_writer_session ON public.assessment_sessions FOR SELECT TO wb_chatbot_writer_local USING(participant_id=wb_guard.subject());
CREATE POLICY local_writer_report ON public.reports FOR SELECT TO wb_chatbot_writer_local USING(EXISTS(SELECT 1 FROM public.assessment_sessions s WHERE s.id=assessment_session_id));
CREATE POLICY local_writer_score ON public.assessment_scores FOR SELECT TO wb_chatbot_writer_local USING(EXISTS(SELECT 1 FROM public.assessment_sessions s WHERE s.id=assessment_session_id));
GRANT SELECT,INSERT,UPDATE(revoked_at,expired_at) ON wb_chatbot.sharing_grants TO wb_chatbot_writer_local;
CREATE POLICY local_writer_grant_read ON wb_chatbot.sharing_grants FOR SELECT TO wb_chatbot_writer_local USING(participant_id=wb_guard.subject());
CREATE POLICY local_writer_grant_insert ON wb_chatbot.sharing_grants FOR INSERT TO wb_chatbot_writer_local WITH CHECK(participant_id=wb_guard.subject());
CREATE POLICY local_writer_grant_update ON wb_chatbot.sharing_grants FOR UPDATE TO wb_chatbot_writer_local USING(participant_id=wb_guard.subject()) WITH CHECK(participant_id=wb_guard.subject());
GRANT INSERT ON wb_chatbot.audit_events TO wb_chatbot_writer_local;
CREATE POLICY local_writer_audit ON wb_chatbot.audit_events FOR INSERT TO wb_chatbot_writer_local WITH CHECK(
  EXISTS(SELECT 1 FROM wb_chatbot.sharing_grants g WHERE g.id=consent_id AND g.participant_id=wb_guard.subject()) AND
  ((action IN('GRANTED','REVOKED') AND actor_user_id=wb_guard.subject()) OR (action='EXPIRED' AND actor_user_id IS NULL)));
-- Fixed one-hour duration ONLY in this synthetic fixture; not institutional policy.
-- All writes lock the participant first, then grant rows (same order as Stage 8).
CREATE FUNCTION wb_chatbot.manage_consent_local_v1(operation text, target_session uuid, target_report uuid, affirmative boolean DEFAULT false, expected_grant uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; g wb_chatbot.sharing_grants%ROWTYPE; t timestamptz; result_status text;
BEGIN
  IF session_user <> 'website_runtime' OR operation IS NULL OR operation NOT IN('GRANT','STATUS','REVOKE') OR target_session IS NULL OR target_report IS NULL THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  actor:=wb_guard.subject();
  IF actor IS NULL OR wb_guard.actor_role() IS DISTINCT FROM 'PARTICIPANT' OR wb_guard.purpose() IS DISTINCT FROM 'interactive' THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  PERFORM id FROM public.users WHERE id=actor AND role='PARTICIPANT' AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  -- Revocation remains possible even if the assessment/report is no longer shareable.
  IF NOT EXISTS(SELECT 1 FROM public.assessment_sessions s JOIN public.reports r ON r.assessment_session_id=s.id WHERE s.id=target_session AND s.participant_id=actor AND r.id=target_report) THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  IF operation='GRANT' THEN
    IF affirmative IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.assessment_sessions s JOIN public.reports r ON r.assessment_session_id=s.id JOIN public.assessment_scores sc ON sc.assessment_session_id=s.id WHERE s.id=target_session AND s.participant_id=actor AND s.status='COMPLETED' AND s.completed_at IS NOT NULL AND isfinite(s.completed_at) AND r.id=target_report AND r.status IN('PENDING','GENERATED')) THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  END IF;
  SELECT * INTO g FROM wb_chatbot.sharing_grants WHERE participant_id=actor AND assessment_session_id=target_session AND report_id=target_report AND recipient='WELLBEING_CHATBOT_BACKEND' ORDER BY granted_at DESC,id DESC LIMIT 1 FOR UPDATE;
  t:=clock_timestamp();
  IF operation='REVOKE' AND (expected_grant IS NULL OR g.id IS DISTINCT FROM expected_grant) THEN RAISE EXCEPTION 'CHATBOT_CONSENT_STALE' USING ERRCODE='22023'; END IF;
  IF g.id IS NOT NULL AND g.revoked_at IS NULL AND g.expired_at IS NULL AND g.expires_at<=t AND operation<>'STATUS' THEN
    UPDATE wb_chatbot.sharing_grants SET expired_at=t WHERE id=g.id RETURNING * INTO g;
  END IF;
  IF operation='GRANT' THEN
    IF g.id IS NULL OR g.revoked_at IS NOT NULL OR g.expired_at IS NOT NULL THEN
      INSERT INTO wb_chatbot.sharing_grants(participant_id,assessment_session_id,report_id,recipient,purpose,scope,policy_version,granted_at,expires_at)
      VALUES(actor,target_session,target_report,'WELLBEING_CHATBOT_BACKEND','PERSONAL_WELLBEING_SUPPORT','ASSESSMENT_RESULT_V1','chatbot-assessment-sharing-v1',t,t+interval '1 hour') RETURNING * INTO g;
    END IF;
  ELSIF operation='REVOKE' AND g.revoked_at IS NULL AND g.expired_at IS NULL THEN
    UPDATE wb_chatbot.sharing_grants SET revoked_at=t WHERE id=g.id RETURNING * INTO g;
  END IF;
  result_status:=CASE WHEN g.id IS NULL THEN 'NONE' WHEN g.revoked_at IS NOT NULL THEN 'REVOKED' WHEN g.expired_at IS NOT NULL OR g.expires_at<=clock_timestamp() THEN 'EXPIRED' WHEN g.granted_at>clock_timestamp() THEN 'UNAVAILABLE' ELSE 'ACTIVE' END;
  RETURN jsonb_build_object('grantId',g.id,'status',result_status,'expiresAt',CASE WHEN g.id IS NOT NULL THEN to_char(g.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END);
END $$;
GRANT CREATE ON SCHEMA wb_chatbot TO wb_chatbot_writer_local;
ALTER FUNCTION wb_chatbot.manage_consent_local_v1(text,uuid,uuid,boolean,uuid) OWNER TO wb_chatbot_writer_local;
REVOKE CREATE ON SCHEMA wb_chatbot FROM wb_chatbot_writer_local;
REVOKE ALL ON FUNCTION wb_chatbot.manage_consent_local_v1(text,uuid,uuid,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role,chatbot_app;
GRANT USAGE ON SCHEMA wb_chatbot TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_chatbot.manage_consent_local_v1(text,uuid,uuid,boolean,uuid) TO website_runtime;
COMMIT;

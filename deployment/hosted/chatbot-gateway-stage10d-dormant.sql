-- STAGE 10D: dormant migration candidate. Default is rehearsal/ROLLBACK.
-- No real data disclosure, key, or release policy. Verify target and restore point before deployment.
-- Explicit -v deploy=on permits COMMIT only after all verification checks.
-- Derived from Stage 10C; function bodies unchanged. Membership cleanup is new.
\set ON_ERROR_STOP on
\if :{?deploy}
\else
\set deploy off
\endif
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $preflight$ BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres' OR current_setting('server_version_num')::int<170000 THEN RAISE EXCEPTION 'Unexpected operator or DB version'; END IF;
 IF to_regnamespace('wb_chatbot') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('wb_chatbot_reader','wb_chatbot_writer')) THEN RAISE EXCEPTION 'Chatbot objects already exist; review before retry'; END IF;
 IF to_regnamespace('chatbot') IS NULL OR to_regprocedure('wb_guard.web_report(uuid,uuid)') IS NULL OR to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL THEN RAISE EXCEPTION 'Existing hosted prerequisites missing'; END IF;
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN('website_runtime','chatbot_app') AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb)<>2 THEN RAISE EXCEPTION 'Runtime roles unsafe or missing'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_roles m WHERE r.rolname='chatbot_app' AND r.oid<>m.oid AND (pg_has_role(r.oid,m.oid,'USAGE') OR pg_has_role(r.oid,m.oid,'SET'))) THEN RAISE EXCEPTION 'Chatbot membership drift'; END IF;
 IF (SELECT count(*) FROM pg_class WHERE oid IN('public.users'::regclass,'public.assessment_sessions'::regclass,'public.assessment_scores'::regclass,'public.reports'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>4 THEN RAISE EXCEPTION 'Clinical table RLS/ownership drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='wb_guard' AND nspowner='wb_identity_guard'::regrole) THEN RAISE EXCEPTION 'Guard owner drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member=current_user::regrole AND roleid='wb_identity_guard'::regrole AND (grantor::regrole::text<>'supabase_admin' OR NOT admin_option OR inherit_option OR set_option)) THEN RAISE EXCEPTION 'Identity guard membership drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.assessment_scores'::regclass AND conname='assessment_score_ranges' AND convalidated AND md5(pg_get_constraintdef(oid))='f720e254e59df119b484c5a7fc952b21') THEN RAISE EXCEPTION 'Score integrity drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.assessment_sessions'::regclass AND attname='completed_at' AND atttypid='timestamp'::regtype AND NOT attisdropped) THEN RAISE EXCEPTION 'Completion timestamp drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c WHERE c.oid IN('public.users'::regclass,'public.assessment_sessions'::regclass,'public.assessment_scores'::regclass,'public.reports'::regclass,'public.assessment_answers'::regclass,'public.consents'::regclass,'public.consent_audit_events'::regclass,'public.consultation_messages'::regclass) AND (has_any_column_privilege('chatbot_app',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege('chatbot_app',c.oid,'DELETE,TRUNCATE,TRIGGER'))) THEN RAISE EXCEPTION 'Unexpected direct chatbot clinical privilege'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.subject()')) IS DISTINCT FROM 'cb79b2c9064c541bc9820495648c18c2' THEN RAISE EXCEPTION 'Guard drift: subject'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.actor_role()')) IS DISTINCT FROM '2a16b610ad13645b3be58d4bbd556f06' THEN RAISE EXCEPTION 'Guard drift: actor_role'; END IF;
 IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid=to_regprocedure('wb_guard.purpose()')) IS DISTINCT FROM 'decdfaf074409a118951a8b750015d32' THEN RAISE EXCEPTION 'Guard drift: purpose'; END IF;
 IF (SELECT count(*) FROM pg_proc WHERE oid IN('wb_guard.subject()'::regprocedure,'wb_guard.actor_role()'::regprocedure,'wb_guard.purpose()'::regprocedure) AND proowner='wb_identity_guard'::regrole AND prosecdef)<>3 THEN RAISE EXCEPTION 'Guard authority drift'; END IF;
END $preflight$;
-- Snapshot only relevant membership metadata. Preserve the original grantors.
CREATE TEMP TABLE wb_chatbot_stage10d_memberships ON COMMIT DROP AS
 SELECT roleid,member,grantor,admin_option,inherit_option,set_option
 FROM pg_auth_members WHERE roleid='wb_identity_guard'::regrole;
-- Existing guard owner grant is temporary, even on the commit path.
GRANT wb_identity_guard TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
CREATE SCHEMA wb_chatbot;
REVOKE ALL ON SCHEMA wb_chatbot FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;

CREATE TABLE wb_chatbot.sharing_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  assessment_session_id uuid NOT NULL,
  report_id uuid NOT NULL,
  recipient text NOT NULL CHECK (recipient = 'WELLBEING_CHATBOT_BACKEND'),
  purpose text NOT NULL CHECK (purpose = 'PERSONAL_WELLBEING_SUPPORT'),
  scope text NOT NULL CHECK (scope = 'ASSESSMENT_RESULT_V1'),
  policy_version text NOT NULL CHECK (policy_version = 'chatbot-assessment-sharing-v1'),
  granted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  expired_at timestamptz,
  FOREIGN KEY (assessment_session_id,participant_id)
    REFERENCES public.assessment_sessions(id,participant_id) ON DELETE RESTRICT,
  FOREIGN KEY (report_id,assessment_session_id)
    REFERENCES public.reports(id,assessment_session_id) ON DELETE RESTRICT,
  CHECK (isfinite(granted_at) AND isfinite(expires_at) AND expires_at > granted_at),
  CHECK (revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at >= granted_at AND revoked_at < expires_at)),
  CHECK (expired_at IS NULL OR (isfinite(expired_at) AND expired_at >= expires_at)),
  CHECK (NOT (revoked_at IS NOT NULL AND expired_at IS NOT NULL))
);
CREATE UNIQUE INDEX chatbot_one_open_grant ON wb_chatbot.sharing_grants
  (participant_id,assessment_session_id,recipient) WHERE revoked_at IS NULL AND expired_at IS NULL;

CREATE TABLE wb_chatbot.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_id uuid NOT NULL REFERENCES wb_chatbot.sharing_grants(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('GRANTED','REVOKED','EXPIRED','ACCESSED')),
  occurred_at timestamptz NOT NULL CHECK (isfinite(occurred_at)),
  CHECK ((action = 'EXPIRED' AND actor_user_id IS NULL) OR (action <> 'EXPIRED' AND actor_user_id IS NOT NULL))
);
CREATE INDEX chatbot_audit_by_consent ON wb_chatbot.audit_events(consent_id,occurred_at);

CREATE FUNCTION wb_chatbot.guard_grant() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'GRANT_DELETE_FORBIDDEN'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.revoked_at IS NOT NULL OR NEW.expired_at IS NOT NULL THEN RAISE EXCEPTION 'GRANT_MUST_START_OPEN'; END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id,NEW.participant_id,NEW.assessment_session_id,NEW.report_id,NEW.recipient,NEW.purpose,NEW.scope,NEW.policy_version,NEW.granted_at,NEW.expires_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.participant_id,OLD.assessment_session_id,OLD.report_id,OLD.recipient,OLD.purpose,OLD.scope,OLD.policy_version,OLD.granted_at,OLD.expires_at)
    THEN RAISE EXCEPTION 'GRANT_IMMUTABLE'; END IF;
  IF OLD.revoked_at IS NOT NULL OR OLD.expired_at IS NOT NULL OR (NEW.revoked_at IS NULL AND NEW.expired_at IS NULL)
    THEN RAISE EXCEPTION 'TERMINAL_TRANSITION_REQUIRED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER chatbot_guard_grant BEFORE INSERT OR UPDATE OR DELETE ON wb_chatbot.sharing_grants
FOR EACH ROW EXECUTE FUNCTION wb_chatbot.guard_grant();

CREATE FUNCTION wb_chatbot.audit_grant() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO wb_chatbot.audit_events(consent_id,actor_user_id,action,occurred_at)
      VALUES(NEW.id,NEW.participant_id,'GRANTED',NEW.granted_at);
  ELSIF NEW.revoked_at IS NOT NULL THEN
    INSERT INTO wb_chatbot.audit_events(consent_id,actor_user_id,action,occurred_at)
      VALUES(NEW.id,NEW.participant_id,'REVOKED',NEW.revoked_at);
  ELSIF NEW.expired_at IS NOT NULL THEN
    INSERT INTO wb_chatbot.audit_events(consent_id,actor_user_id,action,occurred_at)
      VALUES(NEW.id,NULL,'EXPIRED',NEW.expired_at);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER chatbot_audit_grant AFTER INSERT OR UPDATE ON wb_chatbot.sharing_grants
FOR EACH ROW EXECUTE FUNCTION wb_chatbot.audit_grant();

CREATE FUNCTION wb_chatbot.guard_audit() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$ BEGIN RAISE EXCEPTION 'AUDIT_APPEND_ONLY'; END $$;
CREATE TRIGGER chatbot_guard_audit BEFORE UPDATE OR DELETE ON wb_chatbot.audit_events
FOR EACH ROW EXECUTE FUNCTION wb_chatbot.guard_audit();

-- No client policies or grants; only fixture owner can exercise transitions.
ALTER TABLE wb_chatbot.sharing_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE wb_chatbot.audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA wb_chatbot FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wb_chatbot FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;

-- Empty configuration. No defaults, key or approval evidence are invented.
CREATE TABLE wb_chatbot.release_policy (
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 consent_duration_seconds integer NOT NULL CHECK(consent_duration_seconds>0),
 approval_reference text NOT NULL CHECK(length(btrim(approval_reference))>0)
);
ALTER TABLE wb_chatbot.release_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wb_chatbot.release_policy FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
CREATE ROLE wb_chatbot_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
INSERT INTO wb_chatbot_stage10d_memberships
 SELECT roleid,member,grantor,admin_option,inherit_option,set_option
 FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid='wb_chatbot_reader'::regrole AND member=current_user::regrole AND grantor=current_user::regrole) THEN
  RAISE EXCEPTION 'Unexpected self-granted baseline membership for wb_chatbot_reader';
 END IF;
END $$;
GRANT wb_chatbot_reader TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT SELECT ON wb_chatbot.release_policy TO wb_chatbot_reader;
CREATE POLICY wb_chatbot_reader_release ON wb_chatbot.release_policy FOR SELECT TO wb_chatbot_reader USING (true);
CREATE TABLE wb_chatbot.signer_key (
  singleton boolean PRIMARY KEY CHECK (singleton),
  secret bytea NOT NULL CHECK (octet_length(secret)=32)
);
ALTER TABLE wb_chatbot.signer_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wb_chatbot.signer_key FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
GRANT USAGE ON SCHEMA wb_chatbot,public,extensions TO wb_chatbot_reader;
GRANT EXECUTE ON FUNCTION extensions.hmac(bytea,bytea,text) TO wb_chatbot_reader;
GRANT SELECT ON wb_chatbot.signer_key TO wb_chatbot_reader;
CREATE POLICY wb_chatbot_reader_key_read ON wb_chatbot.signer_key FOR SELECT TO wb_chatbot_reader USING (true);
GRANT SELECT ON wb_chatbot.sharing_grants TO wb_chatbot_reader;
-- Row locks require UPDATE privilege on at least one column. Actual updates denied by RLS.
GRANT UPDATE(revoked_at) ON wb_chatbot.sharing_grants TO wb_chatbot_reader;
CREATE POLICY wb_chatbot_reader_grant_read ON wb_chatbot.sharing_grants FOR SELECT TO wb_chatbot_reader USING (participant_id=NULLIF(current_setting('wellbeing.chatbot_subject',true),'')::uuid);
CREATE POLICY wb_chatbot_reader_grant_lock ON wb_chatbot.sharing_grants FOR UPDATE TO wb_chatbot_reader USING (participant_id=NULLIF(current_setting('wellbeing.chatbot_subject',true),'')::uuid) WITH CHECK (false);
GRANT INSERT ON wb_chatbot.audit_events TO wb_chatbot_reader;
CREATE POLICY wb_chatbot_reader_audit_insert ON wb_chatbot.audit_events FOR INSERT TO wb_chatbot_reader WITH CHECK (action='ACCESSED' AND actor_user_id=NULLIF(current_setting('wellbeing.chatbot_subject',true),'')::uuid AND EXISTS(SELECT 1 FROM wb_chatbot.sharing_grants g WHERE g.id=consent_id AND g.participant_id=actor_user_id));
GRANT SELECT(id,role,is_active),UPDATE(id) ON public.users TO wb_chatbot_reader;
GRANT SELECT(id,participant_id,status,completed_at) ON public.assessment_sessions TO wb_chatbot_reader;
GRANT SELECT(assessment_session_id,depression_score,depression_category,anxiety_score,anxiety_category,stress_score,stress_category,wemwbs_score) ON public.assessment_scores TO wb_chatbot_reader;
GRANT SELECT(id,assessment_session_id,status) ON public.reports TO wb_chatbot_reader;
CREATE POLICY wb_chatbot_reader_user_read ON public.users FOR SELECT TO wb_chatbot_reader USING (id=NULLIF(current_setting('wellbeing.chatbot_subject',true),'')::uuid AND is_active AND role='PARTICIPANT');
CREATE POLICY wb_chatbot_reader_user_lock ON public.users FOR UPDATE TO wb_chatbot_reader USING (id=NULLIF(current_setting('wellbeing.chatbot_subject',true),'')::uuid AND is_active AND role='PARTICIPANT') WITH CHECK (false);
CREATE POLICY wb_chatbot_reader_session_read ON public.assessment_sessions FOR SELECT TO wb_chatbot_reader USING (participant_id=NULLIF(current_setting('wellbeing.chatbot_subject',true),'')::uuid);
CREATE POLICY wb_chatbot_reader_score_read ON public.assessment_scores FOR SELECT TO wb_chatbot_reader USING (EXISTS(SELECT 1 FROM public.assessment_sessions s WHERE s.id=assessment_session_id));
CREATE POLICY wb_chatbot_reader_report_read ON public.reports FOR SELECT TO wb_chatbot_reader USING (EXISTS(SELECT 1 FROM public.assessment_sessions s WHERE s.id=assessment_session_id));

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
  PERFORM set_config('wellbeing.chatbot_subject',actor::text,true);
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
  PERFORM set_config('wellbeing.chatbot_subject','',true);
  RETURN result;
END $$;
GRANT CREATE ON SCHEMA wb_chatbot TO wb_chatbot_reader;
ALTER FUNCTION wb_chatbot.read_assessment_v1(text,text) OWNER TO wb_chatbot_reader;
REVOKE CREATE ON SCHEMA wb_chatbot FROM wb_chatbot_reader;
REVOKE ALL ON FUNCTION wb_chatbot.read_assessment_v1(text,text) FROM PUBLIC,anon,authenticated,service_role,website_runtime;
GRANT USAGE ON SCHEMA wb_chatbot TO chatbot_app;
GRANT EXECUTE ON FUNCTION wb_chatbot.read_assessment_v1(text,text) TO chatbot_app;
CREATE ROLE wb_chatbot_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
INSERT INTO wb_chatbot_stage10d_memberships
 SELECT roleid,member,grantor,admin_option,inherit_option,set_option
 FROM pg_auth_members WHERE roleid='wb_chatbot_writer'::regrole;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid='wb_chatbot_writer'::regrole AND member=current_user::regrole AND grantor=current_user::regrole) THEN
  RAISE EXCEPTION 'Unexpected self-granted baseline membership for wb_chatbot_writer';
 END IF;
END $$;
GRANT wb_chatbot_writer TO CURRENT_USER WITH ADMIN FALSE, INHERIT TRUE, SET TRUE GRANTED BY CURRENT_USER;
GRANT SELECT ON wb_chatbot.release_policy TO wb_chatbot_writer;
CREATE POLICY wb_chatbot_writer_release ON wb_chatbot.release_policy FOR SELECT TO wb_chatbot_writer USING (true);
GRANT USAGE ON SCHEMA wb_chatbot,public,wb_guard TO wb_chatbot_writer;
GRANT EXECUTE ON FUNCTION wb_guard.subject(),wb_guard.actor_role(),wb_guard.purpose() TO wb_chatbot_writer;
GRANT SELECT(id,role,is_active),UPDATE(id) ON public.users TO wb_chatbot_writer;
GRANT SELECT(id,participant_id,status,completed_at) ON public.assessment_sessions TO wb_chatbot_writer;
GRANT SELECT(id,assessment_session_id,status) ON public.reports TO wb_chatbot_writer;
GRANT SELECT(assessment_session_id) ON public.assessment_scores TO wb_chatbot_writer;
CREATE POLICY wb_chatbot_writer_user ON public.users FOR SELECT TO wb_chatbot_writer USING(id=wb_guard.subject());
CREATE POLICY wb_chatbot_writer_user_lock ON public.users FOR UPDATE TO wb_chatbot_writer USING(id=wb_guard.subject() AND is_active) WITH CHECK(false);
CREATE POLICY wb_chatbot_writer_session ON public.assessment_sessions FOR SELECT TO wb_chatbot_writer USING(participant_id=wb_guard.subject());
CREATE POLICY wb_chatbot_writer_report ON public.reports FOR SELECT TO wb_chatbot_writer USING(EXISTS(SELECT 1 FROM public.assessment_sessions s WHERE s.id=assessment_session_id));
CREATE POLICY wb_chatbot_writer_score ON public.assessment_scores FOR SELECT TO wb_chatbot_writer USING(EXISTS(SELECT 1 FROM public.assessment_sessions s WHERE s.id=assessment_session_id));
GRANT SELECT,INSERT,UPDATE(revoked_at,expired_at) ON wb_chatbot.sharing_grants TO wb_chatbot_writer;
CREATE POLICY wb_chatbot_writer_grant_read ON wb_chatbot.sharing_grants FOR SELECT TO wb_chatbot_writer USING(participant_id=wb_guard.subject());
CREATE POLICY wb_chatbot_writer_grant_insert ON wb_chatbot.sharing_grants FOR INSERT TO wb_chatbot_writer WITH CHECK(participant_id=wb_guard.subject());
CREATE POLICY wb_chatbot_writer_grant_update ON wb_chatbot.sharing_grants FOR UPDATE TO wb_chatbot_writer USING(participant_id=wb_guard.subject()) WITH CHECK(participant_id=wb_guard.subject());
GRANT INSERT ON wb_chatbot.audit_events TO wb_chatbot_writer;
CREATE POLICY wb_chatbot_writer_audit ON wb_chatbot.audit_events FOR INSERT TO wb_chatbot_writer WITH CHECK(
  EXISTS(SELECT 1 FROM wb_chatbot.sharing_grants g WHERE g.id=consent_id AND g.participant_id=wb_guard.subject()) AND
  ((action IN('GRANTED','REVOKED') AND actor_user_id=wb_guard.subject()) OR (action='EXPIRED' AND actor_user_id IS NULL)));
-- No default duration: release policy must be explicitly reviewed and provisioned separately.
-- All writes lock the participant first, then grant rows (same order as Stage 8).
CREATE FUNCTION wb_chatbot.manage_consent_v1(operation text, target_session uuid, target_report uuid, affirmative boolean DEFAULT false, expected_grant uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; g wb_chatbot.sharing_grants%ROWTYPE; t timestamptz; result_status text; duration_seconds integer;
BEGIN
  IF session_user <> 'website_runtime' OR operation IS NULL OR operation NOT IN('GRANT','STATUS','REVOKE') OR target_session IS NULL OR target_report IS NULL THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  actor:=wb_guard.subject();
  IF actor IS NULL OR wb_guard.actor_role() IS DISTINCT FROM 'PARTICIPANT' OR wb_guard.purpose() IS DISTINCT FROM 'interactive' THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  PERFORM id FROM public.users WHERE id=actor AND role='PARTICIPANT' AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  -- Revocation remains possible even if the assessment/report is no longer shareable.
  IF NOT EXISTS(SELECT 1 FROM public.assessment_sessions s JOIN public.reports r ON r.assessment_session_id=s.id WHERE s.id=target_session AND s.participant_id=actor AND r.id=target_report) THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DENIED' USING ERRCODE='42501'; END IF;
  IF operation='GRANT' THEN
    SELECT consent_duration_seconds INTO duration_seconds FROM wb_chatbot.release_policy WHERE singleton AND enabled;
    IF duration_seconds IS NULL THEN RAISE EXCEPTION 'CHATBOT_CONSENT_DISABLED' USING ERRCODE='42501'; END IF;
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
      VALUES(actor,target_session,target_report,'WELLBEING_CHATBOT_BACKEND','PERSONAL_WELLBEING_SUPPORT','ASSESSMENT_RESULT_V1','chatbot-assessment-sharing-v1',t,t+make_interval(secs=>duration_seconds::double precision)) RETURNING * INTO g;
    END IF;
  ELSIF operation='REVOKE' AND g.revoked_at IS NULL AND g.expired_at IS NULL THEN
    UPDATE wb_chatbot.sharing_grants SET revoked_at=t WHERE id=g.id RETURNING * INTO g;
  END IF;
  result_status:=CASE WHEN g.id IS NULL THEN 'NONE' WHEN g.revoked_at IS NOT NULL THEN 'REVOKED' WHEN g.expired_at IS NOT NULL OR g.expires_at<=clock_timestamp() THEN 'EXPIRED' WHEN g.granted_at>clock_timestamp() THEN 'UNAVAILABLE' ELSE 'ACTIVE' END;
  RETURN jsonb_build_object('grantId',g.id,'status',result_status,'expiresAt',CASE WHEN g.id IS NOT NULL THEN to_char(g.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END);
END $$;
GRANT CREATE ON SCHEMA wb_chatbot TO wb_chatbot_writer;
ALTER FUNCTION wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid) OWNER TO wb_chatbot_writer;
REVOKE CREATE ON SCHEMA wb_chatbot FROM wb_chatbot_writer;
REVOKE ALL ON FUNCTION wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role,chatbot_app;
GRANT USAGE ON SCHEMA wb_chatbot TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid) TO website_runtime;

-- Explicitly remove default client grants on all new objects; restore only intended execute.
REVOKE ALL ON ALL TABLES IN SCHEMA wb_chatbot FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wb_chatbot FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
REVOKE ALL ON SCHEMA wb_chatbot FROM PUBLIC,anon,authenticated,service_role,website_runtime,chatbot_app;
GRANT USAGE ON SCHEMA wb_chatbot TO website_runtime,chatbot_app;
GRANT EXECUTE ON FUNCTION wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid) TO website_runtime;
GRANT EXECUTE ON FUNCTION wb_chatbot.read_assessment_v1(text,text) TO chatbot_app;
-- Check exact temporary grant pattern before removing only our own memberships.
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE roleid IN('wb_identity_guard'::regrole,'wb_chatbot_reader'::regrole,'wb_chatbot_writer'::regrole) AND member=current_user::regrole AND grantor=current_user::regrole AND NOT admin_option AND inherit_option AND set_option)<>3 THEN
  RAISE EXCEPTION 'Temporary grants not established as expected';
 END IF;
END $$;
REVOKE wb_chatbot_reader FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_chatbot_writer FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
REVOKE wb_identity_guard FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $$ BEGIN
 IF EXISTS(
  (SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN('wb_identity_guard'::regrole,'wb_chatbot_reader'::regrole,'wb_chatbot_writer'::regrole) EXCEPT ALL SELECT * FROM wb_chatbot_stage10d_memberships)
  UNION ALL
  (SELECT * FROM wb_chatbot_stage10d_memberships EXCEPT ALL SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN('wb_identity_guard'::regrole,'wb_chatbot_reader'::regrole,'wb_chatbot_writer'::regrole))
 ) THEN RAISE EXCEPTION 'Membership differs from baseline'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('wb_chatbot_reader','wb_chatbot_writer') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit)) THEN RAISE EXCEPTION 'Unsafe internal role'; END IF;
END $$;
SELECT 'TEMPORARY MEMBERSHIPS RESTORED' AS result;
DO $verify$ DECLARE r text; t record; f record; expected boolean; BEGIN
 IF EXISTS(SELECT 1 FROM wb_chatbot.release_policy) OR EXISTS(SELECT 1 FROM wb_chatbot.signer_key) THEN RAISE EXCEPTION 'Unexpected config or key'; END IF;
 FOREACH r IN ARRAY ARRAY['website_runtime','chatbot_app','anon','authenticated','service_role'] LOOP
  IF pg_has_role(r,'wb_chatbot_reader','SET') OR pg_has_role(r,'wb_chatbot_writer','SET') OR pg_has_role(r,'wb_chatbot_reader','USAGE') OR pg_has_role(r,'wb_chatbot_writer','USAGE') OR has_schema_privilege(r,'wb_chatbot','CREATE') THEN RAISE EXCEPTION 'Unsafe runtime authority: %',r; END IF;
  FOR t IN SELECT c.oid,c.relname,c.relrowsecurity FROM pg_class c WHERE c.relnamespace='wb_chatbot'::regnamespace AND c.relkind='r' LOOP
   IF NOT t.relrowsecurity OR has_any_column_privilege(r,t.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(r,t.oid,'DELETE,TRUNCATE,TRIGGER') THEN RAISE EXCEPTION 'Unexpected table access: % %',r,t.relname; END IF;
  END LOOP;
  FOR f IN SELECT p.oid,p.proname FROM pg_proc p WHERE p.pronamespace='wb_chatbot'::regnamespace LOOP
   expected:=(r='website_runtime' AND f.proname='manage_consent_v1') OR (r='chatbot_app' AND f.proname='read_assessment_v1');
   IF has_function_privilege(r,f.oid,'EXECUTE') IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Unexpected function access: % %',r,f.proname; END IF;
  END LOOP;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='wb_chatbot.read_assessment_v1(text,text)'::regprocedure AND proowner='wb_chatbot_reader'::regrole AND prosecdef) OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)'::regprocedure AND proowner='wb_chatbot_writer'::regrole AND prosecdef) THEN RAISE EXCEPTION 'Invalid gateway ownership'; END IF;
END $verify$;
SELECT p.oid::regprocedure AS gateway,p.proowner::regrole AS owner,p.prosecdef AS security_definer,has_function_privilege('website_runtime',p.oid,'EXECUTE') AS website_execute,has_function_privilege('chatbot_app',p.oid,'EXECUTE') AS chatbot_execute FROM pg_proc p WHERE p.oid IN('wb_chatbot.read_assessment_v1(text,text)'::regprocedure,'wb_chatbot.manage_consent_v1(text,uuid,uuid,boolean,uuid)'::regprocedure) ORDER BY 1;
\if :deploy
COMMIT;
SELECT 'STAGE 10D DORMANT MIGRATION COMMITTED - SHARING NOT ACTIVATED' AS result;
\else
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('wb_chatbot') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('wb_chatbot_reader','wb_chatbot_writer')) THEN RAISE EXCEPTION 'Rollback verification failed'; END IF; END $$;
SELECT 'STAGE 10D REHEARSAL PASSED - NO OBJECTS PERSISTED' AS result;
\endif

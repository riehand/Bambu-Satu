-- Stage 7: production-shaped persistence candidate, LOCAL SYNTHETIC TEST ONLY.
-- Not a migration. No runtime gateway, no sharing permissions, no approved retention policy.
BEGIN;
DO $$ BEGIN
  IF to_regclass('pg_temp.wb_chatbot_local_fixture') IS NULL THEN
    RAISE EXCEPTION 'LOCAL_FIXTURE_REQUIRED: never execute on hosted Supabase';
  END IF;
END $$;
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
COMMIT;

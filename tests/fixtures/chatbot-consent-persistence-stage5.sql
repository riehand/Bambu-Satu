-- STAGE 5 LOCAL TEST FIXTURE ONLY; run ONLY inside freshly-created PGlite.
-- THIS IS NOT A PRODUCTION MIGRATION. Do not run in Supabase SQL Editor.
-- No auth.uid() integration, no verified backend identity, no migration ownership,
-- no production security hardening/consent approval is provided here.

CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE chatbot_mobile;

CREATE SCHEMA stage5_chatbot_fixture;
REVOKE ALL ON SCHEMA stage5_chatbot_fixture FROM PUBLIC;

CREATE TABLE stage5_chatbot_fixture.grants (
  id uuid PRIMARY KEY,
  participant_id uuid NOT NULL,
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
  CONSTRAINT stage5_time_window CHECK (expires_at > granted_at),
  CONSTRAINT stage5_revocation_order CHECK (revoked_at IS NULL OR revoked_at >= granted_at),
  CONSTRAINT stage5_expiry_order CHECK (expired_at IS NULL OR expired_at >= expires_at),
  CONSTRAINT stage5_terminal_exclusive CHECK (NOT (revoked_at IS NOT NULL AND expired_at IS NOT NULL))
);

-- One still-open grant per participant + selected assessment + recipient.
-- Re-grant requires closure (revocation/expiry marker) of the previous grant.
CREATE UNIQUE INDEX stage5_one_open_grant
  ON stage5_chatbot_fixture.grants(participant_id, assessment_session_id, recipient)
  WHERE revoked_at IS NULL AND expired_at IS NULL;

CREATE TABLE stage5_chatbot_fixture.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  consent_id uuid NOT NULL REFERENCES stage5_chatbot_fixture.grants(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('GRANTED','REVOKED')),
  occurred_at timestamptz NOT NULL
);
CREATE INDEX stage5_audit_by_consent ON stage5_chatbot_fixture.audit_events(consent_id,occurred_at);

-- The only permissible mutation of a grant after creation is setting one
-- terminal timestamp once. Grant identity, scope and time window are immutable.
CREATE FUNCTION stage5_chatbot_fixture.guard_grant() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'STAGE5_GRANT_DELETE_FORBIDDEN'; END IF;
  IF ROW(NEW.id, NEW.participant_id, NEW.assessment_session_id, NEW.report_id,
         NEW.recipient, NEW.purpose, NEW.scope, NEW.policy_version,
         NEW.granted_at, NEW.expires_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.participant_id, OLD.assessment_session_id, OLD.report_id,
         OLD.recipient, OLD.purpose, OLD.scope, OLD.policy_version,
         OLD.granted_at, OLD.expires_at) THEN
    RAISE EXCEPTION 'STAGE5_GRANT_IMMUTABLE';
  END IF;
  IF OLD.revoked_at IS NOT NULL OR OLD.expired_at IS NOT NULL OR
    (NEW.revoked_at IS NULL AND NEW.expired_at IS NULL) THEN
    RAISE EXCEPTION 'STAGE5_TERMINAL_TRANSITION_REQUIRED';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stage5_guard_grant BEFORE UPDATE OR DELETE ON stage5_chatbot_fixture.grants
  FOR EACH ROW EXECUTE FUNCTION stage5_chatbot_fixture.guard_grant();

CREATE FUNCTION stage5_chatbot_fixture.audit_grant() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO stage5_chatbot_fixture.audit_events(consent_id,actor_user_id,action,occurred_at)
      VALUES(NEW.id,NEW.participant_id,'GRANTED',NEW.granted_at);
  ELSIF TG_OP = 'UPDATE' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    INSERT INTO stage5_chatbot_fixture.audit_events(consent_id,actor_user_id,action,occurred_at)
      VALUES(NEW.id,NEW.participant_id,'REVOKED',NEW.revoked_at);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stage5_audit_grant AFTER INSERT OR UPDATE ON stage5_chatbot_fixture.grants
  FOR EACH ROW EXECUTE FUNCTION stage5_chatbot_fixture.audit_grant();

CREATE FUNCTION stage5_chatbot_fixture.guard_audit() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'STAGE5_AUDIT_APPEND_ONLY'; END $$;
CREATE TRIGGER stage5_guard_audit BEFORE UPDATE OR DELETE ON stage5_chatbot_fixture.audit_events
  FOR EACH ROW EXECUTE FUNCTION stage5_chatbot_fixture.guard_audit();

-- Only illustrative! The p_actor value is supplied by the LOCAL TEST, NOT
-- verified through Auth. Never expose/install this function in production.
CREATE FUNCTION stage5_chatbot_fixture.test_only_revoke(
  p_id uuid, p_actor uuid, p_at timestamptz
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE affected integer;
BEGIN
  UPDATE stage5_chatbot_fixture.grants SET revoked_at = p_at
    WHERE id = p_id AND participant_id = p_actor
      AND granted_at <= p_at AND p_at < expires_at
      AND revoked_at IS NULL AND expired_at IS NULL;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected = 1;
END $$;

-- Client roles have NO USAGE on fixture schema or table privileges.
-- A production design needs separately reviewed backend roles + RLS + auditing.
REVOKE ALL ON ALL TABLES IN SCHEMA stage5_chatbot_fixture FROM PUBLIC,anon,authenticated,chatbot_mobile;
ALTER TABLE stage5_chatbot_fixture.grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE stage5_chatbot_fixture.audit_events ENABLE ROW LEVEL SECURITY;

-- STAGE 6 LOCAL PGLITE FIXTURE ONLY. Requires Stage 5 fixture loaded first.
-- NEVER use in Supabase SQL Editor or a hosted migration.
-- Authentication is MOCKED by tests; this SQL grants no production access.
CREATE SCHEMA stage6_chatbot_fixture;
REVOKE ALL ON SCHEMA stage6_chatbot_fixture FROM PUBLIC;

CREATE TABLE stage6_chatbot_fixture.completed_results (
  id uuid PRIMARY KEY,
  participant_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('COMPLETED','IN_PROGRESS')),
  completed_at timestamptz,
  report_id uuid NOT NULL,
  report_status text NOT NULL CHECK (report_status IN ('PENDING','GENERATED')),
  depression_score integer NOT NULL,
  depression_category text NOT NULL,
  anxiety_score integer NOT NULL,
  anxiety_category text NOT NULL,
  stress_score integer NOT NULL,
  stress_category text NOT NULL,
  wemwbs_score integer NOT NULL
);

-- Audit records contain only access metadata. NO scores, raw answers, PDFs,
-- Auth tokens, personal contact fields or messages are copied here.
CREATE TABLE stage6_chatbot_fixture.disclosure_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  participant_id uuid NOT NULL,
  assessment_session_id uuid NOT NULL,
  consent_id uuid,
  recipient text NOT NULL CHECK (recipient = 'WELLBEING_CHATBOT_BACKEND'),
  purpose text NOT NULL CHECK (purpose = 'PERSONAL_WELLBEING_SUPPORT'),
  decision text NOT NULL CHECK (decision IN ('ALLOWED','DENIED')),
  reason text NOT NULL CHECK (reason IN (
    'ALLOWED','NO_ACTIVE_GRANT','INVALID_GRANT',
    'RESULT_UNAVAILABLE','POLICY_DENIED'
  )),
  occurred_at timestamptz NOT NULL
);

CREATE FUNCTION stage6_chatbot_fixture.guard_audit() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'STAGE6_AUDIT_APPEND_ONLY'; END $$;
CREATE TRIGGER stage6_guard_audit BEFORE UPDATE OR DELETE
  ON stage6_chatbot_fixture.disclosure_audit
  FOR EACH ROW EXECUTE FUNCTION stage6_chatbot_fixture.guard_audit();

REVOKE ALL ON ALL TABLES IN SCHEMA stage6_chatbot_fixture
  FROM PUBLIC,anon,authenticated,chatbot_mobile;
ALTER TABLE stage6_chatbot_fixture.completed_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE stage6_chatbot_fixture.disclosure_audit ENABLE ROW LEVEL SECURITY;

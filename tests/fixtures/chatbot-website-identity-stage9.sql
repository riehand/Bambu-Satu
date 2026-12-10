-- LOCAL SYNTHETIC ONLY. Guard bodies copied from hosted gateway with synthetic audience/key.
BEGIN;
DO $$ BEGIN IF to_regclass('pg_temp.wb_chatbot_local_fixture') IS NULL THEN RAISE EXCEPTION 'LOCAL_FIXTURE_REQUIRED'; END IF; END $$;
CREATE ROLE wb_identity_guard_local NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA wb_crypto;
REVOKE ALL ON SCHEMA wb_crypto FROM PUBLIC;
CREATE FUNCTION wb_crypto.hmac(bytea,bytea,text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS 'SELECT extensions.hmac($1,$2,$3)';
REVOKE ALL ON FUNCTION wb_crypto.hmac(bytea,bytea,text) FROM PUBLIC;
CREATE SCHEMA wb_guard AUTHORIZATION wb_identity_guard_local;
REVOKE ALL ON SCHEMA wb_guard FROM PUBLIC;
GRANT USAGE ON SCHEMA wb_guard TO website_runtime;
GRANT USAGE ON SCHEMA public,wb_crypto,extensions TO wb_identity_guard_local;
GRANT EXECUTE ON FUNCTION wb_crypto.hmac(bytea,bytea,text),extensions.hmac(bytea,bytea,text) TO wb_identity_guard_local;
CREATE TABLE wb_guard.signing_key(id boolean PRIMARY KEY CHECK(id),secret bytea NOT NULL);
ALTER TABLE wb_guard.signing_key OWNER TO wb_identity_guard_local;
REVOKE ALL ON wb_guard.signing_key FROM PUBLIC,website_runtime,chatbot_app;
CREATE FUNCTION wb_guard.subject() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,wb_guard AS $$
DECLARE payload text:=current_setting('wellbeing.claim',true); mac text:=current_setting('wellbeing.mac',true);
  claim jsonb; actual bytea; supplied bytea; secret_value bytea; diff integer:=0; i integer; epoch_now bigint;
BEGIN
  IF session_user<>'website_runtime' OR payload IS NULL OR length(payload)>2048
    OR mac IS NULL OR mac !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid database identity' USING ERRCODE='42501'; END IF;
  SELECT secret INTO secret_value FROM wb_guard.signing_key WHERE id;
  actual:=wb_crypto.hmac(convert_to(payload,'UTF8'),secret_value,'sha256'); supplied:=decode(mac,'hex');
  FOR i IN 0..31 LOOP diff:=diff | (get_byte(actual,i) # get_byte(supplied,i)); END LOOP;
  IF diff<>0 THEN RAISE EXCEPTION 'Invalid database identity' USING ERRCODE='42501'; END IF;
  claim:=payload::jsonb; epoch_now:=floor(extract(epoch FROM clock_timestamp()))::bigint;
  IF claim->>'aud' IS DISTINCT FROM 'wellbeing-website-local-stage9-v1'
    OR claim->>'pid' IS DISTINCT FROM pg_backend_pid()::text
    OR claim->>'tx' IS DISTINCT FROM pg_current_xact_id()::text
    OR NOT (claim ?& ARRAY['sub','iat','exp','purpose'])
    OR claim->>'sub' IS NULL OR claim->>'iat' IS NULL
    OR claim->>'exp' IS NULL OR claim->>'purpose' IS NULL
    OR (claim->>'iat')::bigint>epoch_now OR (claim->>'exp')::bigint<=epoch_now
    OR (claim->>'exp')::bigint-(claim->>'iat')::bigint NOT BETWEEN 1 AND 60
    OR claim->>'purpose' NOT IN ('interactive','report-finalize') THEN
    RAISE EXCEPTION 'Invalid database identity' USING ERRCODE='42501';
  END IF;
  RETURN (claim->>'sub')::uuid;
EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Invalid database identity' USING ERRCODE='42501';
END $$;
CREATE FUNCTION wb_guard.actor_role() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,wb_guard
AS $$ SELECT role::text FROM public.users WHERE id=wb_guard.subject() AND is_active $$;
CREATE FUNCTION wb_guard.purpose() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,wb_guard AS $$
BEGIN PERFORM wb_guard.subject(); RETURN current_setting('wellbeing.claim')::jsonb->>'purpose'; END $$;
ALTER FUNCTION wb_guard.subject() OWNER TO wb_identity_guard_local;
ALTER FUNCTION wb_guard.actor_role() OWNER TO wb_identity_guard_local;
ALTER FUNCTION wb_guard.purpose() OWNER TO wb_identity_guard_local;
REVOKE ALL ON FUNCTION wb_guard.subject(),wb_guard.actor_role(),wb_guard.purpose() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_guard.subject(),wb_guard.actor_role(),wb_guard.purpose() TO website_runtime;
GRANT SELECT(id,role,is_active) ON public.users TO wb_identity_guard_local;
CREATE POLICY local_website_own_identity ON public.users FOR SELECT TO wb_identity_guard_local USING(id=wb_guard.subject());
COMMIT;

-- PREPARED ONLY. NOT AUTHORIZED FOR EXECUTION until the owner approves this specific account.
-- Assigns PSYCHOLOGIST to ONE new, self-activated account. Never run from app startup or migrations.
-- psql variables come from the private operator input (never committed):
--   approved_project_ref  expected Supabase project ref
--   auth_user_id          UUID of the account, read from Auth (Dashboard > Authentication > Users)
--   expected_email        the psychologist's email address, as confirmed by them
--   expected_full_name    display name exactly as stored by the signup trigger
-- Preconditions (docs/PSYCHOLOGIST-ONBOARDING.md):
--   * the account was created through Supabase Auth (invitation or registration), which
--     ran the existing signup trigger and created a PARTICIPANT profile;
--   * the psychologist proved email ownership and set their own password (signed in once);
--   * the owner confirmed identity and authorization for this exact UUID and email.
-- Run read-only first: replace COMMIT with ROLLBACK for a dry run.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL statement_timeout='10s';
SET LOCAL lock_timeout='3s';
SELECT set_config('wellbeing.provision_target', :'approved_project_ref', true);
SELECT set_config('wellbeing.provision_id', :'auth_user_id', true);
SELECT set_config('wellbeing.provision_email', :'expected_email', true);
SELECT set_config('wellbeing.provision_name', :'expected_full_name', true);
DO $provision$
DECLARE
 target uuid := current_setting('wellbeing.provision_id')::uuid;
 v_email text := lower(btrim(current_setting('wellbeing.provision_email')));
 identities int;
BEGIN
 IF current_setting('wellbeing.provision_target') <> 'bofoowyzlnfhwcstlmgp' THEN
  RAISE EXCEPTION 'Wrong approved project';
 END IF;
 -- Check the real connection target separately before executing this file.
 SELECT count(*) INTO identities FROM auth.users WHERE lower(email)=v_email;
 IF identities <> 1 THEN RAISE EXCEPTION 'Exactly one Auth identity with this email is required'; END IF;
 PERFORM 1 FROM auth.users WHERE id=target AND lower(email)=v_email
  AND email_confirmed_at IS NOT NULL      -- email ownership proven
  AND last_sign_in_at IS NOT NULL         -- psychologist activated the account themselves
  AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until < now())
  FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Confirmed, self-activated Auth identity required'; END IF;
 PERFORM 1 FROM public.users WHERE id=target AND role='PARTICIPANT' AND is_active
  AND lower(email)=v_email AND full_name=current_setting('wellbeing.provision_name') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact new PARTICIPANT profile required; never repurpose an existing account'; END IF;
 IF EXISTS(SELECT 1 FROM public.assessment_sessions WHERE participant_id=target)
  OR EXISTS(SELECT 1 FROM public.appointments WHERE participant_id=target OR psychologist_id=target)
  OR EXISTS(SELECT 1 FROM public.consents WHERE participant_id=target OR target_user_id=target)
  OR EXISTS(SELECT 1 FROM public.psychologist_profiles WHERE user_id=target)
  OR EXISTS(SELECT 1 FROM public.psychologist_availability WHERE psychologist_id=target) THEN
  RAISE EXCEPTION 'Account already holds participant or professional data; stop and report to the owner';
 END IF;
 UPDATE public.users SET role='PSYCHOLOGIST',updated_at=clock_timestamp() WHERE id=target;
 RAISE NOTICE 'PSYCHOLOGIST assigned to %', target;
END $provision$;
COMMIT;
-- Not changed here: Auth passwords, claims or metadata, RLS, gateways, schema, profile text,
-- availability. The psychologist reviews and saves the prepared profile text in
-- /psychologist/profile and opens their own availability; until then nobody can book them.

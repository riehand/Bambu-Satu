-- READ-ONLY preflight and post-check for deactivating ONE psychologist account
-- through the Super Admin console (Users > change status). This file never mutates data.
-- psql variables (private operator input): auth_user_id, expected_email, expected_full_name
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout='10s';
-- 1. Exact identity: must return exactly one row, role PSYCHOLOGIST.
SELECT u.id, u.role, u.is_active, u.full_name = :'expected_full_name' AS name_matches,
       lower(u.email) = lower(:'expected_email') AS profile_email_matches,
       lower(a.email) = lower(:'expected_email') AS auth_email_matches,
       a.email_confirmed_at IS NOT NULL AS auth_confirmed
FROM public.users u JOIN auth.users a ON a.id = u.id
WHERE u.id = :'auth_user_id'::uuid;
-- 2. Work that blocks deactivation (same conditions as ACCOUNT_HAS_ACTIVE_WORK). All must be 0.
SELECT
 (SELECT count(*) FROM public.appointments WHERE psychologist_id = :'auth_user_id'::uuid
    AND status IN ('PENDING','CONFIRMED','IN_PROGRESS')) AS active_appointments,
 (SELECT count(*) FROM public.consultation_sessions c JOIN public.appointments a ON a.id = c.appointment_id
    WHERE a.psychologist_id = :'auth_user_id'::uuid AND c.status NOT IN ('COMPLETED','CLOSED','NO_SHOW')) AS open_consultations,
 (SELECT count(*) FROM public.assessment_sessions WHERE participant_id = :'auth_user_id'::uuid
    AND status = 'IN_PROGRESS') AS in_progress_assessments;
-- 3. Records that are preserved (counts only, for the before/after comparison).
SELECT
 (SELECT count(*) FROM public.appointments WHERE psychologist_id = :'auth_user_id'::uuid) AS appointments,
 (SELECT count(*) FROM public.consents WHERE target_user_id = :'auth_user_id'::uuid) AS consents_received,
 (SELECT count(*) FROM public.psychologist_availability WHERE psychologist_id = :'auth_user_id'::uuid) AS availability_rows,
 (SELECT count(*) FROM public.psychologist_profiles WHERE user_id = :'auth_user_id'::uuid) AS profiles;
ROLLBACK;

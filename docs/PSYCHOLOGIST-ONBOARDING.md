# Psychologist onboarding, password management and test-account deactivation

Status: **prepared, not executed.** No hosted account, role, profile, Auth setting or email
has been created or changed. Every production step below needs the owner's explicit approval
for that specific account. Real names, email addresses and UUIDs live only in the private
operator input (`.tmp/psychologist-onboarding/operator-inputs.private.json`, git- and
Vercel-ignored), never in this repository.

## 1. Password management (implemented)

`/participant/account`, `/psychologist/account` and `/admin/account` let every role change
their own password (`POST /api/account/password`):

- same-origin check, JSON only, 2 KB body limit, active verified profile required;
- current password re-verified by Supabase Auth on a separate memory-only client, which must
  resolve to the same user id; that throwaway session is revoked immediately;
- `auth.updateUser({ password, current_password })` with the user's own cookie session
  (publishable key; no service-role key in the website);
- new password: at least 12 characters, lower and upper case, number, symbol, at most 72 bytes
  (bcrypt limit); must differ from the current one. Supabase's own password policy still applies;
- other sessions are revoked (`signOut({ scope: "others" })`); this device stays signed in;
- passwords are never logged, stored in application tables or returned.

If the project enables "secure password change" and the session is older than Supabase's
reauthentication window, the API answers `REAUTHENTICATION_REQUIRED` and the form asks the user
to sign in again.

## 2. Recommended onboarding: administrator invitation, psychologist sets their own password

The owner creates both accounts centrally, but no shared or temporary password exists: each
psychologist proves email ownership by opening the invitation and chooses their own password.
Because the administrator never knows a password, no "must change password" state is needed.

1. **Invite (owner's machine only).** `auth.admin.inviteUserByEmail(email, { data: { full_name,
   institutional_id, phone_number, user_type }, redirectTo: SITE_URL + "/auth/confirm" })`, run
   with the service-role key in a local shell, never in the website or repository. First check
   Authentication > Users: if the email already exists, stop; never overwrite or reuse it.
   The existing signup trigger runs and creates a **PARTICIPANT** profile (behaviour preserved).
2. **Accept.** The psychologist opens the link (email ownership proven) and sets their own
   password, then signs in.
3. **Confirm.** The owner confirms identity and authorization for the exact UUID and email.
4. **Assign the role.** The operator runs `deployment/hosted/provision-psychologist.sql`
   (dry run with ROLLBACK first). It refuses unless the Auth identity is unique, confirmed and
   has signed in, and the profile is a fresh PARTICIPANT with no assessment, appointment,
   consent or professional data.
5. **Review and open.** The psychologist reviews and saves the prepared profile text in
   `/psychologist/profile`, then opens availability themselves. They are listed in the directory
   from step 4 (name only until the profile is saved) but cannot be booked until they open
   availability. Afterwards they manage their password under Akun & keamanan.

### 2a. What the invitation path still needs (approval required, not implemented)

- Supabase "Invite user" email template pointing at
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` (hosted Auth setting).
- `/auth/confirm`: a `type=invite` branch (`verifyOtp`), which today accepts only `type=email`.
- A set-password step for that freshly verified invite session. It cannot ask for a current
  password, so the server must accept it only for an invite session that has never set a
  password, verified from the signed session claims (`amr`), and must be checked against a
  local Supabase instance before use.
- The Dashboard's "Invite user" button sends no metadata, so the trigger would reject it;
  use the admin API call above.

Fallback that needs no code: the psychologist registers once at `/auth/register` with their own
email and password, then steps 3 to 5 apply. The owner asked not to require this, so use it
only if the owner agrees.

### 2b. Mandatory signup fields

The signup trigger rejects any new Auth user without valid `full_name`, `institutional_id`
(`^[A-Za-z0-9.-]{5,40}$`, unique), `phone_number` (`^\+?[0-9 ()-]{9,25}$`) and `user_type`
(`STUDENT` or `LECTURER`). These come from the psychologist or the owner; they are not invented.
`phone_number` is stored in `public.users` and is not shown in the directory.

## 3. Temporary passwords with mandatory replacement (proposal only, needs approval)

A client-side redirect cannot enforce replacement. A trusted mechanism needs a database
migration, so it is **not implemented**:

- table `wb_guard.password_onboarding(user_id uuid primary key references auth.users,
  required_since timestamptz)`, written only by the operator;
- `AFTER UPDATE OF encrypted_password ON auth.users` trigger (SECURITY DEFINER) that deletes the
  row, so only a real password change clears it;
- `getCurrentProfile` (and the hosted gateway projection) returns `passwordChangeRequired`;
  `requirePageRole`/`requireApiRole` redirect pages to the account page and reject every API
  except `/api/account/password` and logout with 403 `PASSWORD_CHANGE_REQUIRED`;
- hosted gateway grants and RLS for the new read, plus tests.

Creating an account with a temporary password also needs either an auto-confirmed Auth user
(which skips email-ownership verification and is therefore not acceptable) or a confirmation
email afterwards. The invitation in section 2 avoids both problems.
The shared password `12345678` must never be used; it also fails the new password rules.

## 4. Deactivating the test psychologist ("Psikolog Uji - Nonklinis")

The account was created for acceptance testing (`BLOCKER-CLOSURE-APPROVAL.md`). Its UUID is not
recorded in the repository and must be read and confirmed before any change.

1. Super Admin console > Users, filter role PSYCHOLOGIST; open the test account; copy its UUID.
2. Operator runs `deployment/hosted/verify-psychologist-deactivation.sql` (read-only) with that
   UUID, the expected email and the name. Identity must match exactly; blocking-work counts
   must be 0. Record the preserved-record counts.
3. If any blocking count is above 0, stop and report it. The gateway would refuse with
   `ACCOUNT_HAS_ACTIVE_WORK`; do not cancel or edit appointments to get around it.
4. With owner approval: console > Users > that account > Deactivate, reason e.g.
   "Akun uji dinonaktifkan; layanan diganti psikolog terverifikasi". This uses the existing
   `account-status` gateway: optimistic check, active-work guard, audit event
   `ACCOUNT_STATUS_CHANGED`.
5. Rerun step 2: `is_active` false; preserved-record counts unchanged.

Effect of `is_active = false` (existing behaviour): hidden from the participant directory and
profile pages, booking refused, login refused (`ACCOUNT_INACTIVE`) and every page/API rejects
existing sessions. Assessments, reports, appointments, consultations, consents and audit logs
are untouched. The Auth identity is not deleted.

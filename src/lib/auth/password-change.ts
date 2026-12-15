import "server-only";
import { createClient as createAuthClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { isSessionRejection } from "./verification";

export type PasswordChangeFailure =
  | "AUTH_REQUIRED" | "CURRENT_PASSWORD_INVALID" | "SAME_PASSWORD" | "WEAK_PASSWORD"
  | "REAUTHENTICATION_REQUIRED" | "RATE_LIMITED" | "AUTH_UNAVAILABLE";
export class PasswordChangeError extends Error {
  constructor(readonly code: PasswordChangeFailure) { super(code); }
}
type AuthFailure = { code?: unknown; status?: unknown; name?: unknown };
function failure(error: AuthFailure, fallback: PasswordChangeFailure = "AUTH_UNAVAILABLE"): PasswordChangeError {
  if (isSessionRejection(error)) return new PasswordChangeError("AUTH_REQUIRED");
  if (error.status === 429 || error.code === "over_request_rate_limit") return new PasswordChangeError("RATE_LIMITED");
  if (error.code === "same_password") return new PasswordChangeError("SAME_PASSWORD");
  if (error.code === "weak_password") return new PasswordChangeError("WEAK_PASSWORD");
  if (error.code === "reauthentication_needed" || error.code === "reauth_nonce_missing" || error.code === "reauthentication_not_valid"
    || error.code === "current_password_required" || error.code === "current_password_mismatch") return new PasswordChangeError("REAUTHENTICATION_REQUIRED");
  return new PasswordChangeError(fallback);
}

/**
 * Changes the signed-in user's own password through Supabase Auth only.
 * 1. Reauthenticates: the current password is checked by Supabase Auth on a
 *    separate, memory-only client (no cookies), and must resolve to the same user.
 *    That throwaway session is revoked immediately.
 * 2. Updates the password with the user's own cookie session (publishable key,
 *    never a service-role key). current_password is also sent, so projects with
 *    "require current password" enabled enforce it inside Supabase Auth as well.
 * 3. Revokes the user's other sessions; this device stays signed in.
 * Passwords are never logged, stored, hashed or returned by the application.
 */
export async function changeOwnPassword(input: { userId: string; email: string; currentPassword: string; newPassword: string }) {
  const { url, key } = getSupabaseConfig();
  const verifier = createAuthClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const check = await verifier.auth.signInWithPassword({ email: input.email, password: input.currentPassword });
  if (check.error) {
    if (check.error.code === "invalid_credentials" || check.error.status === 400) throw new PasswordChangeError("CURRENT_PASSWORD_INVALID");
    throw failure(check.error);
  }
  const verifiedId = check.data.user?.id;
  // Revoke the verification session only (scope "local" = this throwaway session).
  await verifier.auth.signOut({ scope: "local" }).catch(() => undefined);
  if (verifiedId !== input.userId) throw new PasswordChangeError("AUTH_REQUIRED");

  const supabase = await createClient();
  const update = await supabase.auth.updateUser({ password: input.newPassword, current_password: input.currentPassword });
  if (update.error) throw failure(update.error);
  if (update.data.user?.id !== input.userId) throw new PasswordChangeError("AUTH_REQUIRED");
  // Supabase Auth already ends other sessions on a password change; this makes it explicit.
  const others = await supabase.auth.signOut({ scope: "others" }).catch(error => ({ error }));
  return { otherSessionsRevoked: !others.error };
}

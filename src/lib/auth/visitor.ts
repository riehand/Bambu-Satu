import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { reportFailure } from "@/lib/diagnostics";
import { AuthError, getCurrentProfile } from "./session";
import type { AppRole } from "./roles";

export type VisitorBackTarget = "home" | "participant" | "psychologistDashboard" | "adminDashboard";
const dashboardTargets = {
  PARTICIPANT: "participant",
  PSYCHOLOGIST: "psychologistDashboard",
  SUPERADMIN: "adminDashboard",
} as const satisfies Record<AppRole, VisitorBackTarget>;
// @supabase/ssr session cookie, optionally chunked (".0", ".1", ...).
const SESSION_COOKIE = /^sb-[A-Za-z0-9_-]+-auth-token(\.\d+)?$/;

/**
 * Back destination for public pages (help, privacy). The role comes from the
 * verified Auth identity and database profile, never from the client.
 * - no session cookie, or Auth rejects the session/profile: the landing page;
 * - verified profile: that role's dashboard;
 * - session present but verification temporarily unavailable: the participant
 *   dashboard entry, whose requirePageRole re-routes every role to its own
 *   dashboard once verification succeeds. A transient failure is never treated
 *   as a logout and never clears cookies.
 */
export async function visitorBackTarget(): Promise<VisitorBackTarget> {
  await connection();
  const store = await cookies();
  if (!store.getAll().some(cookie => SESSION_COOKIE.test(cookie.name))) return "home";
  try {
    return dashboardTargets[(await getCurrentProfile()).role];
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof AuthError) return "home";
    reportFailure("PAGE_PROFILE", error);
    return "participant";
  }
}

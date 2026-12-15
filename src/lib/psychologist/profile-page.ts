import { unstable_rethrow } from "next/navigation";
import { requirePageRole, withApplicationDatabase } from "@/lib/auth/session";
import { getPsychologistProfile } from "@/lib/psychologist/service";

/**
 * Loader for /psychologist/profile. The profile owner is always the verified
 * session profile: there is no route or query parameter naming a psychologist.
 * Wrong roles are redirected by requirePageRole; a temporary data failure is
 * reported as `unavailable` so the page never shows an empty editor that could
 * overwrite an existing profile.
 */
export async function loadOwnPsychologistProfile() {
  const account = await requirePageRole("PSYCHOLOGIST");
  try {
    const profile = await withApplicationDatabase(() => getPsychologistProfile(account.id));
    return { fullName: account.fullName, profile: profile ?? null, unavailable: false as const };
  } catch (error) {
    unstable_rethrow(error);
    return { fullName: account.fullName, profile: null, unavailable: true as const };
  }
}

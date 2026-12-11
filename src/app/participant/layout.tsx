import { unstable_rethrow } from "next/navigation";
import { RequestRecovery } from "@/components/participant/request-recovery";
import { requirePageRole } from "@/lib/auth/session";
import { ParticipantShell } from "@/components/participant/shell";
import "./participant.css";
import { Suspense } from "react";
import Loading from "./loading";
async function AuthenticatedParticipantLayout({ children }: { children: React.ReactNode }) {
  let profile;
  try { profile = await requirePageRole("PARTICIPANT"); }
  catch (error) {
    unstable_rethrow(error);
    // This layout is outside its own error.tsx boundary. Never render children
    // while profile verification is unavailable, even if a child loaded earlier.
    return <main className="wb-app wb-loading"><RequestRecovery/></main>;
  }
  return <ParticipantShell fullName={profile.fullName} userType={profile.userType}>{children}</ParticipantShell>;
}
export default function ParticipantLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Loading/>}><AuthenticatedParticipantLayout>{children}</AuthenticatedParticipantLayout></Suspense>;
}

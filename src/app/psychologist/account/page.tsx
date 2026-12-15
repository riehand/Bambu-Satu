import { Suspense } from "react";
import { LoadingView } from "@/components/loading-view";
import { PsychologistAccountView } from "@/components/psychologist/account-view";
import { requirePageRole } from "@/lib/auth/session";
import "../psychologist.css";

async function PsychologistAccountContent() {
  const profile = await requirePageRole("PSYCHOLOGIST");
  return <PsychologistAccountView fullName={profile.fullName}/>;
}

export default function PsychologistAccountPage() {
  return <Suspense fallback={<LoadingView/>}><PsychologistAccountContent/></Suspense>;
}

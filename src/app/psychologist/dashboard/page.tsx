import { Suspense } from "react";
import { LoadingView } from "@/components/loading-view";
import { requirePageRole } from "@/lib/auth/session";
import { PsychologistDashboardView } from "@/components/psychologist/dashboard-view";
import { jakartaDate } from "@/lib/psychologist/availability-config";
import "../psychologist.css";

// Operational summary only; the profile editor moved to /psychologist/profile (Phase 9 Sprint 3).
async function PsychologistDashboardContent() {
  const profile = await requirePageRole("PSYCHOLOGIST");
  return <PsychologistDashboardView fullName={profile.fullName} today={jakartaDate()}/>;
}

export default function PsychologistDashboard() { return <Suspense fallback={<LoadingView/>}><PsychologistDashboardContent/></Suspense>; }

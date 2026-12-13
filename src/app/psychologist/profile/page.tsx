import { Suspense } from "react";
import { PsychologistProfileView } from "@/components/psychologist/profile-view";
import { loadOwnPsychologistProfile } from "@/lib/psychologist/profile-page";
import "../psychologist.css";

// Dedicated professional profile page. Owner = verified session profile only.
async function PsychologistProfileContent() {
  const { fullName, profile, unavailable } = await loadOwnPsychologistProfile();
  return <PsychologistProfileView fullName={fullName} profile={profile} unavailable={unavailable}/>;
}

export default function PsychologistProfilePage() {
  return <Suspense fallback={<p role="status">Memuat profil...</p>}><PsychologistProfileContent/></Suspense>;
}

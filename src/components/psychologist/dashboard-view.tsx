import Link from "next/link";
import { BackLink } from "@/components/back-navigation";
import { ConsultationDashboard } from "@/components/consultations/dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { PsychologistAppointmentList } from "./appointment-list";
import { PsychologistAvailabilityEditor } from "./availability-editor";

/** Operational summary. The professional profile editor lives only on /psychologist/profile. */
export function PsychologistDashboardView({ fullName, today }: { fullName: string; today: string }) {
  return <WorkspaceShell fullName={fullName} current="overview">
    <div id="overview" className="ph-heading"><h1>Selamat datang, {fullName}.</h1><p>Kelola janji, konsultasi, dan jadwal ketersediaan Anda.</p></div>
    <div className="ph-notice"><strong>Profil profesional</strong>Informasi yang dilihat peserta di direktori dikelola di halaman tersendiri. <Link href="/psychologist/profile">Buka Profil saya</Link></div>
    <ConsultationDashboard role="PSYCHOLOGIST"/>
    <section id="appointments"><BackLink target="psychologist"/><PsychologistAppointmentList/></section>
    <section id="availability"><BackLink target="psychologist"/><PsychologistAvailabilityEditor today={today}/></section>
  </WorkspaceShell>;
}

"use client";
import Link from "next/link";
import { BackLink } from "@/components/back-navigation";
import { ConsultationDashboard } from "@/components/consultations/dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { useI18n } from "@/components/preferences/preference-provider";
import { PsychologistAppointmentList } from "./appointment-list";
import { PsychologistAvailabilityEditor } from "./availability-editor";

/** Operational summary. The professional profile editor lives only on /psychologist/profile. */
export function PsychologistDashboardView({ fullName, today }: { fullName: string; today: string }) {
  const d = useI18n().t.psychologist.dashboard;
  return <WorkspaceShell fullName={fullName} current="overview">
    <div id="overview" className="ph-heading"><h1>{d.title(fullName)}</h1><p>{d.lead}</p></div>
    <div className="ph-notice"><strong>{d.profileTitle}</strong>{d.profileText} <Link href="/psychologist/profile">{d.profileLink}</Link></div>
    <ConsultationDashboard role="PSYCHOLOGIST"/>
    <section id="appointments"><BackLink target="psychologist"/><PsychologistAppointmentList/></section>
    <section id="availability"><BackLink target="psychologist"/><PsychologistAvailabilityEditor today={today}/></section>
  </WorkspaceShell>;
}
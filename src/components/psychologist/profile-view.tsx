"use client";
import { BackLink } from "@/components/back-navigation";
import { ServiceUnavailable } from "@/components/service-unavailable";
import { WorkspaceShell } from "@/components/workspace-shell";
import { useI18n } from "@/components/preferences/preference-provider";
import { PsychologistProfileEditor } from "./profile-editor";

type Profile = Parameters<typeof PsychologistProfileEditor>[0]["initialProfile"];

/** Body of /psychologist/profile. Account details shown are limited to the display name. */
export function PsychologistProfileView({ fullName, profile, unavailable }: { fullName: string; profile: Profile; unavailable: boolean }) {
  const p = useI18n().t.psychologist.profilePage;
  return <WorkspaceShell fullName={fullName} current="profile">
    <BackLink target="psychologist"/>
    <div className="ph-heading"><h1>{p.title}</h1><p>{p.lead}</p></div>
    <div className="ph-notice"><strong>{p.whoTitle}</strong>{p.who}</div>
    <section className="ph-card ph-account" aria-labelledby="account-heading">
      <h2 id="account-heading">{p.account}</h2>
      <dl><div><dt>{p.displayName}</dt><dd>{fullName}</dd></div><div><dt>{p.role}</dt><dd>{p.roleValue}</dd></div></dl>
      <p>{p.accountNote}</p>
    </section>
    {unavailable
      ? <ServiceUnavailable title={p.unavailableTitle} message={p.unavailable}/>
      : <PsychologistProfileEditor initialProfile={profile}/>}
  </WorkspaceShell>;
}
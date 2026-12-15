"use client";
import { BackLink } from "@/components/back-navigation";
import { WorkspaceShell } from "@/components/workspace-shell";
import { AccountSettings } from "@/components/account/password-change-form";

export function PsychologistAccountView({ fullName }: { fullName: string }) {
  return <WorkspaceShell fullName={fullName} current="account"><AccountSettings back={<BackLink target="psychologistDashboard"/>}/></WorkspaceShell>;
}

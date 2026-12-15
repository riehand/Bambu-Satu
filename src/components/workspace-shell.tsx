"use client";
import Link from "next/link";
import { Brand } from "@/components/participant/icons";
import { LogoutButton } from "@/components/logout-button";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";
import "@/app/participant/participant.css";
import "./workspace-shell.css";

// Links are full routes (not bare "#anchors") so they work from every
// psychologist page. Labels come from the psychologist catalog by key.
export const PSYCHOLOGIST_NAV = [
  { key: "overview", href: "/psychologist/dashboard#overview" },
  { key: "appointments", href: "/psychologist/dashboard#appointments" },
  { key: "availability", href: "/psychologist/dashboard#availability" },
  { key: "profile", href: "/psychologist/profile" },
  { key: "account", href: "/psychologist/account" },
  { key: "help", href: "/help" },
] as const;
export type PsychologistPage = "overview" | "profile" | "account";

export function WorkspaceShell({ fullName, current = "overview", children }: { fullName: string; current?: PsychologistPage; children: React.ReactNode }) {
  const { t } = useI18n();
  const s = t.psychologist.shell;
  return <div className="wb-app professional-shell"><a href="#professional-main" className="wb-skip">{t.common.skipToContent}</a>
    <aside className="professional-nav"><Link href="/psychologist/dashboard"><Brand/></Link><p className="wb-nav-label">{s.section}</p>
      <nav aria-label={s.navLabel}>{PSYCHOLOGIST_NAV.map(item =>
        <Link key={item.key} href={item.href} aria-current={item.key === current ? "page" : undefined}>{s.nav[item.key]}</Link>)}</nav>
      <LogoutButton/></aside>
    <div className="professional-body"><header className="wb-header"><p>{s.breadcrumbRoot} / {s.breadcrumbs[current]}</p><div className="wb-header-end"><PreferenceControls/><div className="wb-profile"><strong>{fullName}</strong><small>{s.role}</small></div></div></header>
      <main id="professional-main" className="ph-main">{children}</main></div></div>;
}
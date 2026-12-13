import Link from "next/link";
import { Brand } from "@/components/participant/icons";
import { LogoutButton } from "@/components/logout-button";
import "@/app/participant/participant.css";
import "./workspace-shell.css";

// Navigation copy kept together for the Sprint 4 i18n pass. Links are full
// routes (not bare "#anchors") so they work from every psychologist page.
export const PSYCHOLOGIST_NAV = [
  { key: "overview", href: "/psychologist/dashboard#overview", label: "Ringkasan" },
  { key: "appointments", href: "/psychologist/dashboard#appointments", label: "Janji & laporan bersama" },
  { key: "availability", href: "/psychologist/dashboard#availability", label: "Ketersediaan" },
  { key: "profile", href: "/psychologist/profile", label: "Profil saya" },
  { key: "help", href: "/help", label: "Bantuan" },
] as const;
export type PsychologistPage = "overview" | "profile";
const breadcrumbs: Record<PsychologistPage, string> = { overview: "Dashboard", profile: "Profil saya" };

export function WorkspaceShell({ fullName, current = "overview", children }: { fullName: string; current?: PsychologistPage; children: React.ReactNode }) {
  return <div className="wb-app professional-shell"><a href="#professional-main" className="wb-skip">Lewati ke konten</a>
    <aside className="professional-nav"><Link href="/psychologist/dashboard"><Brand/></Link><p className="wb-nav-label">RUANG PSIKOLOG</p>
      <nav aria-label="Navigasi psikolog">{PSYCHOLOGIST_NAV.map(item =>
        <Link key={item.key} href={item.href} aria-current={item.key === current ? "page" : undefined}>{item.label}</Link>)}</nav>
      <LogoutButton/></aside>
    <div className="professional-body"><header className="wb-header"><p>Ruang psikolog / {breadcrumbs[current]}</p><div className="wb-profile"><strong>{fullName}</strong><small>Psikolog</small></div></header>
      <main id="professional-main" className="ph-main">{children}</main></div></div>;
}

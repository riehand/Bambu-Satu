"use client";
import { BackLink } from "@/components/back-navigation";
import Image from "next/image";
import Link from "next/link";
import { Brand, Icon } from "@/components/participant/icons";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";

export function AuthShell({ children, registration = false }: { children: React.ReactNode; registration?: boolean }) {
  const { t } = useI18n();
  const s = t.auth.shell;
  const [first, second] = registration ? s.registerTitle : s.loginTitle;
  return <main className="auth-shell">
    <aside className="auth-story"><Link href="/" aria-label={t.common.homeLabel}><Brand/></Link>
      <p className="auth-eyebrow">{s.eyebrow}</p>
      <h2>{first}<br/>{second}</h2>
      <p>{s.lead}</p>
      {registration ? <><ul>{s.benefits.map(text => <li key={text}><Icon name="shield"/>{text}</li>)}</ul><div className="auth-note">{s.identityNote}</div></> : <Image loading="eager" src="/images/wellbeing-space.svg" alt={s.artAlt} width={800} height={700} className="auth-art"/>}
      <small>{t.common.audience}</small>
    </aside>
    <section className="auth-content"><div className="auth-toolbar"><BackLink target={registration ? "login" : "home"}/><PreferenceControls/></div>{children}<footer className="auth-footer"><Link href="/privacy">{s.privacy}</Link><span> · </span><Link href="/help">{t.common.help}</Link></footer></section>
  </main>;
}

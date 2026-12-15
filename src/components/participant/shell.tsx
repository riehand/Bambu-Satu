"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";
import { Brand } from "./icons";

export function ParticipantShell({ fullName, userType, children }: { fullName: string; userType: string | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const c = t.participant.shell;
  const [open, setOpen] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const menuButton = menu.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebar.current?.querySelector<HTMLElement>("a,button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
      if (event.key === "Tab") {
        const items = sidebar.current?.querySelectorAll<HTMLElement>("a[href],button:not(:disabled)");
        if (!items?.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    const media = window.matchMedia("(min-width: 801px)");
    const onResize = () => { if (media.matches) setOpen(false); };
    media.addEventListener("change", onResize);
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKey); media.removeEventListener("change", onResize); menuButton?.focus(); };
  }, [open]);
  // Navigation is keyed by route, so the active item does not depend on the interface language.
  const links = [{ href: "/participant/dashboard", key: "dashboard" }, { href: "/participant/assessment", key: "assessment" }, { href: "/participant/history", key: "history" }, { href: "/participant/psychologists", key: "psychologists" }, { href: "/participant/appointments", key: "appointments" }, { href: "/participant/privacy", key: "privacy" }, { href: "/participant/account", key: "account" }] as const;
  const active = pathname.endsWith("/results") ? "history" : links.find(l => pathname.startsWith(l.href))?.key ?? "dashboard";
  const focused = /^\/participant\/assessment\/[^/]+$/.test(pathname);
  if (focused) return <div className="wb-app">{children}</div>;
  return <div className="wb-app wb-shell">
    <a className="wb-skip" href="#main-content">{t.common.skipToContent}</a>
    <aside ref={sidebar} className={`wb-sidebar ${open ? "is-open" : ""}`} aria-label={c.navLabel}>
      <button className="wb-menu wb-button secondary" onClick={() => setOpen(false)} aria-label={c.closeMenu}>{c.close} ×</button>
      <Link href="/participant/dashboard" onClick={() => setOpen(false)}><Brand /></Link>
      <p className="wb-nav-label">{c.section}</p>
      <nav>{links.map(link => <Link key={link.href} href={link.href} aria-current={active === link.key ? "page" : undefined} onClick={() => setOpen(false)}>{c.nav[link.key]}</Link>)}
        <Link href="/participant/privacy#ai" onClick={() => setOpen(false)}>{c.ai}<small>{c.aiStatus}</small></Link><Link href="/help" onClick={() => setOpen(false)}>{c.help}</Link>
      </nav>
      <p className="wb-sidebar-note">{c.note[0]}<br/><br/>{c.note[1]}<br/>{c.note[2]}</p>
      <LogoutButton />
    </aside>
    {open && <button className="wb-backdrop" aria-label={c.closeNav} onClick={() => setOpen(false)} />}
    <div className="wb-main-wrap" inert={open}>
      <header className="wb-header"><button ref={menu} className="wb-menu wb-button secondary" aria-expanded={open} aria-label={c.openNav} onClick={() => setOpen(!open)}>☰</button><p>{c.breadcrumb} <span>/</span> <strong>{c.nav[active]}</strong></p><div className="wb-header-end"><PreferenceControls/><div className="wb-profile"><strong>{fullName}</strong><small>{userType === "STUDENT" ? c.roles.STUDENT : userType === "LECTURER" ? c.roles.LECTURER : c.roles.other} · Telkom University</small></div></div></header>
      <main id="main-content" className="wb-main">{children}</main>
    </div>
  </div>;
}

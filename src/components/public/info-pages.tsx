"use client";
import Link from "next/link";
import { Brand } from "@/components/participant/icons";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";

// `back` is resolved on the server from the verified session (see VisitorBackLink):
// visitors return to the landing page, signed-in users to their own dashboard.
function PublicFrame({ back, children }: { back: React.ReactNode; children: React.ReactNode }) {
  const { t } = useI18n();
  return <div className="wb-app"><main className="wb-main wb-public-main"><div className="wb-public-top"><Link href="/" aria-label={t.common.homeLabel}><Brand/></Link><PreferenceControls/></div>{back}{children}</main></div>;
}
/** Shown with policy wording in a language other than the Indonesian reference text. */
function TranslationNotice() {
  const { t, locale } = useI18n();
  return locale === "id" ? null : <p className="wb-notice wb-translation-note" role="note">{t.public.translationNotice}</p>;
}

export function HelpView({ back }: { back: React.ReactNode }) {
  const { t } = useI18n();
  const h = t.public.help;
  return <PublicFrame back={back}>
    <div className="wb-page-heading"><h1>{h.title}</h1><p>{h.lead}</p></div>
    <TranslationNotice/>
    <section className="wb-card"><h2>{h.account.title}</h2><p>{h.account.text}</p><Link className="wb-button secondary" href="/auth/login">{h.account.action}</Link></section>
    <section className="wb-card"><h2>{h.assessment.title}</h2><p>{h.assessment.text}</p></section>
    <section className="wb-card"><h2>{h.consultation.title}</h2><p>{h.consultation.text}</p></section>
    <section id="pause" className="wb-card"><h2>{h.pause.title}</h2><p>{h.pause.text}</p></section>
    <section id="rest" className="wb-card"><h2>{h.rest.title}</h2><p>{h.rest.text}</p></section>
    <section id="conversation" className="wb-card"><h2>{h.conversation.title}</h2><p>{h.conversation.text}</p><Link href="/participant/psychologists" className="wb-button secondary">{h.conversation.action}</Link></section>
    <section id="terms" className="wb-notice"><p>{h.terms}</p></section>
    <Link className="wb-text-link" href="/privacy">{h.privacyLink} →</Link>
  </PublicFrame>;
}

export function PrivacyView({ back }: { back: React.ReactNode }) {
  const { t } = useI18n();
  const p = t.public.privacy;
  return <PublicFrame back={back}>
    <div className="wb-page-heading"><h1>{p.title}</h1><p>{p.lead}</p></div>
    <TranslationNotice/>
    <section className="wb-card"><h2>{p.private.title}</h2><p>{p.private.text}</p></section>
    <section className="wb-card"><h2>{p.consent.title}</h2><p>{p.consent.text}</p><div className="wb-actions"><Link className="wb-button" href="/participant/privacy">{p.consent.action}</Link></div></section>
    <section className="wb-card"><h2>{p.ai.title}</h2><p>{p.ai.text}</p></section>
    <section className="wb-notice"><p>{p.policy}</p></section>
    <Link className="wb-text-link" href="/help">{p.helpLink} →</Link>
  </PublicFrame>;
}
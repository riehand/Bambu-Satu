"use client";
import Link from "next/link";
import Image from "next/image";
import { Brand } from "@/components/participant/icons";
import { PreferenceControls } from "@/components/preferences/preference-controls";
import { useI18n } from "@/components/preferences/preference-provider";

const check = "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z";
const heart = "M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z";
const clipboard = "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2";
const featureIcons = ["M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2", "M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z", "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z", "M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"];
const featureLinks = ["/participant/assessment", "/participant/history", "/participant/psychologists", "/participant/privacy#ai"];
const resourceIcons = ["M14 5l7 7m0 0l-7 7m7-7H3", "M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z", "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"];
const resourceAnchors = ["pause", "rest", "conversation"];
const primary = "bg-wb-strong text-wb-on-primary font-medium rounded-full hover:bg-wb-strong-hover transition-colors";

function Svg({ d, className, width = 2 }: { d: string; className: string; width?: number }) {
  return <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={width} d={d}/></svg>;
}

export function LandingView() {
  const { t } = useI18n();
  const p = t.public;
  return (
    <div className="landing min-h-screen bg-wb-surface font-sans text-wb-ink selection:bg-wb-primary selection:text-wb-on-primary">
      <div className="bg-wb-mint">
        <a href="#landing-main" className="landing-skip">{t.common.skipToContent}</a><nav aria-label={p.nav.label} className="flex items-center justify-between px-8 py-6 max-w-[1400px] mx-auto">
          <Link href="/" aria-label={t.common.homeLabel}><Brand/></Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-wb-muted">
            <Link href="#how-it-works" className="hover:text-wb-ink">{p.nav.how}</Link>
            <Link href="#psychologist" className="hover:text-wb-ink">{p.nav.psychologist}</Link>
            <Link href="#privacy" className="hover:text-wb-ink">{p.nav.privacy}</Link>
            <Link href="#faqs" className="hover:text-wb-ink">{p.nav.faqs}</Link>
          </div>
          <div className="landing-actions flex items-center gap-4 flex-wrap">
            <PreferenceControls/>
            <Link href="/auth/login" className="text-sm font-medium border border-wb-border px-5 py-2.5 rounded-full hover:bg-wb-surface text-wb-ink transition-colors">{p.nav.login}</Link>
            <Link href="/auth/register" className={`text-sm px-5 py-2.5 ${primary}`}>{p.nav.register}</Link>
          </div>
        </nav></div><main id="landing-main"><div className="bg-wb-mint">

        <section className="max-w-[1400px] mx-auto px-8 pt-10 pb-24 grid lg:grid-cols-2 gap-12 items-center">
          <div className="max-w-xl">
            <p className="text-xs font-bold text-wb-green mb-4">{p.hero.eyebrow}</p>
            <h1 className="text-5xl lg:text-[4rem] font-bold text-wb-ink leading-[1.1] mb-6 tracking-tight">{p.hero.title[0]}<br/>{p.hero.title[1]}</h1>
            <p className="text-lg text-wb-muted mb-10 leading-relaxed">{p.hero.lead}</p>
            <div className="flex flex-wrap gap-4 mb-8">
              <Link href="/participant/assessment" className={`px-6 py-3.5 flex items-center gap-2 ${primary}`}>&rarr; {p.hero.start}</Link>
              <Link href="#psychologist" className="px-6 py-3.5 bg-wb-surface text-wb-ink font-medium rounded-full border border-wb-border hover:bg-wb-mint transition-colors">{p.hero.support}</Link>
            </div>
            <p className="text-xs text-wb-muted flex items-center gap-2 font-medium"><Svg d={check} className="w-4 h-4 text-wb-green"/>{p.hero.note}</p>
          </div>
          <div className="relative w-full h-[500px] rounded-[2.5rem] overflow-hidden bg-wb-pale">
            <Image width={800} height={700} preload src="/images/wellbeing-space.svg" alt={p.hero.artAlt} className="w-full h-full object-cover"/>
            <div className="absolute bottom-6 left-6 right-6 bg-wb-surface/95 backdrop-blur rounded-2xl p-5 shadow-sm flex items-start gap-4">
              <div className="text-wb-green mt-1"><Svg d={heart} className="w-6 h-6"/></div>
              <div><h3 className="font-bold text-wb-ink text-sm mb-1">{p.hero.cardTitle}</h3><p className="text-xs text-wb-muted">{p.hero.cardText}</p></div>
            </div>
          </div>
        </section>
      </div>

      <div className="max-w-[1400px] mx-auto px-8 py-12 grid md:grid-cols-3 gap-8 border-b border-wb-border">
        {p.values.map((value, i) => <div key={value.title}>
          <h3 className="font-bold text-wb-ink flex items-center gap-2 mb-1 text-sm"><Svg d={[check, clipboard, heart][i]} className="w-5 h-5 text-wb-green"/>{value.title}</h3>
          <p className="text-xs text-wb-muted pl-7">{value.text}</p>
        </div>)}
      </div>

      <section id="how-it-works" className="py-24 max-w-[1400px] mx-auto px-8">
        <p className="text-xs font-bold tracking-widest text-wb-green uppercase mb-4">{p.how.eyebrow}</p>
        <h2 className="text-4xl font-bold text-wb-ink mb-3">{p.how.title}</h2>
        <p className="text-lg text-wb-muted mb-12">{p.how.lead}</p>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-24">
          {p.how.features.map((feature, i) => <div key={feature.title} className="border border-wb-border rounded-3xl p-8 flex flex-col transition-colors bg-wb-surface">
            <Svg d={featureIcons[i]} width={1.5} className="w-6 h-6 text-wb-green mb-6"/>
            <h3 className="font-bold text-lg text-wb-ink mb-3">{feature.title}</h3>
            <p className="text-wb-muted text-sm flex-grow mb-8">{feature.text}</p>
            <Link href={featureLinks[i]} className="text-wb-green font-bold text-sm hover:underline">{p.how.featureLink} &rarr;</Link>
          </div>)}
        </div>
        <p className="text-xs font-bold tracking-widest text-wb-green uppercase mb-4">{p.how.stepsEyebrow}</p>
        <h2 className="text-4xl font-bold text-wb-ink mb-12">{p.how.stepsTitle}</h2>
        <div className="grid md:grid-cols-3 gap-12 mb-20">
          {p.how.steps.map((step, i) => <div key={step.title}>
            <div className="text-3xl font-light text-wb-green mb-3">0{i + 1}</div>
            <h3 className="text-lg font-bold text-wb-ink mb-3">{step.title}</h3>
            <p className="text-wb-muted text-sm leading-relaxed">{step.text}</p>
          </div>)}
        </div>
        <div className="bg-wb-banner rounded-3xl p-12 lg:p-16 grid lg:grid-cols-2 gap-12 items-center text-wb-banner-ink">
          <div><h2 className="text-4xl font-bold mb-4 leading-tight">{p.how.bannerTitle}</h2><p className="text-wb-banner-muted text-sm">{p.how.bannerText}</p></div>
          <div className="space-y-8">
            <div><h3 className="font-bold text-lg text-wb-banner-accent mb-1">DASS-21</h3><p className="text-xs text-wb-banner-muted mb-2">{p.how.dass.meta}</p><p className="text-sm text-wb-banner-ink">{p.how.dass.text}</p></div>
            <div><h3 className="font-bold text-lg text-wb-banner-accent mb-1">WEMWBS</h3><p className="text-xs text-wb-banner-muted mb-2">{p.how.wemwbs.meta}</p><p className="text-sm text-wb-banner-ink">{p.how.wemwbs.text}</p></div>
          </div>
        </div>
      </section>

      <section id="psychologist" className="py-24 max-w-[1400px] mx-auto px-8 border-t border-wb-border">
        <div className="grid lg:grid-cols-2 gap-16 items-center mb-24">
          <div className="rounded-[2.5rem] overflow-hidden bg-wb-pale h-[450px]"><Image width={800} height={640} src="/images/listening.svg" alt={p.care.artAlt} className="w-full h-full object-cover"/></div>
          <div>
            <p className="text-xs font-bold tracking-widest text-wb-green uppercase mb-4">{p.care.eyebrow}</p>
            <h2 className="text-4xl font-bold text-wb-ink mb-4">{p.care.title}</h2>
            <p className="text-wb-muted mb-8 text-sm leading-relaxed">{p.care.text}</p>
            <ul className="space-y-4 mb-8">{p.care.points.map(item => <li key={item} className="flex items-center gap-3 text-sm text-wb-muted"><Svg d="M5 13l4 4L19 7" className="w-4 h-4 text-wb-green"/>{item}</li>)}</ul>
            <Link href="/participant/psychologists" className={`inline-flex px-6 py-3 items-center gap-2 text-sm ${primary}`}>&rarr; {p.care.action}</Link>
            <p className="text-xs text-wb-muted mt-4">{p.care.note}</p>
          </div>
        </div>
        <div id="privacy" className="bg-wb-mint rounded-[2.5rem] p-12 lg:p-16 grid lg:grid-cols-2 gap-12 items-start">
          <div>
            <Svg width={1.5} className="w-8 h-8 text-wb-green mb-6" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/>
            <p className="text-xs font-bold tracking-widest text-wb-green uppercase mb-4">{p.trust.eyebrow}</p>
            <h2 className="text-4xl font-bold text-wb-ink mb-4">{p.trust.title}</h2>
            <p className="text-wb-muted text-sm">{p.trust.text}</p>
          </div>
          <div className="space-y-8">
            {p.trust.items.map(item => <div key={item.title}><h3 className="font-bold text-wb-ink mb-1 text-sm">{item.title}</h3><p className="text-sm text-wb-muted">{item.text}</p></div>)}
            <Link href="/privacy" className="inline-block text-wb-green font-bold text-sm hover:underline mt-2">{p.trust.link} &rarr;</Link>
          </div>
        </div>
      </section>

      <section className="py-24 max-w-[1400px] mx-auto px-8">
        <p className="text-xs font-bold tracking-widest text-wb-green uppercase mb-4">{p.resources.eyebrow}</p>
        <h2 className="text-4xl font-bold text-wb-ink mb-2">{p.resources.title}</h2>
        <p className="text-wb-muted mb-12">{p.resources.lead}</p>
        <div className="grid md:grid-cols-3 gap-6 mb-24">
          {p.resources.items.map((article, i) => <div key={article.title} className="border border-wb-border rounded-3xl p-8 flex flex-col transition-colors bg-wb-surface">
            <Svg d={resourceIcons[i]} width={1.5} className="w-6 h-6 text-wb-green mb-6"/>
            <p className="text-xs font-bold tracking-widest text-wb-muted uppercase mb-3">{p.resources.kicker}</p>
            <h3 className="font-bold text-lg text-wb-ink mb-2">{article.title}</h3>
            <p className="text-wb-muted text-sm flex-grow mb-8">{article.text}</p>
            <Link href={`/help#${resourceAnchors[i]}`} className="text-wb-green font-bold text-sm hover:underline">{p.resources.more} &rarr;</Link>
          </div>)}
        </div>
        <div id="faqs" className="grid lg:grid-cols-12 gap-12 pt-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-bold tracking-widest text-wb-green uppercase mb-4">{p.faq.eyebrow}</p>
            <h2 className="text-4xl font-bold text-wb-ink mb-4">{p.faq.title}</h2>
            <p className="text-wb-muted text-sm mb-8">{p.faq.lead}</p>
            <Link href="/help" className="text-wb-green font-bold text-sm hover:underline">{p.faq.link} &rarr;</Link>
          </div>
          <div className="lg:col-span-8 space-y-6">
            <div className="border-b border-wb-border pb-6">
              <h3 className="font-bold text-wb-ink flex justify-between items-center mb-4">{p.faq.items[0][0]} <span className="text-wb-muted" aria-hidden="true">&minus;</span></h3>
              <p className="text-wb-muted text-sm">{p.faq.items[0][1]}</p>
            </div>
            {p.faq.items.slice(1).map(([question, answer]) => <details key={question} className="border-b border-wb-border pb-6">
              <summary className="font-bold text-wb-ink cursor-pointer">{question}</summary><p className="text-wb-muted text-sm mt-4">{answer}</p>
            </details>)}
          </div>
        </div>
      </section>

      <section className="bg-wb-mint py-24 text-center px-8">
        <h2 className="text-4xl lg:text-5xl font-bold text-wb-ink mb-6 max-w-3xl mx-auto leading-tight">{p.cta.title[0]}<br/>{p.cta.title[1]}</h2>
        <p className="text-wb-muted mb-10 text-sm">{p.cta.text}</p>
        <Link href="/participant/assessment" className={`inline-flex px-8 py-3.5 items-center gap-2 ${primary}`}>&rarr; {p.cta.action}</Link>
      </section>

      </main><footer className="bg-wb-surface pt-16 pb-12 px-8 max-w-[1400px] mx-auto border-t border-wb-border">
        <div className="grid md:grid-cols-12 gap-12 mb-16">
          <div className="md:col-span-8">
            <div className="flex items-center gap-2 text-xl font-bold text-wb-ink mb-4"><Svg d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" className="w-6 h-6 text-wb-green"/>WellBeing Hub</div>
            <p className="text-xs text-wb-muted max-w-xs leading-relaxed">{p.footer.tagline}</p>
          </div>
          <div className="md:col-span-2">
            <h3 className="font-bold text-wb-ink mb-4 text-xs">{p.footer.explore}</h3>
            <ul className="space-y-3 text-xs text-wb-muted">
              <li><Link href="/participant/assessment" className="hover:text-wb-ink">{p.footer.assessment}</Link></li>
              <li><Link href="/participant/psychologists" className="hover:text-wb-ink">{p.footer.psychologists}</Link></li>
              <li><Link href="/help" className="hover:text-wb-ink">{p.footer.guide}</Link></li>
            </ul>
          </div>
          <div className="md:col-span-2">
            <h3 className="font-bold text-wb-ink mb-4 text-xs">{p.footer.privacyHelp}</h3>
            <ul className="space-y-3 text-xs text-wb-muted">
              <li><Link href="/privacy" className="hover:text-wb-ink">{p.footer.privacyPolicy}</Link></li>
              <li><Link href="/help#terms" className="hover:text-wb-ink">{p.footer.terms}</Link></li>
              <li><Link href="/help" className="hover:text-wb-ink">{p.footer.helpCenter}</Link></li>
            </ul>
          </div>
        </div>
        <div className="text-xs text-wb-muted text-center md:text-left">{p.footer.legal}</div>
      </footer>
    </div>
  );
}

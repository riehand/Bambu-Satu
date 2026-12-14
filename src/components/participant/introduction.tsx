"use client";
import { BackLink } from "@/components/back-navigation";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PROCESSING_CONSENT_TEXT } from "@/lib/assessment/consent";
import { useI18n } from "@/components/preferences/preference-provider";
import { apiErrorMessage } from "@/lib/i18n/api-error";
import { Icon } from "./icons";
import { DataError, EmergencyNote, PrivacyNote } from "./ui";
import type { Quota } from "./dashboard";

class StartError extends Error {}

export function Introduction({ quota, error, errorCode }: { quota: Quota | null; error: string | null; errorCode?: string }) {
  const router = useRouter();
  const { t, locale } = useI18n();
  const a = t.assessment;
  const c = a.intro;
  const [consent, setConsent] = useState(false), [pending, setPending] = useState(false), [failure, setFailure] = useState("");
  const busy = useRef(false);
  const resume = quota?.inProgressSessionId;
  const availability = quota?.availability;
  const availabilityMessage = availability ? (locale === "id" ? availability.message : (a.codes as Record<string, string>)[availability.code] ?? a.unavailableTitle) : null;
  const unavailable = error ?? availabilityMessage ?? (!resume && quota?.remaining === 0 ? a.quotaExhausted : null);
  async function begin() {
    if (busy.current) return;
    busy.current = true; setPending(true); setFailure("");
    try {
      const response = await fetch("/api/assessment/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ processingConsent: consent }) });
      const result = await response.json();
      if (!response.ok) throw new StartError(apiErrorMessage(t, locale, result, response.status, c.startFailed, a.codes));
      if (!result.success || typeof result.data?.assessmentSessionId !== "string" || !/^[a-zA-Z0-9-]+$/.test(result.data.assessmentSessionId)) throw new StartError(c.unconfirmed);
      router.push(`/participant/assessment/${result.data.assessmentSessionId}`);
    } catch (e) { setFailure(e instanceof StartError ? e.message : t.common.connection); setPending(false); busy.current = false; }
  }
  return <><BackLink target="participant"/>
    <div className="wb-page-heading"><h1>{c.title}</h1><p>{c.lead}</p></div>
    <div className="wb-info-grid"><div className="wb-info"><Icon name="clock"/>{c.duration}</div><div className="wb-info"><Icon name="clipboard"/>{c.total}</div><div className="wb-info"><Icon name="check"/>{c.saved}</div></div>
    <div className="wb-grid-two"><section className="wb-card wb-instrument-card"><h2>DASS-21</h2><span className="wb-eyebrow">{c.dassPart}</span><h3>{c.dassHeading}</h3><p>{c.dassText}</p><hr/><p className="wb-footnote">{c.dassNote}</p></section><section className="wb-card wb-instrument-card"><h2>WEMWBS</h2><span className="wb-eyebrow wb-blue">{c.wemwbsPart}</span><h3>{c.wemwbsHeading}</h3><p>{c.wemwbsText}</p><hr/><p className="wb-footnote">{c.wemwbsNote}</p></section></div>
    {locale !== "id" && <p className="wb-notice wb-translation-note" role="note">{a.approvedLanguage}</p>}
    <PrivacyNote/>
    {unavailable && <DataError message={unavailable} code={error ? errorCode : undefined}/>}
    <section className="wb-card"><h2>{c.beforeTitle}</h2><p>{c.beforeText}</p>
      {resume ? <p className="wb-muted" style={{marginTop:16}}>{c.resumeNote}</p> : <>
        {/* The processing consent is a versioned statement: it is always shown in its approved wording. */}
        <label className="wb-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} disabled={pending}/><span lang="id">{PROCESSING_CONSENT_TEXT}</span></label>
        {locale !== "id" && <p className="wb-footnote" role="note">{a.consentLanguage}</p>}
      </>}
      <p className="wb-footnote">{c.consentScope}</p>
      {failure && <p className="wb-error-text" role="alert">{failure}</p>}
      <div className="wb-actions">{resume && !unavailable ? <Link className="wb-button" href={`/participant/assessment/${resume}`}><Icon name="arrow"/>{c.resume}</Link> : <button className="wb-button" disabled={!consent || pending || !!unavailable || !quota} onClick={begin}><Icon name="arrow"/>{pending ? c.starting : c.start}</button>}<Link className="wb-button secondary" href="/participant/dashboard">{c.later}</Link></div>
    </section><EmergencyNote/>
  </>;
}

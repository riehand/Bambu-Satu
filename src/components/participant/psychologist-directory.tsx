"use client";
import Link from "next/link";
import { useI18n } from "@/components/preferences/preference-provider";
import { BackLink } from "@/components/back-navigation";
import { ServiceUnavailable } from "@/components/service-unavailable";
import { PsychologistAvailability } from "@/components/participant/psychologist-availability";
import { DIRECTORY_PATH, directoryHref, directorySearch, hasDirectoryFilters, psychologistDetailHref, type DirectoryState } from "@/lib/psychologist/directory-state";

// Presentational directory and detail views. Data always comes from the
// authorised server loader (active psychologists only); these components never
// fetch profiles themselves and contain no contact fields.
export type PublicPsychologist = {
  id: string; fullName: string; professionalTitle: string | null; qualification: string | null; education: string | null;
  shortBio: string | null; areasOfFocus: string[]; consultationMethod: string | null; consultationLocation: string | null; languages: string[];
};
export type DirectoryResult = { items: PublicPsychologist[]; total: number; limit: number };

export function PsychologistDirectoryUnavailable() {
  const d = useI18n().t.booking.directory;
  return <><BackLink target="participant"/><ServiceUnavailable title={d.unavailableTitle} message={d.unavailable}/></>;
}

export function PsychologistDirectoryView({ state, result }: { state: DirectoryState; result: DirectoryResult }) {
  const d = useI18n().t.booking.directory;
  const { page } = state;
  const focus = state.focus ?? "", language = state.language ?? "";
  const pageCount = Math.max(1, Math.ceil(result.total / result.limit));
  return <><BackLink target="participant"/>
    <div className="wb-page-heading"><h1>{d.title}</h1><p>{d.lead}</p></div>
    <div className="wb-notice"><p>{d.notice}</p></div>
    <form className="wb-directory-filters" action={DIRECTORY_PATH}><label>{d.focus}<input name="focus" maxLength={50} defaultValue={focus} placeholder={d.focusPlaceholder}/></label><label>{d.language}<input name="language" maxLength={50} defaultValue={language} placeholder={d.languagePlaceholder}/></label><button className="wb-button" type="submit">{d.search}</button><Link href={DIRECTORY_PATH} className="wb-button secondary">{d.reset}</Link></form>
    <p className="wb-muted" role="status">{hasDirectoryFilters(state) ? d.matching(result.total) : d.active(result.total)} · {d.wib}</p>
    {result.items.length ? <div className="wb-psychologist-grid">{result.items.map((psychologist) => <article className="wb-card wb-psychologist-card" key={psychologist.id}>
      <div className="wb-avatar" aria-hidden="true">{psychologist.fullName.split(" ").slice(0,2).map(word => word[0]).join("")}</div><span className="wb-eyebrow">{psychologist.professionalTitle || d.defaultTitle}</span>
      <h2>{psychologist.fullName}</h2>
      {psychologist.qualification && <p className="wb-psychologist-qualification">{psychologist.qualification}</p>}
      {psychologist.shortBio && <p className="wb-psychologist-bio">{psychologist.shortBio}</p>}
      {psychologist.areasOfFocus.length > 0 && <ul className="wb-psychologist-tags" aria-label={d.focus}>{psychologist.areasOfFocus.slice(0, 5).map((item) => <li key={item}>{item}</li>)}</ul>}
      <Link className="wb-button secondary" href={psychologistDetailHref(psychologist.id, state)} aria-label={d.viewLabel(psychologist.fullName)}>{d.view}<span aria-hidden="true">→</span></Link>
    </article>)}</div> : <section className="wb-card wb-empty"><h2>{d.emptyTitle}</h2><p>{focus || language || page > 1 ? d.emptyFiltered : d.empty}</p></section>}
    {pageCount > 1 && <nav className="wb-psychologist-pages" aria-label={d.pages}>
      {page > 1 && <Link className="wb-button secondary" href={directoryHref({ ...state, page: page - 1 })}>{d.previous}</Link>}
      <span>{d.pageOf(page, pageCount)}</span>
      {page < pageCount && <Link className="wb-button secondary" href={directoryHref({ ...state, page: page + 1 })}>{d.next}</Link>}
    </nav>}
  </>;
}

export function PsychologistDetailUnavailable({ state }: { state: DirectoryState }) {
  const d = useI18n().t.booking.directory;
  return <><BackLink target="directory" search={directorySearch(state)}/><ServiceUnavailable title={d.detailUnavailableTitle} message={d.detailUnavailable}/></>;
}

export function PsychologistDetailView({ psychologist, state, today }: { psychologist: PublicPsychologist; state: DirectoryState; today: string }) {
  const d = useI18n().t.booking.directory;
  return <>
    <BackLink target="directory" search={directorySearch(state)}/>
    <div className="wb-page-heading"><span className="wb-eyebrow">{psychologist.professionalTitle || d.defaultTitle}</span><h1>{psychologist.fullName}</h1><p>{psychologist.qualification || d.professionalInfo}</p></div>
    <section className="wb-card wb-psychologist-detail"><h2>{d.about}</h2><p>{psychologist.shortBio || d.noBio}</p>
      {psychologist.education && <div><h3>{d.education}</h3><p>{psychologist.education}</p></div>}
      {psychologist.areasOfFocus.length > 0 && <div><h3>{d.focus}</h3><ul className="wb-psychologist-tags">{psychologist.areasOfFocus.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {psychologist.languages.length > 0 && <div><h3>{d.language}</h3><ul className="wb-psychologist-tags">{psychologist.languages.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {(psychologist.consultationMethod || psychologist.consultationLocation) && <div><h3>{d.consultation}</h3>{psychologist.consultationMethod && <p>{psychologist.consultationMethod}</p>}{psychologist.consultationLocation && <p>{psychologist.consultationLocation}</p>}</div>}
    </section>
    <PsychologistAvailability psychologistId={psychologist.id} psychologistName={psychologist.fullName} today={today}/>
  </>;
}

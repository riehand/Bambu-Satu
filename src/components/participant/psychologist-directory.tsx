import Link from "next/link";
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
  return <><BackLink target="participant"/><ServiceUnavailable title="Direktori psikolog belum tersedia" message="Profil dan jadwal belum dapat dimuat. Tidak ada pemesanan yang dilakukan. Silakan coba lagi nanti."/></>;
}

export function PsychologistDirectoryView({ state, result }: { state: DirectoryState; result: DirectoryResult }) {
  const { page } = state;
  const focus = state.focus ?? "", language = state.language ?? "";
  const pageCount = Math.max(1, Math.ceil(result.total / result.limit));
  return <><BackLink target="participant"/>
    <div className="wb-page-heading"><h1>Kenali psikolog</h1><p>Lihat informasi profesional dari psikolog yang terdaftar di WellBeing Hub.</p></div>
    <div className="wb-notice"><p>Pilih profil psikolog untuk melihat jadwal dan persyaratan pemesanan konsultasi.</p></div>
    <form className="wb-directory-filters" action={DIRECTORY_PATH}><label>Area fokus<input name="focus" maxLength={50} defaultValue={focus} placeholder="Contoh: Stres"/></label><label>Bahasa layanan<input name="language" maxLength={50} defaultValue={language} placeholder="Contoh: Indonesia"/></label><button className="wb-button" type="submit">Cari psikolog</button><Link href={DIRECTORY_PATH} className="wb-button secondary">Reset filter</Link></form>
    <p className="wb-muted" role="status">{hasDirectoryFilters(state) ? `${result.total} profil sesuai filter` : `${result.total} psikolog aktif`} · Waktu jadwal dalam WIB</p>
    {result.items.length ? <div className="wb-psychologist-grid">{result.items.map((psychologist) => <article className="wb-card wb-psychologist-card" key={psychologist.id}>
      <div className="wb-avatar" aria-hidden="true">{psychologist.fullName.split(" ").slice(0,2).map(word => word[0]).join("")}</div><span className="wb-eyebrow">{psychologist.professionalTitle || "Psikolog"}</span>
      <h2>{psychologist.fullName}</h2>
      {psychologist.qualification && <p className="wb-psychologist-qualification">{psychologist.qualification}</p>}
      {psychologist.shortBio && <p className="wb-psychologist-bio">{psychologist.shortBio}</p>}
      {psychologist.areasOfFocus.length > 0 && <ul className="wb-psychologist-tags" aria-label="Area fokus">{psychologist.areasOfFocus.slice(0, 5).map((item) => <li key={item}>{item}</li>)}</ul>}
      <Link className="wb-button secondary" href={psychologistDetailHref(psychologist.id, state)} aria-label={`Lihat profil dan jadwal ${psychologist.fullName}`}>Lihat profil dan jadwal<span aria-hidden="true">→</span></Link>
    </article>)}</div> : <section className="wb-card wb-empty"><h2>Tidak ada profil yang ditampilkan</h2><p>{focus || language || page > 1 ? "Tidak ada profil pada halaman atau filter ini. Reset filter untuk melihat seluruh psikolog aktif." : "Informasi psikolog akan tampil setelah akun psikolog aktif tersedia."}</p></section>}
    {pageCount > 1 && <nav className="wb-psychologist-pages" aria-label="Halaman direktori">
      {page > 1 && <Link className="wb-button secondary" href={directoryHref({ ...state, page: page - 1 })}>Sebelumnya</Link>}
      <span>Halaman {page} dari {pageCount}</span>
      {page < pageCount && <Link className="wb-button secondary" href={directoryHref({ ...state, page: page + 1 })}>Berikutnya</Link>}
    </nav>}
  </>;
}

export function PsychologistDetailUnavailable({ state }: { state: DirectoryState }) {
  return <><BackLink target="directory" search={directorySearch(state)}/><ServiceUnavailable title="Profil psikolog belum tersedia" message="Informasi profesional dan jadwal belum dapat dimuat. Coba lagi nanti atau kembali ke direktori."/></>;
}

export function PsychologistDetailView({ psychologist, state, today }: { psychologist: PublicPsychologist; state: DirectoryState; today: string }) {
  return <>
    <BackLink target="directory" search={directorySearch(state)}/>
    <div className="wb-page-heading"><span className="wb-eyebrow">{psychologist.professionalTitle || "Psikolog"}</span><h1>{psychologist.fullName}</h1><p>{psychologist.qualification || "Informasi profesional"}</p></div>
    <section className="wb-card wb-psychologist-detail"><h2>Tentang psikolog</h2><p>{psychologist.shortBio || "Profil ini belum memiliki ringkasan."}</p>
      {psychologist.education && <div><h3>Pendidikan</h3><p>{psychologist.education}</p></div>}
      {psychologist.areasOfFocus.length > 0 && <div><h3>Area fokus</h3><ul className="wb-psychologist-tags">{psychologist.areasOfFocus.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {psychologist.languages.length > 0 && <div><h3>Bahasa layanan</h3><ul className="wb-psychologist-tags">{psychologist.languages.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {(psychologist.consultationMethod || psychologist.consultationLocation) && <div><h3>Informasi konsultasi</h3>{psychologist.consultationMethod && <p>{psychologist.consultationMethod}</p>}{psychologist.consultationLocation && <p>{psychologist.consultationLocation}</p>}</div>}
    </section>
    <PsychologistAvailability psychologistId={psychologist.id} psychologistName={psychologist.fullName} today={today}/>
  </>;
}

import { BackLink } from "@/components/back-navigation";
import { ServiceUnavailable } from "@/components/service-unavailable";
import { WorkspaceShell } from "@/components/workspace-shell";
import { PsychologistProfileEditor } from "./profile-editor";

type Profile = Parameters<typeof PsychologistProfileEditor>[0]["initialProfile"];

/** Body of /psychologist/profile. Account details shown are limited to the display name. */
export function PsychologistProfileView({ fullName, profile, unavailable }: { fullName: string; profile: Profile; unavailable: boolean }) {
  return <WorkspaceShell fullName={fullName} current="profile">
    <BackLink target="psychologist"/>
    <div className="ph-heading"><h1>Profil saya</h1><p>Informasi profesional yang dilihat peserta saat memilih psikolog.</p></div>
    <div className="ph-notice"><strong>Siapa yang melihat profil ini</strong>Peserta yang masuk dapat melihat informasi profesional Anda di direktori psikolog. Profil ini tidak memberi akses ke hasil asesmen peserta, dan email atau nomor telepon akun tidak ditampilkan.</div>
    <section className="ph-card ph-account" aria-labelledby="account-heading">
      <h2 id="account-heading">Akun</h2>
      <dl><div><dt>Nama tampilan</dt><dd>{fullName}</dd></div><div><dt>Peran</dt><dd>Psikolog</dd></div></dl>
      <p>Nama mengikuti identitas akun terverifikasi. Hubungi pengelola WellBeing Hub untuk mengubah nama atau status akun.</p>
    </section>
    {unavailable
      ? <ServiceUnavailable title="Profil profesional belum dapat dimuat" message="Informasi profil belum tersedia. Coba lagi nanti; profil yang tersimpan tidak berubah."/>
      : <PsychologistProfileEditor initialProfile={profile}/>}
  </WorkspaceShell>;
}

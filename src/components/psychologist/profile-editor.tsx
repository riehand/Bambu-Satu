"use client";

import { useRef, useState, type FormEvent } from "react";

import { psychologistProfilePatchSchema } from "@/lib/validations/psychologist";

type Profile = {
  professionalTitle: string | null;
  qualification: string | null;
  education: string | null;
  shortBio: string | null;
  areasOfFocus: string[];
  consultationMethod: string | null;
  consultationLocation: string | null;
  languages: string[];
};

const fields: { key: "professionalTitle" | "qualification" | "education" | "shortBio" | "consultationMethod" | "consultationLocation"; label: string; hint: string; multiline?: boolean }[] = [
  { key: "professionalTitle", label: "Gelar atau sebutan profesional", hint: "Contoh: Psikolog", },
  { key: "qualification", label: "Kualifikasi", hint: "Contoh: Psikolog Klinis", },
  { key: "education", label: "Pendidikan", hint: "Pendidikan atau pelatihan profesional", multiline: true },
  { key: "shortBio", label: "Tentang saya", hint: "Perkenalkan pendekatan dan pengalaman Anda", multiline: true },
  { key: "consultationMethod", label: "Metode konsultasi", hint: "Informasi umum, misalnya tatap muka atau daring", },
  { key: "consultationLocation", label: "Lokasi konsultasi", hint: "Lokasi umum praktik; jangan cantumkan data pribadi", },
];

export function PsychologistProfileEditor({ initialProfile }: { initialProfile: Profile | null }) {
  const [profile, setProfile] = useState<Profile>({
    professionalTitle: initialProfile?.professionalTitle ?? "",
    qualification: initialProfile?.qualification ?? "",
    education: initialProfile?.education ?? "",
    shortBio: initialProfile?.shortBio ?? "",
    areasOfFocus: initialProfile?.areasOfFocus ?? [],
    consultationMethod: initialProfile?.consultationMethod ?? "",
    consultationLocation: initialProfile?.consultationLocation ?? "",
    languages: initialProfile?.languages ?? [],
  });
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  function setText(key: Exclude<keyof Profile, "areasOfFocus" | "languages">, value: string) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const parsed = psychologistProfilePatchSchema.safeParse({ ...profile, areasOfFocus: profile.areasOfFocus.map(s => s.trim()).filter(Boolean), languages: profile.languages.map(s => s.trim()).filter(Boolean) });
    if (!parsed.success) { setFailed(true); setMessage("Periksa isian profil. Setiap area fokus dan bahasa maksimal 50 karakter, maksimal 20 isian."); return; }
    saving.current = true;
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      const response = await fetch("/api/psychologist/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Profil belum berhasil disimpan. Silakan coba lagi.");
      setProfile(result.data);
      setMessage("Profil berhasil disimpan.");
    } catch (cause) {
      setFailed(true);
      setMessage(cause instanceof Error ? cause.message : "Profil belum berhasil disimpan. Silakan coba lagi.");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return <form className="ph-card ph-form" onSubmit={save}>
    <div className="ph-section-heading"><div><h2>Informasi profesional</h2><p>Informasi ini akan terlihat oleh peserta pada direktori psikolog. Nama akun dikelola melalui identitas terverifikasi; perubahan nama perlu menghubungi pengelola.</p></div></div>
    {fields.map(({ key, label, hint, multiline }) => <label className="ph-field" key={key}>
      <span>{label}</span>
      {multiline
        ? <textarea disabled={pending} rows={key === "shortBio" ? 5 : 3} maxLength={key === "shortBio" ? 800 : 800} value={String(profile[key] ?? "")} onChange={(event) => setText(key, event.target.value)} placeholder={hint}/>
        : <input disabled={pending} maxLength={key === "qualification" ? 160 : key === "consultationLocation" ? 180 : 120} value={String(profile[key] ?? "")} onChange={(event) => setText(key, event.target.value)} placeholder={hint}/>}
    </label>)}
    <label className="ph-field"><span>Area fokus</span><textarea disabled={pending} rows={3} maxLength={1200} value={profile.areasOfFocus.join("\n")} onChange={(event) => setProfile((current) => ({ ...current, areasOfFocus: event.target.value.split("\n").slice(0, 20) }))}/><small>Tulis satu area per baris, maksimal 20 area.</small></label>
    <label className="ph-field"><span>Bahasa layanan</span><textarea disabled={pending} rows={2} maxLength={1200} value={profile.languages.join("\n")} onChange={(event) => setProfile((current) => ({ ...current, languages: event.target.value.split("\n").slice(0, 20) }))}/><small>Tulis satu bahasa per baris, maksimal 20 bahasa.</small></label>
    <div className="ph-form-footer"><p className={failed ? "ph-status ph-error" : "ph-status"} role="status" aria-live="polite">{message}</p><button className="ph-button" type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan profil"}</button></div>
  </form>;
}

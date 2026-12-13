"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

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
type TextKey = "professionalTitle" | "qualification" | "education" | "shortBio" | "consultationMethod" | "consultationLocation";
type ListKey = "areasOfFocus" | "languages";
type FieldKey = TextKey | ListKey;
/** Form values as typed: list fields are one item per line. */
type Form = Record<FieldKey, string>;
type Phase = "idle" | "saving" | "saved" | "error";

// UI copy kept together for the Sprint 4 i18n pass.
const COPY = {
  heading: "Informasi profesional",
  intro: "Semua isian bersifat opsional. Profil yang lengkap membantu peserta memilih psikolog yang sesuai.",
  empty: "Profil profesional Anda belum diisi. Peserta saat ini hanya melihat nama dan sebutan “Psikolog”.",
  completeness: (filled: number, total: number) => `${filled} dari ${total} informasi terisi`,
  missing: "Belum diisi:",
  status: { clean: "Semua perubahan tersimpan.", dirty: "Ada perubahan yang belum disimpan.", saving: "Menyimpan profil…", empty: "Belum ada informasi yang disimpan." },
  saved: "Profil tersimpan. Peserta akan melihat informasi terbaru di direktori.",
  invalid: "Periksa isian yang ditandai, lalu simpan lagi.",
  unconfirmed: "Penyimpanan belum dapat dikonfirmasi. Muat ulang halaman untuk memeriksa profil yang tersimpan.",
  timeout: "Penyimpanan terlalu lama. Periksa koneksi, lalu coba lagi; isian Anda tetap ada.",
  failed: "Profil belum tersimpan. Isian Anda tetap ada; coba simpan lagi.",
  session: "Sesi Anda berakhir. Masuk kembali untuk menyimpan; salin isian yang penting terlebih dulu.",
  leave: "Perubahan profil belum disimpan. Tinggalkan halaman ini?",
  save: "Simpan profil", saving: "Menyimpan…", retry: "Coba simpan lagi", discard: "Batalkan perubahan",
  tooLong: (max: number) => `Maksimal ${max} karakter.`,
  tooManyItems: "Maksimal 20 baris.",
  itemTooLong: "Setiap baris maksimal 50 karakter.",
} as const;

const fields: { key: FieldKey; label: string; hint: string; max: number; rows?: number; list?: boolean }[] = [
  { key: "professionalTitle", label: "Gelar atau sebutan profesional", hint: "Contoh: Psikolog", max: 120 },
  { key: "qualification", label: "Kualifikasi", hint: "Contoh: Psikolog Klinis", max: 160 },
  { key: "shortBio", label: "Tentang saya", hint: "Perkenalkan pendekatan dan pengalaman Anda.", max: 800, rows: 5 },
  { key: "education", label: "Pendidikan", hint: "Pendidikan atau pelatihan profesional.", max: 800, rows: 3 },
  { key: "areasOfFocus", label: "Area fokus", hint: "Satu area per baris, maksimal 20. Peserta dapat mencari berdasarkan area ini.", max: 1200, rows: 3, list: true },
  { key: "languages", label: "Bahasa layanan", hint: "Satu bahasa per baris, maksimal 20.", max: 1200, rows: 2, list: true },
  { key: "consultationMethod", label: "Metode konsultasi", hint: "Informasi umum, misalnya tatap muka atau daring.", max: 120 },
  { key: "consultationLocation", label: "Lokasi konsultasi", hint: "Lokasi umum praktik. Jangan cantumkan alamat rumah atau kontak pribadi.", max: 180 },
];

const lines = (value: string) => value.split("\n").map(item => item.trim()).filter(Boolean);
function toForm(profile: Profile | null): Form {
  return {
    professionalTitle: profile?.professionalTitle ?? "", qualification: profile?.qualification ?? "",
    education: profile?.education ?? "", shortBio: profile?.shortBio ?? "",
    consultationMethod: profile?.consultationMethod ?? "", consultationLocation: profile?.consultationLocation ?? "",
    areasOfFocus: (profile?.areasOfFocus ?? []).join("\n"), languages: (profile?.languages ?? []).join("\n"),
  };
}
function toPayload(form: Form) {
  return {
    professionalTitle: form.professionalTitle, qualification: form.qualification, education: form.education,
    shortBio: form.shortBio, consultationMethod: form.consultationMethod, consultationLocation: form.consultationLocation,
    areasOfFocus: lines(form.areasOfFocus), languages: lines(form.languages),
  };
}
/** Compares what would be stored, so trailing spaces or blank lines are not "unsaved". */
const sameContent = (a: Form, b: Form) => JSON.stringify(psychologistProfilePatchSchema.safeParse(toPayload(a)).data ?? toPayload(a))
  === JSON.stringify(psychologistProfilePatchSchema.safeParse(toPayload(b)).data ?? toPayload(b));
function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const text = (k: string) => v[k] === null || typeof v[k] === "string";
  const list = (k: string) => Array.isArray(v[k]) && (v[k] as unknown[]).every(item => typeof item === "string");
  return ["professionalTitle", "qualification", "education", "shortBio", "consultationMethod", "consultationLocation"].every(text)
    && list("areasOfFocus") && list("languages");
}
function fieldErrors(error: { issues: { path: PropertyKey[]; code: string }[] }) {
  const errors: Partial<Record<FieldKey, string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as FieldKey;
    const spec = fields.find(field => field.key === key);
    if (!spec || errors[key]) continue;
    errors[key] = spec.list ? (issue.path.length > 1 ? COPY.itemTooLong : COPY.tooManyItems) : COPY.tooLong(spec.max);
  }
  return errors;
}

export function PsychologistProfileEditor({ initialProfile }: { initialProfile: Profile | null }) {
  const [saved, setSaved] = useState<Form>(() => toForm(initialProfile));
  const [form, setForm] = useState<Form>(saved);
  const [hasProfile, setHasProfile] = useState(initialProfile !== null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const saving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = !sameContent(form, saved);
  const pending = phase === "saving";
  const filled = fields.filter(field => saved[field.key].trim() !== "");

  // Native warning for reload/close, and an in-app confirmation for links.
  useEffect(() => {
    if (!dirty && !pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const guardLinks = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!link || (link as HTMLAnchorElement).target === "_blank" || (link as HTMLAnchorElement).hash && (link as HTMLAnchorElement).pathname === location.pathname) return;
      if (!window.confirm(COPY.leave)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guardLinks, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", guardLinks, true); };
  }, [dirty, pending]);

  function update(key: FieldKey, value: string) {
    setForm(current => ({ ...current, [key]: value }));
    if (errors[key]) setErrors(current => { const next = { ...current }; delete next[key]; return next; });
    if (phase === "saved") { setPhase("idle"); setMessage(""); }
  }
  function discard() { setForm(saved); setErrors({}); setPhase("idle"); setMessage(""); }

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (saving.current) return;
    const parsed = psychologistProfilePatchSchema.safeParse(toPayload(form));
    if (!parsed.success) {
      const next = fieldErrors(parsed.error);
      setErrors(next); setPhase("error"); setMessage(COPY.invalid);
      const first = fields.find(field => next[field.key]);
      if (first) document.getElementById(`profile-${first.key}`)?.focus();
      return;
    }
    saving.current = true;
    setPhase("saving"); setMessage(""); setErrors({});
    try {
      const response = await fetch("/api/psychologist/profile", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data), signal: AbortSignal.timeout(15000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        const code = result?.error?.code;
        throw new Error(code === "UNAUTHORIZED" ? COPY.session : code === "VALIDATION_ERROR" ? COPY.invalid : COPY.failed);
      }
      // Success is shown only for a complete profile echoed back by the server.
      if (!isProfile(result.data)) throw new Error(COPY.unconfirmed);
      const next = toForm(result.data);
      setSaved(next); setForm(next); setHasProfile(true);
      setPhase("saved"); setMessage(COPY.saved);
    } catch (cause) {
      setPhase("error");
      setMessage(cause instanceof Error && cause.name === "TimeoutError" ? COPY.timeout : cause instanceof Error && cause.message ? cause.message : COPY.failed);
    } finally {
      saving.current = false;
    }
  }

  const statusText = pending ? COPY.status.saving : phase === "saved" && !dirty ? message : dirty ? COPY.status.dirty : hasProfile ? COPY.status.clean : COPY.status.empty;
  return <form ref={formRef} className="ph-card ph-form ph-profile-form" onSubmit={save} aria-labelledby="profile-heading" aria-busy={pending} noValidate>
    <div className="ph-section-heading"><div><h2 id="profile-heading">{COPY.heading}</h2><p>{COPY.intro}</p></div></div>
    <div className="ph-profile-summary">
      <p className={`ph-profile-state${dirty ? " is-dirty" : ""}${phase === "saved" && !dirty ? " is-saved" : ""}`} role="status" aria-live="polite">{statusText}</p>
      {!hasProfile && <p className="ph-profile-empty">{COPY.empty}</p>}
      {filled.length < fields.length && <p className="ph-profile-completeness"><strong>{COPY.completeness(filled.length, fields.length)}</strong> {COPY.missing} {fields.filter(field => !filled.includes(field)).map(field => field.label).join(", ")}.</p>}
    </div>
    <fieldset className="ph-profile-fields" disabled={pending}>
      <legend className="ph-sr-only">{COPY.heading}</legend>
      {fields.map(({ key, label, hint, max, rows, list }) => {
        const id = `profile-${key}`, error = errors[key];
        const describedBy = [`${id}-hint`, error ? `${id}-error` : "", rows && !list ? `${id}-count` : ""].filter(Boolean).join(" ");
        const changed = form[key] !== saved[key];
        return <div className={`ph-field${rows ? " ph-field-wide" : ""}`} key={key}>
          <label htmlFor={id}>{label}{changed && <span className="ph-field-changed" aria-hidden="true">Diubah</span>}</label>
          {rows
            ? <textarea id={id} rows={rows} maxLength={max} value={form[key]} aria-invalid={!!error} aria-describedby={describedBy} onChange={event => update(key, event.target.value)}/>
            : <input id={id} maxLength={max} value={form[key]} aria-invalid={!!error} aria-describedby={describedBy} onChange={event => update(key, event.target.value)}/>}
          <div className="ph-field-meta"><small id={`${id}-hint`}>{hint}</small>
            {rows && !list && <small id={`${id}-count`} className="ph-field-count">{form[key].length}/{max}</small>}</div>
          {error && <small id={`${id}-error`} className="ph-field-error">{error}</small>}
        </div>;
      })}
    </fieldset>
    {phase === "error" && message && <div className="ph-profile-alert" role="alert"><p>{message}</p>
      {message !== COPY.invalid && <button type="button" className="ph-button secondary" onClick={() => formRef.current?.requestSubmit()}>{COPY.retry}</button>}</div>}
    <div className="ph-form-footer">
      {dirty && !pending ? <button type="button" className="ph-button secondary" onClick={discard}>{COPY.discard}</button> : <span/>}
      <button className="ph-button" type="submit" disabled={pending || !dirty} aria-busy={pending}>{pending ? <><span className="wb-spinner" aria-hidden="true"/>{COPY.saving}</> : COPY.save}</button>
    </div>
  </form>;
}

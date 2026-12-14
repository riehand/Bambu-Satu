"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { psychologistProfilePatchSchema } from "@/lib/validations/psychologist";
import { useI18n } from "@/components/preferences/preference-provider";
import type { Dictionary } from "@/lib/i18n";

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
type Copy = Dictionary["psychologist"]["profile"];
/** Messages are stored by key so a language change re-renders them in the new language. */
type MessageKey = keyof Copy["messages"];
class SaveError extends Error { constructor(readonly key: MessageKey) { super(key); } }

// Field limits; labels and hints come from the psychologist catalog.
const fields: { key: FieldKey; max: number; rows?: number; list?: boolean }[] = [
  { key: "professionalTitle", max: 120 },
  { key: "qualification", max: 160 },
  { key: "shortBio", max: 800, rows: 5 },
  { key: "education", max: 800, rows: 3 },
  { key: "areasOfFocus", max: 1200, rows: 3, list: true },
  { key: "languages", max: 1200, rows: 2, list: true },
  { key: "consultationMethod", max: 120 },
  { key: "consultationLocation", max: 180 },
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
function fieldErrors(error: { issues: { path: PropertyKey[]; code: string }[] }, COPY: Copy) {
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
  const COPY = useI18n().t.psychologist.profile;
  const leaveText = useRef(COPY.leave);
  useEffect(() => { leaveText.current = COPY.leave; }, [COPY]);
  const [saved, setSaved] = useState<Form>(() => toForm(initialProfile));
  const [form, setForm] = useState<Form>(saved);
  const [hasProfile, setHasProfile] = useState(initialProfile !== null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<MessageKey | "">("");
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
      if (!window.confirm(leaveText.current)) { event.preventDefault(); event.stopPropagation(); }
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
      const next = fieldErrors(parsed.error, COPY);
      setErrors(next); setPhase("error"); setMessage("invalid");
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
        throw new SaveError(code === "UNAUTHORIZED" ? "session" : code === "VALIDATION_ERROR" ? "invalid" : "failed");
      }
      // Success is shown only for a complete profile echoed back by the server.
      if (!isProfile(result.data)) throw new SaveError("unconfirmed");
      const next = toForm(result.data);
      setSaved(next); setForm(next); setHasProfile(true);
      setPhase("saved"); setMessage("saved");
    } catch (cause) {
      setPhase("error");
      setMessage(cause instanceof Error && cause.name === "TimeoutError" ? "timeout" : cause instanceof SaveError ? cause.key : "failed");
    } finally {
      saving.current = false;
    }
  }

  const statusText = pending ? COPY.status.saving : phase === "saved" && !dirty && message ? COPY.messages[message] : dirty ? COPY.status.dirty : hasProfile ? COPY.status.clean : COPY.status.empty;
  return <form ref={formRef} className="ph-card ph-form ph-profile-form" onSubmit={save} aria-labelledby="profile-heading" aria-busy={pending} noValidate>
    <div className="ph-section-heading"><div><h2 id="profile-heading">{COPY.heading}</h2><p>{COPY.intro}</p></div></div>
    <div className="ph-profile-summary">
      <p className={`ph-profile-state${dirty ? " is-dirty" : ""}${phase === "saved" && !dirty ? " is-saved" : ""}`} role="status" aria-live="polite">{statusText}</p>
      {!hasProfile && <p className="ph-profile-empty">{COPY.empty}</p>}
      {filled.length < fields.length && <p className="ph-profile-completeness"><strong>{COPY.completeness(filled.length, fields.length)}</strong> {COPY.missing} {fields.filter(field => !filled.includes(field)).map(field => COPY.fields[field.key][0]).join(", ")}.</p>}
    </div>
    <fieldset className="ph-profile-fields" disabled={pending}>
      <legend className="ph-sr-only">{COPY.heading}</legend>
      {fields.map(({ key, max, rows, list }) => {
        const [label, hint] = COPY.fields[key];
        const id = `profile-${key}`, error = errors[key];
        const describedBy = [`${id}-hint`, error ? `${id}-error` : "", rows && !list ? `${id}-count` : ""].filter(Boolean).join(" ");
        const changed = form[key] !== saved[key];
        return <div className={`ph-field${rows ? " ph-field-wide" : ""}`} key={key}>
          <label htmlFor={id}>{label}{changed && <span className="ph-field-changed" aria-hidden="true">{COPY.changed}</span>}</label>
          {rows
            ? <textarea id={id} rows={rows} maxLength={max} value={form[key]} aria-invalid={!!error} aria-describedby={describedBy} onChange={event => update(key, event.target.value)}/>
            : <input id={id} maxLength={max} value={form[key]} aria-invalid={!!error} aria-describedby={describedBy} onChange={event => update(key, event.target.value)}/>}
          <div className="ph-field-meta"><small id={`${id}-hint`}>{hint}</small>
            {rows && !list && <small id={`${id}-count`} className="ph-field-count">{form[key].length}/{max}</small>}</div>
          {error && <small id={`${id}-error`} className="ph-field-error">{error}</small>}
        </div>;
      })}
    </fieldset>
    {phase === "error" && message && <div className="ph-profile-alert" role="alert"><p>{COPY.messages[message]}</p>
      {message !== "invalid" && <button type="button" className="ph-button secondary" onClick={() => formRef.current?.requestSubmit()}>{COPY.retry}</button>}</div>}
    <div className="ph-form-footer">
      {dirty && !pending ? <button type="button" className="ph-button secondary" onClick={discard}>{COPY.discard}</button> : <span/>}
      <button className="ph-button" type="submit" disabled={pending || !dirty} aria-busy={pending}>{pending ? <><span className="wb-spinner" aria-hidden="true"/>{COPY.saving}</> : COPY.save}</button>
    </div>
  </form>;
}

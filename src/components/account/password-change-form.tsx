"use client";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { useI18n } from "@/components/preferences/preference-provider";
import { useLocalizedText } from "@/components/preferences/localized-text";
import { PASSWORD_RULES, passwordIssues } from "@/lib/validations/account";
import "./account.css";

type Field = "currentPassword" | "newPassword" | "confirmPassword";
const empty: Record<Field, string> = { currentPassword: "", newPassword: "", confirmPassword: "" };

/** Own-password change for every role. Values live only in this form's memory and are cleared after each attempt. */
export function PasswordChangeForm() {
  const { t } = useI18n();
  const c = t.account.password;
  const base = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(empty);
  const [visible, setVisible] = useState<Record<Field, boolean>>({ currentPassword: false, newPassword: false, confirmPassword: false });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useLocalizedText();
  const [error, setError] = useLocalizedText();
  const [signInAgain, setSignInAgain] = useState(false);
  const issues = passwordIssues(values.newPassword);
  const labels: Record<Field, string> = { currentPassword: c.current, newPassword: c.next, confirmPassword: c.confirm };
  const autocomplete: Record<Field, string> = { currentPassword: "current-password", newPassword: "new-password", confirmPassword: "new-password" };

  function localFieldErrors() {
    const next: Partial<Record<Field, string>> = {};
    if (!values.currentPassword) next.currentPassword = c.required;
    if (!values.newPassword) next.newPassword = c.required;
    else if (issues.length) next.newPassword = c.codes.WEAK_PASSWORD;
    else if (values.newPassword === values.currentPassword) next.newPassword = c.codes.SAME_PASSWORD;
    if (!values.confirmPassword) next.confirmPassword = c.required;
    else if (values.confirmPassword !== values.newPassword) next.confirmPassword = c.codes.PASSWORD_MISMATCH;
    return next;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus(""); setError(""); setSignInAgain(false);
    const local = localFieldErrors();
    setFieldErrors(local);
    const first = (Object.keys(local) as Field[])[0];
    if (first) { formRef.current?.querySelector<HTMLInputElement>(`#${CSS.escape(`${base}-${first}`)}`)?.focus(); return; }
    setPending(true);
    try {
      const response = await fetch("/api/account/password", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const body = await response.json().catch(() => null) as { success?: boolean; data?: { otherSessionsRevoked?: boolean }; error?: { code?: string; field?: string } } | null;
      if (response.ok && body?.success) {
        setValues(empty);
        setFieldErrors({});
        const partial = body.data?.otherSessionsRevoked === false;
        setStatus(t => partial ? t.account.password.successPartial : t.account.password.success);
        return;
      }
      const code = body?.error?.code ?? "";
      const text = (t: typeof import("@/lib/i18n").dictionaries.id) => t.account.password.codes[code] ?? t.account.password.failed;
      const field = body?.error?.field as Field | undefined;
      if (field && field in empty) setFieldErrors({ [field]: text(t) });
      setError(text);
      setSignInAgain(code === "AUTH_REQUIRED" || code === "REAUTHENTICATION_REQUIRED");
      // Never keep a rejected current password around for a retry.
      setValues(previous => ({ ...previous, currentPassword: "" }));
    } catch {
      setError(t => t.common.connection);
    } finally {
      setPending(false);
    }
  }

  function input(field: Field) {
    const id = `${base}-${field}`;
    const shown = visible[field];
    const fieldError = fieldErrors[field];
    const describedBy = [field === "newPassword" ? `${base}-rules` : "", fieldError ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
    return <div className="wb-account-field">
      <label htmlFor={id}>{labels[field]}</label>
      <div className="wb-account-input">
        <input id={id} name={field} type={shown ? "text" : "password"} autoComplete={autocomplete[field]} value={values[field]}
          maxLength={128} spellCheck={false} autoCapitalize="none" required aria-invalid={fieldError ? true : undefined} aria-describedby={describedBy}
          onChange={event => { const value = event.target.value; setValues(previous => ({ ...previous, [field]: value })); setFieldErrors(previous => ({ ...previous, [field]: undefined })); }}/>
        <button type="button" className="wb-account-toggle" aria-pressed={shown} aria-controls={id}
          aria-label={shown ? c.hideLabel(labels[field]) : c.showLabel(labels[field])}
          onClick={() => setVisible(previous => ({ ...previous, [field]: !previous[field] }))}>{shown ? c.hide : c.show}</button>
      </div>
      {fieldError && <small id={`${id}-error`} className="wb-account-error">{fieldError}</small>}
    </div>;
  }

  return <form ref={formRef} className="wb-account-card" onSubmit={submit} noValidate aria-labelledby={`${base}-heading`} aria-busy={pending}>
    <h2 id={`${base}-heading`}>{c.heading}</h2>
    <p className="wb-account-intro">{c.intro}</p>
    <fieldset disabled={pending}>
      {input("currentPassword")}
      {input("newPassword")}
      <div id={`${base}-rules`} className="wb-account-rules"><p>{c.rulesTitle}</p>
        <ul>{PASSWORD_RULES.map(rule => { const ok = values.newPassword !== "" && !issues.includes(rule);
          return <li key={rule} className={ok ? "is-met" : undefined}><span aria-hidden="true">{ok ? "✓" : "•"}</span>{c.rules[rule]}<span className="wb-account-sr"> ({ok ? c.met : c.unmet})</span></li>; })}</ul>
      </div>
      {input("confirmPassword")}
    </fieldset>
    <div aria-live="polite" role="status">{status && <p className="wb-account-success">{status}</p>}</div>
    {error && <div className="wb-account-alert" role="alert"><p>{error}</p>{signInAgain && <Link href="/auth/login">{c.signIn}</Link>}</div>}
    <div className="wb-account-actions"><button type="submit" className="wb-account-submit" disabled={pending}>{pending ? c.saving : c.submit}</button></div>
  </form>;
}

/** Page body shared by the three role areas; `back` is the role's own dashboard link. */
export function AccountSettings({ back }: { back: React.ReactNode }) {
  const { t } = useI18n();
  return <div className="wb-account">
    {back}
    <div className="wb-account-heading"><h1>{t.account.title}</h1><p>{t.account.lead}</p></div>
    <PasswordChangeForm/>
  </div>;
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { useI18n } from "@/components/preferences/preference-provider";
import { apiErrorText, serverText, useLocalizedText } from "@/components/preferences/localized-text";

const inputClass = "w-full px-4 py-2 border border-wb-input bg-wb-surface text-wb-ink rounded-lg focus:ring-2 focus:ring-wb-green outline-none transition-all";
const labelClass = "block text-sm font-medium text-wb-ink mb-1";

export default function RegisterPage() {
  const { t } = useI18n();
  const r = t.auth.register;
  const [formData, setFormData] = useState({
    fullName: "",
    userType: "STUDENT",
    institutionalId: "",
    phoneNumber: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  // Messages follow a later language switch (resolved at render time).
  const [error, setError] = useLocalizedText();
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useLocalizedText();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (formData.password !== formData.confirmPassword) {
      setError(t => t.auth.register.mismatch);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        // Field-level validation keeps the specific message in every language.
        const field = typeof data?.error?.field === "string" ? data.error.field : "";
        const failure = apiErrorText(data, res.status, t => t.auth.register.failed, t => t.auth.codes);
        setError((t, locale) => {
          const fieldText = (t.auth.register.fields as Record<string, string>)[field];
          return locale !== "id" && data?.error?.code === "VALIDATION_ERROR" && fieldText ? fieldText : failure(t, locale);
        });
        return;
      }

      setSuccessMessage(serverText(data.message, t => (t.auth.register.results as Record<string, string>)[data.result] ?? t.auth.register.results.CONFIRMATION_PENDING));
      setSuccess(true);
    } catch {
      setError(t => t.common.connection);
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <AuthShell registration>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-wb-green mb-4">{r.successTitle}</h2>
          <p role="status" className="text-wb-muted mb-6">{successMessage}</p>
          <Link href="/auth/login" className="block w-full py-3 px-4 bg-wb-primary hover:bg-wb-primary-hover text-wb-on-primary font-medium rounded-lg transition-colors">
            {r.toLogin}
          </Link>
        </div>
      </AuthShell>
    );
  }

  const idLabel = formData.userType === "STUDENT" ? r.studentId : r.staffId;
  return (
    <AuthShell registration>
      <div>
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-wb-green">{r.title}</h1>
          <p className="text-wb-muted mt-2">{r.subtitle}</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-wb-danger-bg text-wb-danger rounded-lg text-sm border border-wb-border">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="fullName" className={labelClass}>{r.fullName}</label>
            <input id="fullName" type="text" name="fullName" autoComplete="name" required value={formData.fullName} onChange={handleChange} className={inputClass} placeholder={r.fullNamePlaceholder} />
          </div>

          <div>
            <label htmlFor="userType" className={labelClass}>{r.userType}</label>
            <select id="userType" name="userType" value={formData.userType} onChange={handleChange} className={inputClass}>
              <option value="STUDENT">{r.student}</option>
              <option value="LECTURER">{r.lecturer}</option>
            </select>
          </div>

          <div>
            <label htmlFor="institutionalId" className={labelClass}>{idLabel}</label>
            <input id="institutionalId" type="text" name="institutionalId" required value={formData.institutionalId} onChange={handleChange} className={inputClass} placeholder={r.idPlaceholder(idLabel)} />
          </div>

          <div>
            <label htmlFor="email" className={labelClass}>{r.email}</label>
            <input id="email" type="email" name="email" autoComplete="email" required value={formData.email} onChange={handleChange} className={inputClass} placeholder={r.emailPlaceholder} />
          </div>

          <div>
            <label htmlFor="phoneNumber" className={labelClass}>{r.phone}</label>
            <input id="phoneNumber" type="tel" name="phoneNumber" autoComplete="tel" required value={formData.phoneNumber} onChange={handleChange} className={inputClass} placeholder={r.phonePlaceholder} />
          </div>

          <div>
            <label htmlFor="password" className={labelClass}>{r.password}</label>
            <input id="password" type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} required value={formData.password} onChange={handleChange} className={inputClass} placeholder={r.passwordPlaceholder} />
          </div>

          <div>
            <label htmlFor="confirmPassword" className={labelClass}>{r.confirmPassword}</label>
            <input id="confirmPassword" type="password" name="confirmPassword" autoComplete="new-password" required value={formData.confirmPassword} onChange={handleChange} className={inputClass} placeholder={r.confirmPlaceholder} />
          </div>

          <button type="submit" disabled={loading} className="w-full py-3 px-4 bg-wb-primary hover:bg-wb-primary-hover text-wb-on-primary font-medium rounded-lg transition-colors disabled:opacity-70 mt-6">
            {loading ? r.submitting : r.submit}
          </button>
        </form>

        <p className="text-center text-sm text-wb-muted mt-6">
          {r.haveAccount} <Link href="/auth/login" className="text-wb-green hover:underline font-medium">{r.login}</Link>
        </p>
      </div>
    </AuthShell>
  );
}

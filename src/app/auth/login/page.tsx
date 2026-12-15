"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { useI18n } from "@/components/preferences/preference-provider";
import { apiErrorText, serverText, useLocalizedText } from "@/components/preferences/localized-text";

export default function LoginPage() {
  return <Suspense fallback={<LoginFallback/>}><LoginForm /></Suspense>;
}
function LoginFallback() { const { t } = useI18n(); return <p className="p-8 text-center">{t.auth.login.loading}</p>; }

const inputClass = "w-full px-4 py-2 border border-wb-input bg-wb-surface text-wb-ink rounded-lg focus:ring-2 focus:ring-wb-green outline-none transition-all";

function LoginForm() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const l = t.auth.login;
  const notice = (l.notices as Record<string, string>)[searchParams.get("notice") ?? ""];
  const reason = (l.reasons as Record<string, string>)[searchParams.get("reason") ?? ""];
  const [formData, setFormData] = useState({ email: "", password: "" });
  // Messages follow a later language switch (resolved at render time).
  const [error, setError] = useLocalizedText();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resendMessage, setResendMessage] = useLocalizedText();

  async function resendConfirmation() {
    setLoading(true);
    setError("");
    setResendMessage("");
    try {
      const response = await fetch("/api/auth/resend", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email }),
      });
      const data = await response.json();
      if (!response.ok) { setError(apiErrorText(data, response.status, t => t.auth.login.resendFailed, t => t.auth.codes)); return; }
      setResendMessage(serverText(data.message, t => t.auth.login.resendAccepted));
    } catch {
      setError(t => t.common.connection);
    } finally {
      setLoading(false);
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) { setError(apiErrorText(data, res.status, t => t.auth.login.failed, t => t.auth.codes)); return; }
      window.location.assign(data.redirectTo);
    } catch {
      setError(t => t.common.connection);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div>
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-wb-green">{l.title}</h1>
          <p className="text-wb-muted mt-2">{l.subtitle}</p>
        </div>

        {(resendMessage || notice) && <div role="status" className="mb-6 p-4 bg-wb-pale text-wb-success-ink rounded-lg text-sm border border-wb-border">{resendMessage || notice}</div>}
        {(error || reason) && (
          <div role="alert" id="login-error" className="mb-6 p-4 bg-wb-danger-bg text-wb-danger rounded-lg text-sm border border-wb-border">
            {error || reason}
          </div>
        )}

        <form aria-busy={loading} onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-wb-ink mb-1">{l.email}</label>
            <input id="email" aria-describedby={error || reason ? "login-error" : undefined} type="email" name="email" autoComplete="username" required value={formData.email} onChange={handleChange} className={inputClass} placeholder={l.emailPlaceholder} />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label htmlFor="password" className="block text-sm font-medium text-wb-ink">{l.password}</label>
            </div>
            <div className="relative">
              <input id="password" aria-describedby={error || reason ? "login-error" : undefined} type={showPassword ? "text" : "password"} name="password" autoComplete="current-password" required value={formData.password} onChange={handleChange} className={inputClass} placeholder={l.passwordPlaceholder} />
              <button type="button" aria-pressed={showPassword} aria-label={showPassword ? l.hideLabel : l.showLabel} onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-wb-green hover:text-wb-ink text-sm font-medium">
                {showPassword ? l.hide : l.show}
              </button>
            </div>
          </div>

          <button type="submit" disabled={loading} className="w-full py-3 px-4 bg-wb-primary hover:bg-wb-primary-hover text-wb-on-primary font-medium rounded-lg transition-colors disabled:opacity-70 mt-6">
            {loading ? l.submitting : l.submit}
          </button>
        </form>
        <button type="button" disabled={loading || !formData.email.trim()} onClick={resendConfirmation} className="mt-4 text-sm text-wb-green hover:underline disabled:opacity-70">{l.resend}</button>

        <p className="text-center text-sm text-wb-muted mt-6">
          {l.noAccount} <Link href="/auth/register" className="text-wb-green hover:underline font-medium">{l.register}</Link>
        </p>
      </div>
    </AuthShell>
  );
}

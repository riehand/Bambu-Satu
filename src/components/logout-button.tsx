"use client";

import { useState } from "react";
import { useI18n } from "@/components/preferences/preference-provider";

export function LogoutButton() {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function logout() {
    setPending(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout failed");
      // Discard the client router's previously rendered protected pages.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Full navigation clears protected client router state after logout.
      window.location.assign("/auth/login?notice=logged-out");
    } catch {
      setError(true);
      setPending(false);
    }
  }
  return <div className="mt-6">
    <button type="button" disabled={pending} onClick={logout} className="wb-logout">{pending ? t.common.logout.pending : t.common.logout.action}</button>
    {error && <p role="alert" className="mt-2 text-sm text-wb-danger">{t.common.logout.failed}</p>}
  </div>;
}
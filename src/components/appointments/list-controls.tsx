"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/preferences/preference-provider";
import { dictionaries, type Dictionary } from "@/lib/i18n";

/** Label for a stored appointment status; the enum value itself is never translated. */
export function appointmentStatus(status: string, t: Dictionary = dictionaries.id) {
  return t.services.status[status] ?? status;
}
export function useAppointmentStatus() { const { t } = useI18n(); return (status: string) => appointmentStatus(status, t); }

export function useAppointmentFilter<T extends { status: string; scheduledEndAt: string }>(items: T[]) {
  const f = useI18n().t.services.filter;
  const [filter, setFilter] = useState("upcoming");
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const initial = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => { clearTimeout(initial); clearInterval(timer); };
  }, []);
  const visible = items.filter(item => {
    const past = ["COMPLETED", "CANCELLED", "REJECTED", "RESCHEDULED", "NO_SHOW"].includes(item.status) || (now !== null && new Date(item.scheduledEndAt).getTime() <= now);
    return filter === "all" || (filter === "history" ? past : !past);
  });
  const controls = <div role="group" aria-label={f.label} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBlock: 16 }}>
    {([["upcoming", f.upcoming], ["history", f.history], ["all", f.all]] as const).map(([value, label]) => <button key={value} className="wb-button secondary ph-button" type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
  </div>;
  return { visible, controls };
}

export function AppointmentPolicyNotice() {
  return <p className="wb-muted">{useI18n().t.services.policy}</p>;
}

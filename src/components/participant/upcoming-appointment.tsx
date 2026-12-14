"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/preferences/preference-provider";
import { useDateLabel } from "./ui";
type Appointment = { appointmentId: string; scheduledStartAt: string; scheduledEndAt: string; status: string; psychologist: { fullName: string } };
export function UpcomingAppointment() {
  const u = useI18n().t.participant.upcoming;
  const dateLabel = useDateLabel();
  const [state, setState] = useState<{ loading: boolean; failed: boolean; item: Appointment | null }>({ loading: true, failed: false, item: null });
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/appointments", { cache: "no-store", signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok || !body.success || !Array.isArray(body.data)) throw new Error("unavailable");
      const items = (body.data as Appointment[]).filter(item => ["CONFIRMED", "IN_PROGRESS"].includes(item.status) && new Date(item.scheduledEndAt).getTime() > Date.now()).sort((a,b) => a.scheduledStartAt.localeCompare(b.scheduledStartAt));
      if (!controller.signal.aborted) setState({ loading: false, failed: false, item: items[0] ?? null });
    }).catch(() => { if (!controller.signal.aborted) setState({ loading: false, failed: true, item: null }); });
    return () => controller.abort();
  }, []);
  return <section className="wb-card"><span className="wb-eyebrow">{u.eyebrow}</span><h2>{u.title}</h2>{state.loading ? <p role="status">{u.loading}</p> : state.failed ? <p role="status">{u.failed}</p> : state.item ? <><h3>{state.item.psychologist.fullName}</h3><p>{dateLabel(state.item.scheduledStartAt)}</p><p className="wb-footnote">{state.item.status === "IN_PROGRESS" ? u.inProgress : u.confirmed} · {u.access}</p></> : <p>{u.none}</p>}<div className="wb-actions"><Link href="/participant/appointments" className="wb-button secondary">{u.manage}</Link></div></section>;
}

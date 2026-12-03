"use client";

import { useEffect, useState } from "react";

export function appointmentStatus(status: string) {
  return ({ PENDING: "Menunggu persetujuan psikolog", REJECTED: "Ditolak", RESCHEDULED: "Dijadwalkan ulang", CONFIRMED: "Dikonfirmasi", IN_PROGRESS: "Berlangsung", COMPLETED: "Selesai", CANCELLED: "Dibatalkan", NO_SHOW: "Tidak hadir", REQUESTED: "Diajukan" } as Record<string, string>)[status] ?? status;
}

export function useAppointmentFilter<T extends { status: string; scheduledEndAt: string }>(items: T[]) {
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
  const controls = <div role="group" aria-label="Filter janji konsultasi" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBlock: 16 }}>
    {[["upcoming", "Mendatang"], ["history", "Riwayat"], ["all", "Semua"]].map(([value, label]) => <button key={value} className="wb-button secondary ph-button" type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
  </div>;
  return { visible, controls };
}

export function AppointmentPolicyNotice() {
  return <p className="wb-muted">Permintaan baru menunggu persetujuan psikolog. Peserta dapat membatalkan paling lambat 24 jam sebelum sesi; psikolog sebelum sesi dimulai dengan alasan. Ubah jadwal dilakukan melalui pembatalan dan pemesanan baru.</p>;
}

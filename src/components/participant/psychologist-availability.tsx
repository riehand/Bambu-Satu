"use client";
import { BackAction } from "@/components/back-navigation";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { consultationSessions, sessionStartsAt, type ConsultationSessionType } from "@/lib/psychologist/availability-config";

type PublicSlot = { availabilityId: string; date: string; sessionType: ConsultationSessionType; startTime: string; endTime: string; status: "AVAILABLE" };
type BookingContext = {
  latestAssessment: null | { assessmentSessionId: string; completedAt: string; reportId: string; reportStatus: string };
  canBook: boolean;
};

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(new Date(`${date}T12:00:00+07:00`));
}

export function PsychologistAvailability({ psychologistId, psychologistName, today }: { psychologistId: string; psychologistName: string; today: string }) {
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [context, setContext] = useState<BookingContext | null>(null);
  const [contextFailed, setContextFailed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [selected, setSelected] = useState<PublicSlot | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [note, setNote] = useState("");
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [contextReload, setContextReload] = useState(0);
  const bookingPending = useRef(false);

  useEffect(() => {
    if (!date) return;
    let active = true;
    void fetch(`/api/psychologists/${psychologistId}/availability?date=${date}`, { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("load-failed");
      if (active) setSlots(result.data as PublicSlot[]);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, psychologistId, reload]);

  useEffect(() => {
    let active = true;
    void fetch("/api/appointments/booking-context", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("context-failed");
      if (active) setContext(result.data as BookingContext);
    }).catch(() => { if (active) setContextFailed(true); });
    return () => { active = false; };
  }, [contextReload]);

  async function book(slot: PublicSlot) {
    if (uncertain || contextFailed || bookingPending.current || loading || failed || slot.date !== date || !context?.canBook || !context.latestAssessment || !consent) return;
    bookingPending.current = true;
    setBookingId(slot.availabilityId);
    setConsent(false);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          psychologistId,
          assessmentSessionId: context.latestAssessment.assessmentSessionId,
          reportId: context.latestAssessment.reportId,
          availabilityId: slot.availabilityId,
          reportConsent: true,
          ...(note.trim() ? { participantNote: note.trim() } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Pemesanan belum berhasil. Silakan muat ulang jadwal.");
      if (!result.data?.appointmentId || result.data.status !== "PENDING") throw new Error("Konfirmasi server belum dapat dipastikan.");
      setSlots((current) => current.filter(({ availabilityId }) => availabilityId !== slot.availabilityId));
      setSelected(null);
      setMessage("Permintaan janji tersimpan. Menunggu persetujuan psikolog.");
    } catch (cause) {
      // A lost response can follow a committed transaction. Never retry POST automatically.
      setUncertain(true);
      setError(cause instanceof Error ? cause.message : "Respons pemesanan belum dapat dipastikan.");
      try {
        const response = await fetch("/api/appointments", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) throw new Error("unavailable");
        const existing = result.data.find((item: { psychologist: { id: string }; reportId: string; scheduledStartAt: string; status: string }) =>
          item.psychologist.id === psychologistId && item.reportId === context.latestAssessment?.reportId &&
          new Date(item.scheduledStartAt).getTime() === sessionStartsAt(slot.date, slot.sessionType).getTime() &&
          ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(item.status));
        if (existing) {
          setError(""); setMessage("Permintaan janji telah tersimpan. Lihat daftar janji untuk status terbaru. Respons awal tidak diterima.");
          setSlots(current => current.filter(item => item.availabilityId !== slot.availabilityId)); setSelected(null);
        }
      } catch { /* Keep the uncertainty visible; no second mutation. */ }
    } finally {
      bookingPending.current = false;
      setBookingId(null);
    }
  }

  const available = new Map(slots.map((slot) => [slot.sessionType, slot]));
  return <section className="wb-card wb-availability" aria-labelledby="availability-title">
    <div className="wb-section-meta"><div><h2 id="availability-title">Jadwal yang tersedia</h2><p>Pilih tanggal untuk melihat sesi konsultasi. Waktu menggunakan Asia/Jakarta.</p></div><label className="wb-availability-date"><span>Tanggal</span><input type="date" min={today} value={date} disabled={bookingId !== null} onChange={(event) => { setSlots([]); setSelected(null); setConsent(false); setLoading(Boolean(event.target.value)); setFailed(false); setDate(event.target.value); }}/></label></div>
    <button className="wb-button secondary" type="button" disabled={!date || loading || bookingId !== null} onClick={() => { setSlots([]); setSelected(null); setConsent(false); setFailed(false); setLoading(true); setReload(value => value + 1); }}>Muat ulang jadwal</button>
    {!date ? <p role="status">Pilih tanggal untuk memuat jadwal.</p> : failed ? <p className="wb-muted" role="status">Jadwal belum dapat dimuat. Gunakan tombol muat ulang jadwal.</p> : loading ? <p className="wb-muted" role="status">Memuat jadwal...</p> : <>
      <p className="wb-muted wb-availability-day">{dateLabel(date)}</p>
      <div className="wb-availability-list">{consultationSessions.map(({ type, startTime, endTime }) => {
        const slot = available.get(type);
        return <div className="wb-availability-row" key={type}><div><strong>{type === "MORNING" ? "Pagi" : type === "AFTERNOON" ? "Siang" : "Sore"}</strong><small>{startTime}–{endTime} WIB</small></div>{slot ? <button className="wb-book-button" type="button" disabled={!context?.canBook || contextFailed || uncertain || bookingId !== null} aria-pressed={selected?.availabilityId === slot.availabilityId} onClick={() => { setSelected(slot); setConsent(false); setMessage(""); setError(""); }}>{selected?.availabilityId === slot.availabilityId ? "Sesi dipilih" : "Pilih sesi"}</button> : <span>Tidak tersedia</span>}</div>;
      })}</div>
    </>}
    {contextFailed ? <div><p className="wb-muted" role="status">Persyaratan pemesanan belum dapat dimuat.</p><button type="button" className="wb-button secondary" onClick={() => { setContextFailed(false); setContextReload(value => value + 1); }}>Muat ulang persyaratan</button></div> : context?.latestAssessment && !context.canBook ? <p className="wb-notice" role="status">Pemesanan memerlukan asesmen DASS-21 dan WEMWBS terbaru yang selesai serta laporan web yang valid. Kesiapan laporan atau layanan pemesanan belum dapat dipastikan. <Link href={`/participant/assessment/${context.latestAssessment.assessmentSessionId}/results`}>Buka hasil asesmen</Link></p> : null}
    {selected && <div className="wb-notice" role="region" aria-label="Tinjau pemesanan"><h3>Tinjau pemesanan</h3><p>{psychologistName}</p><p>{dateLabel(selected.date)} &middot; {selected.startTime}&ndash;{selected.endTime} WIB</p><p>Laporan: {context?.latestAssessment && new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(context.latestAssessment.completedAt))}. Slot dicadangkan setelah tersimpan; janji menunggu persetujuan psikolog.</p></div>}
    {selected && context?.canBook && <label className="wb-booking-note">Catatan untuk psikolog (opsional)<textarea maxLength={500} rows={3} value={note} disabled={bookingId !== null} onChange={event => setNote(event.target.value)} placeholder="Hal yang ingin Anda sampaikan sebelum sesi"/><small>{note.length}/500 karakter</small></label>}
    {selected && context?.canBook && context.latestAssessment && <label className="wb-report-consent"><input type="checkbox" checked={consent} disabled={bookingId !== null} onChange={(event) => setConsent(event.target.checked)}/><span>Saya setuju membagikan laporan asesmen terbaru yang selesai kepada {psychologistName} untuk konsultasi ini. Persetujuan ini khusus untuk laporan, psikolog, dan janji yang dibuat; dapat dicabut kapan saja.</span></label>}
    {context && !context.latestAssessment && <p className="wb-notice">Selesaikan asesmen DASS-21 dan WEMWBS sebelum membuat janji. <Link href="/participant/assessment">Mulai asesmen</Link></p>}
    {selected && <BackAction disabled={bookingId !== null} onClick={() => { setSelected(null); setConsent(false); }}>Kembali ke pilihan jadwal</BackAction>}
    {selected && <button className="wb-button" type="button" disabled={!consent || uncertain || bookingId !== null || loading || failed || contextFailed} onClick={() => void book(selected)}>{bookingId ? "Menyimpan janji..." : "Konfirmasi pemesanan"}</button>}
    {uncertain && <p className="wb-notice" role="status">Periksa <Link href="/participant/appointments">daftar janji</Link> sebelum memesan kembali. Pengiriman ulang pada halaman ini dinonaktifkan untuk mencegah janji ganda.</p>}
    {error && <p className="wb-error" role="alert">{error}</p>}
    {message && <p className="wb-success" role="status">{message} <Link href="/participant/appointments">Lihat janji konsultasi</Link></p>}
  </section>;
}

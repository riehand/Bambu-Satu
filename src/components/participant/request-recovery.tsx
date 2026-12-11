"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
export function RequestRecovery() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <section className="wb-card" role="status" aria-busy={pending}>
    <h1>Halaman belum dapat dimuat.</h1>
    <p>Layanan sementara tidak tersedia. Jawaban yang sudah tersimpan tetap aman. Anda tidak perlu mengulang asesmen.</p>
    <button className="wb-button" disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? "Memuat ulang?" : "Coba lagi"}</button>
    <Link className="wb-button secondary" href="/participant/history">Buka riwayat asesmen</Link>
  </section>;
}

# Web-Based Report Refactoring ? Phase 1

Status: implementasi lokal selesai; integrasi gateway hosted **menunggu persetujuan patch SQL**. Tidak ada hosted SQL, deployment, aktivasi instrumen, commit, atau push pada pekerjaan ini.

## Perilaku yang diimplementasikan

- Hasil peserta menggunakan halaman/visualisasi existing: tanggal selesai, skor dan kategori DASS, total WEMWBS, penjelasan, disclaimer nondiagnostik, tautan riwayat dan psikolog. Skor dibaca dari hasil resmi tersimpan, tidak dihitung ulang oleh reader.
- Tombol generation/download PDF dihapus dari perjalanan utama peserta dan psikolog. Riwayat existing tetap membuka **Lihat hasil** tanpa memeriksa status PDF.
- Kesiapan web diturunkan dari sesi selesai, tanggal selesai, skor tersimpan dalam rentang valid, kepemilikan dan pasangan report/session. Status PDF PENDING tetap PENDING; tidak ada update status palsu.
- Booking dan standalone consent pada service tidak lagi mensyaratkan artifact PDF. Latest-assessment, persetujuan eksplisit, psikolog aktif, lock peserta/slot, transaksi atomik dan unique-slot guard tetap dipertahankan.
- Pembacaan psikolog membawa appointmentId dari UI sampai API/gateway, memeriksa scope serta consent aktif, mencatat ACCESSED, dan mengembalikan respons private/no-store. Super Admin ditolak. Payload tidak memuat jawaban mentah atau path Storage.
- Runtime restricted menggunakan `wb_guard.web_report` untuk proyeksi terotorisasi, bukan membuka akses tabel asesmen bagi psikolog.
- Chatbot Stage 2?6 ditinjau: reader/contract/consent/disclosure tidak memerlukan GENERATED. Field status PDF pada contract dipertahankan untuk kompatibilitas; tidak dijadikan eligibility. Implementasi dan objek chatbot tidak diubah/diaktifkan.

## File pekerjaan ini

- `src/components/participant/results.tsx`
- `src/app/participant/assessment/[sessionId]/results/page.tsx`
- `src/components/participant/psychologist-availability.tsx`
- `src/components/participant/appointment-center.tsx`
- `src/components/psychologist/appointment-list.tsx`
- `src/components/psychologist/shared-report.tsx`
- `src/app/api/reports/[reportId]/route.ts`
- `src/lib/appointments/service.ts`
- `src/lib/appointments/runtime.ts`
- `src/lib/reports/web-readiness.ts` (baru)
- `src/lib/dal/context.ts`
- `src/app/help/page.tsx`, `src/app/privacy/page.tsx`
- `.env.example`
- `deployment/hosted/web-report-patch.sql` (baru, belum dieksekusi hosted)
- `tests/appointment-service.test.ts`, `tests/appointment-api.test.ts`, `tests/report-authorization.test.ts`
- `tests/web-report-sql.test.ts` (baru), `tests/visual/main.tsx`
- Dokumen ini.

Perubahan Edge Worker, pengujian environment/registrasi, dan file Chatbot yang sudah ada sebelum pekerjaan ini tetap dipertahankan; tidak dianggap sebagai hasil refactoring ini.

## Patch hosted yang diperlukan

`deployment/hosted/web-report-patch.sql` memperbarui empat fungsi existing:

1. `wb_guard.booking_report_ready(uuid)`: kesiapan dari sesi/skor/owner, tanpa artifact.
2. `wb_guard.book_appointment(...)`: menghapus syarat PDF; seluruh booking lock dan penulisan appointment/consent tetap.
3. `wb_guard.grant_consent(...)`: laporan selesai milik sendiri; menambah pemeriksaan kesesuaian session appointment.
4. `wb_guard.appointment_views(uuid)`: discovery laporan web setelah consent, tanpa GENERATED/artifact.

Menambahkan `wb_guard.web_report(uuid,uuid)` dengan pola otorisasi existing (owner, role, appointment, consent/revoke/expiry, lock, audit), mengembalikan skor resmi saja. Menggunakan owner NOLOGIN existing `wb_pdf_access` dan RLS yang sudah ada; nama role/GUC historis `pdf_*` tetap digunakan untuk scope laporan, bukan ketergantungan worker/Storage. Tidak mengubah `wb_pdf.authorize`, kebijakan PDF, tabel, migration ledger, schema Flutter, atau grants tabel runtime.

Patch memakai satu transaksi dengan timeout, pemeriksaan hash body empat fungsi terhadap paket gateway yang ditinjau, penolakan benturan fungsi baru, dan pemeriksaan membership operator. Membership operator sementara dilepas sebelum COMMIT. Tidak idempotent: jangan jalankan ulang atau melewati guard drift.

### Urutan eksekusi setelah persetujuan terpisah

1. Verifikasi target `bofoowyzlnfhwcstlmgp` lewat koneksi operator privat/TLS. Simpan definisi/owner/ACL empat fungsi dan membership operator sebelum perubahan secara privat untuk pemulihan. Pastikan backup/recovery yang disetujui tersedia.
2. Tinjau patch dan effective privileges operator. Jangan memakai login aplikasi atau melewati error hash/membership; jika drift terdeteksi, berhenti dan bandingkan definisi aktual.
3. Dengan koneksi operator yang sudah dikonfigurasi privat, jalankan `psql -X -v ON_ERROR_STOP=1 -f deployment/hosted/web-report-patch.sql`. Jangan memasukkan URL/password ke command line/log dan jangan menjalankan ulang paket gateway/migration historis.
4. Verifikasi owner, EXECUTE hanya untuk website_runtime pada fungsi baru, RLS tetap aktif, membership sementara hilang; lakukan acceptance peserta/psikolog dengan laporan sah dan grant/revoke nyata. Perubahan ini belum membuktikan acceptance hosted.
5. Jika transaksi gagal, jalankan ROLLBACK/putus koneksi dan periksa bahwa definisi tetap semula. Jika rollback operasional diperlukan setelah COMMIT, pulihkan empat definisi/ACL tersimpan dan versi aplikasi secara terkoordinasi; cabut EXECUTE fungsi web baru jika tidak digunakan. Jangan reset database atau menghapus data laporan/booking.

## Runtime dan PDF legacy

- `.env.example` mengosongkan URL/token worker PDF dan menjelaskan sifat opsionalnya. `.env.local` tidak disentuh.
- Signer, Supabase Auth dan DATABASE_URL restricted tetap diperlukan. Bootstrap DAL tidak membutuhkan konfigurasi worker.
- Komponen/API generation/download, renderer, Storage dan worker legacy dipertahankan, **tidak dihapus atau dilemahkan**. Tidak ditautkan dari UI utama; endpoint legacy masih ada dan tetap memerlukan otorisasi serta artifact PDF. Tanpa konfigurasi worker, generation tidak tersedia. Tidak ada mesin atau pipeline klinis yang diaktifkan.
- Next.js tetap satu source code untuk `npm run dev` dan deployment; tidak memerlukan Docker/worker lokal untuk laporan web.

## Validasi aktual

- TypeScript `npm.cmd exec -- tsc --noEmit`: PASS.
- ESLint `npm.cmd run lint`: PASS.
- `npm.cmd run build`: PASS (42 halaman dihasilkan).
- Full Vitest satu kali: **711/711, 56 file PASS**. Setelah itu, pengujian tambahan terarah pada scope API, seluruh penolakan consent web, dan SQL lokal: **42/42, 3 file PASS**. Full suite tidak diulang.
- Tes service booking: valid completed report dengan PDF PENDING berhasil; skor hilang ditolak sebelum reservasi. Tes unduhan legacy tetap memerlukan PDF.
- Tes web: owner/ID mismatch, skor invalid, revocation, expiry, appointment scope, Super Admin denial, no-store dan audit. Skenario keamanan unduhan existing tidak dihapus.
- Dua tes SQL PGlite mengompilasi lima definisi fungsi, memeriksa penolakan laporan tidak tersedia dan batas patch. Konflik alias/variabel PL/pgSQL ditemukan dan diperbaiki. Ini **bukan** acceptance RLS/role atau transaksi booking hosted; identity stubs hanya berada dalam database tes lokal.
- Seluruh tes chatbot pada full regression PASS. Tidak mengubah contract/disclosure Stage 2?6.
- `git diff --check`: PASS (peringatan normalisasi CRLF pada perubahan existing bukan error whitespace).
- Tidak menjalankan browser acceptance hosted karena gateway web baru belum diterapkan. Tidak mengklaim booking/consent atau tampilan psikolog hosted sudah WORKING setelah refactoring.

## Blocker dan langkah berikutnya

- Persetujuan penerapan patch gateway, kemudian verifikasi dengan restricted runtime dan consent nyata; sebelum patch, hosted tetap memakai aturan booking PDF lama dan endpoint web psikolog baru belum tersedia.
- Asesmen baru tetap menunggu bukti persetujuan penggunaan/publikasi DASS-21 dan WEMWBS. Tidak membuat skor, appointment, consent, atau approval fiktif.
- Langkah implementasi berikutnya: terapkan patch setelah disetujui, lalu acceptance browser laporan resmi ? booking ? consent grant/revoke ? akses psikolog. Aktivasi asesmen/deployment berada di luar fase ini.

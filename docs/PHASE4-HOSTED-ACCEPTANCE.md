# Phase 4 hosted acceptance - 3 Desember 2026

**Keputusan: PHASE 4 COMPLETE untuk cakupan acceptance yang disepakati (hosted + fixture lokal untuk lintas pemilik).** Ini bukan klaim seluruh pemeriksaan telah dilakukan pada hosted atau persetujuan deployment. Batas bukti hosted tetap dicantumkan di bawah.

Pengujian menggunakan browser Microsoft Edge headless melalui Playwright pada `http://localhost:3000`, Auth Supabase hosted, Edge signer, dan DAL `website_runtime`. Dua akun sintetis terkonfirmasi dipakai; credential hanya dibaca dari file privat di luar Git, session hanya di memori. Tidak memakai mock, SQL mutation langsung, owner/service-role, atau Docker.

## Prasyarat aktual

- Login peserta dan psikolog melalui UI: HTTP 200. Dashboard termuat.
- Akun peserta sudah memiliki satu riwayat dan laporan resmi eligible: booking-context HTTP 200, `canBook=true`, laporan web HTTP 200, status PDF `PENDING`.
- Laporan existing digunakan kembali. Tidak membuat asesmen/hasil/score langsung, tidak menggunakan kuota untuk asesmen tambahan, tidak menerbitkan instrumen atau mengaktifkan PDF Worker.
- API quota: HTTP 200, dua kuota tersisa dan tidak ada sesi in-progress. Halaman pengantar dapat dimuat. Ini bukan bukti acceptance pengisian questionnaire baru atau persetujuan lisensi konten.

## Hasil hosted nyata

| Skenario | Status | Bukti yang dieksekusi |
|---|---|---|
| A - booking | PASS | Pilih jadwal melalui UI, tombol konfirmasi disabled sebelum checkbox consent, POST 201/PENDING, session null, slot tidak lagi tersedia, report scoped psikolog ditolak 403 sebelum approval. |
| B - approval | PASS untuk alur UI/API | Psikolog menerima lewat dialog; kedua UI menampilkan CONFIRMED; UI psikolog berubah tanpa full reload; session ID tersedia dan tetap sama saat retry ACCEPT; akses laporan scoped HTTP 200. Kardinalitas fisik tabel tidak dihitung langsung pada hosted. |
| C - pembatalan peserta | PASS untuk transaksi dan consent | CANCEL via UI untuk jadwal >24 jam; persistensi CANCELLED, slot tersedia lagi dan berhasil dipesan ulang; consent janji berakhir; standalone consent tetap mengizinkan laporan. Standalone kemudian direvoke dan akses ditolak. |
| D - rejection | PASS | REJECT via UI; kedua UI menampilkan Ditolak; session null; consent berakhir; slot tersedia; retry REJECT diterima; ACCEPT sesudah REJECT ditolak 409. |
| E - pembatalan psikolog | PASS | Tanpa alasan ditolak 422; alasan sah via dialog menghasilkan CANCELLED, alasan/actor/timestamp tersimpan, slot pulih dan consent berakhir. |
| F - cutoff | PASS | UI tidak menyediakan tombol pembatalan peserta untuk jadwal <24 jam. POST langsung tetap ditolak 409/CANCELLATION_DEADLINE_PASSED dan status tetap PENDING. Cleanup oleh psikolog berhasil. Batas tepat 24 jam diuji lokal, bukan jam hosted yang dimanipulasi. |
| G - reschedule | PASS | Dialog membatalkan janji, redirect ke jadwal psikolog, pemesanan pengganti melalui UI menghasilkan PENDING; pengganti dibatalkan saat cleanup. |
| H - authorization | Hosted PASS untuk akun tersedia; lintas pemilik LOCAL PASS / hosted NOT TESTED | Peserta ACCEPT/REJECT ditolak 403; anonim 401; cross-origin 403; reaktivasi janji rejected/cancelled 409. Fixture lokal membuktikan peserta lain dan psikolog tidak ditugaskan ditolak membaca/mengubah appointment serta mengakses laporan. Tidak tersedia akun tambahan hosted; alternatif lokal secara eksplisit disetujui pengguna. |

Pemeriksaan tambahan PASS: delapan janji uji terlihat terminal pada dashboard peserta dan psikolog; semua consent janji tetap tidak aktif. ACCEPT dan REJECT terhadap janji CANCELLED ditolak 409/APPOINTMENT_STATE_CONFLICT tanpa perubahan status/session. Bukti dicatat pada `.tmp/phase4-authorization-final.json`. Persistensi pembatalan dan consent juga diperiksa lewat API aplikasi terautentikasi.

## Concurrency dan retry

- Dua browser context/request connections terpisah, akun peserta sintetis yang sama, satu slot: **201 + 409/SLOT_ALREADY_BOOKED**. Pembacaan ulang menunjukkan tepat satu appointment aktif pada slot tersebut. Bukan load test dan bukan uji dua pemilik berbeda.
- ACCEPT psikolog bersamaan dengan CANCEL peserta: **409/APPOINTMENT_STATE_CONFLICT + 200**. Final CANCELLED, consent berakhir, slot pulih, projection session null. Ini hasil serialisasi yang sah ketika pembatalan menang.
- Retry ACCEPT mempertahankan session ID; retry CANCEL/REJECT berhasil tanpa mengaktifkan ulang janji.
- Jumlah baris audit hosted belum dibaca: tidak tersedia API audit-count untuk akun uji. Tidak menambah endpoint diagnostik atau memakai credential operator. Assertion SQL lokal restricted membuktikan satu event EXPIRED setelah CANCEL dua kali, tetapi tidak diklaim sebagai bukti cardinality hosted.

## Interupsi dan cleanup

Run pertama terputus pada skenario cutoff; timestamp bukti melintasi sekitar 21 jam. Penyebab spesifik timeout tidak terekam, sehingga tidak ditetapkan sebagai defect aplikasi. Jadwal cutoff tersebut sudah lampau ketika dilanjutkan. Status aktual dibaca lebih dahulu; psikolog menolak pending fixture lewat UI (REJECTED), consent berakhir, slot lampau sengaja tidak dibuka kembali sesuai business rule.

Cleanup akhir terverifikasi: delapan janji uji berakhir (enam CANCELLED, dua REJECTED), seluruh consent janji berakhir, dan standalone grant uji dicabut. Ketersediaan tanggal 4 dan 13 Desember dikembalikan melalui API aplikasi (HTTP 200); slot lampau 3 Desember tetap terkunci sesuai aturan. Tidak ada janji uji aktif yang tersisa.

Cleanup final dicatat dalam `.tmp/phase4-lifecycle-hosted.json` dan `.tmp/phase4-lifecycle-resume.json` (ignored). Audit dan riwayat janji tidak dihapus. Tidak ada perubahan pada data akun riil, Flutter, Auth, Storage, gateway atau migration.

## Validasi dan perubahan kode

- 26/26 tes terarah PASS: `tests/appointment-service.test.ts` (17), `tests/web-report-sql.test.ts` (9).
- Setelah penambahan assertion audit retry, file SQL dijalankan ulang: 9/9 PASS.
- Penutupan H: fixture diperluas dengan satu peserta lokal lain (psikolog lain sudah tersedia), tanpa menambah framework. ACCEPT/REJECT/CANCEL ditolak SQLSTATE 42501; appointment_views kosong, SELECT appointment tidak melihat baris, web_report ditolak, termasuk saat janji CONFIRMED. Status pemilik tetap PENDING/CONFIRMED. Pengujian ulang file SQL: 9/9 PASS; TypeScript/lint/diff-check PASS.
- TypeScript `tsc --noEmit`, ESLint file SQL test, dan `git diff --check`: PASS.
- Tidak mengulang full regression/build atau lifecycle SQL hosted.
- Tidak ada defect aplikasi yang terbukti pada skenario yang selesai. Perubahan kode acceptance terbatas ke `tests/web-report-sql.test.ts`: fixture operator meniru membership Supabase yang direview, dan assertion satu expiry audit setelah retry. Identitas/HMAC, grants dan RLS asli tetap digunakan untuk assertion bisnis; privilege setup hanya menyiapkan database ephemeral lokal.
- File laporan baru: `docs/PHASE4-HOSTED-ACCEPTANCE.md`. Harness dan bukti browser berada di `.tmp/`, tanpa password/token/scores.

## Batas cakupan dan Git

- Sesuai instruksi terakhir, ketiadaan akun tambahan tidak memblokir penutupan acceptance: H lintas pemilik diuji lokal. Hosted lintas pemilik tetap NOT TESTED, bukan hosted PASS. Tidak ada provisioning akun baru.
- Cardinality audit/session fisik hosted tetap NOT TESTED. Bukti hosted adalah DTO session ID stabil setelah retry dan hasil transaksi yang konsisten; jumlah satu session dan satu event expiry dibuktikan di fixture SQL restricted lokal. Tidak memakai privilege tambahan untuk menutup celah observabilitas ini.
- Branch `riehand_branch`; seluruh perubahan sebelumnya dipertahankan, termasuk lifecycle SQL yang sudah diterapkan. Tidak commit/push/deploy.
- Rekomendasi commit (belum dijalankan): `feat: complete appointment approval and cancellation lifecycle`.

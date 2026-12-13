# Phase 9 Sprint 3 — Psychologist Profile and Management Readiness (P9-05)

Tanggal: 13 Desember 2026. Branch `feat/phase9-sprint3-psychologist-management`, dibuat dari checkpoint Sprint 2 `d10873a` (`feat(phase9): add dedicated assessment instrument introductions`), di atas Sprint 1 `ee4f97b`. Perubahan Sprint 3 **belum di-commit**. Tidak ada push, merge, deployment, perubahan environment, schema, migration, privilege, atau data production.

## Requirement dan feedback

- Feedback prototype: siap bekerja dengan lebih banyak psikolog.
- Pengguna: editor profil profesional bercampur dengan ringkasan dashboard; diminta menu dan halaman profil tersendiri.
- Carry-forward Sprint 1/2: filter direktori psikolog hilang ketika peserta kembali dari halaman detail.

## A. Halaman profil khusus

- Route baru **`/psychologist/profile`** (`src/app/psychologist/profile/page.tsx`). Dilindungi proxy existing (`/psychologist/:path*`) dan `requirePageRole("PSYCHOLOGIST")`. Peran lain di-redirect ke dashboard masing-masing; sesi tidak valid ke login.
- Loader `loadOwnPsychologistProfile()` (`src/lib/psychologist/profile-page.ts`) membaca profil **hanya** untuk ID profil sesi terverifikasi. Tidak ada parameter route/query yang menyebut psikolog. Kegagalan sementara menjadi state `unavailable` (bukan editor kosong yang bisa menimpa profil).
- Editor existing (`PsychologistProfileEditor`) dan API existing (`PATCH /api/psychologist/profile`, owner dari sesi) dipakai ulang. Editor **dipindahkan**, tidak diduplikasi: dashboard tidak lagi memuat atau merender editor.
- Halaman menampilkan nama tampilan dan peran saja. Email, telepon, NIM/NIP tidak ditampilkan.

### Navigasi sebelum dan sesudah

| Sebelum | Sesudah |
| --- | --- |
| Sidebar: Ringkasan `#overview`, Janji `#appointments`, Ketersediaan `#availability`, Profil profesional `#profile`, Bantuan | Ringkasan `/psychologist/dashboard#overview`, Janji `/psychologist/dashboard#appointments`, Ketersediaan `/psychologist/dashboard#availability`, **Profil saya `/psychologist/profile`**, Bantuan |
| Anchor `#…` hanya berfungsi di dashboard | Semua link berupa route lengkap; berfungsi dari setiap halaman psikolog |
| Tidak ada state aktif | `aria-current="page"` + style aktif (Ringkasan di dashboard, Profil saya di halaman profil); breadcrumb header mengikuti halaman |
| Mobile: nav scroll horizontal, item terakhir di luar layar | Mobile: nav wrap ke dua baris; seluruh item, termasuk Profil saya, terlihat |
| Dashboard: editor profil di bagian bawah | Dashboard: ringkasan operasional (konsultasi, janji, ketersediaan) + tautan "Buka Profil saya" |

Back link halaman profil: "Kembali ke ringkasan" → `/psychologist/dashboard#overview` (tujuan tetap). Direct entry dan refresh diuji.

## B. Pengalaman mengedit profil

| State | Perilaku |
| --- | --- |
| Memuat | Suspense fallback "Memuat profil..." dan `src/app/psychologist/loading.tsx` existing |
| Profil dimuat | Status "Semua perubahan tersimpan."; tombol Simpan nonaktif sampai ada perubahan |
| Kosong / tidak lengkap | "Profil profesional Anda belum diisi…" bila belum ada profil; ringkasan kelengkapan "n dari 8 informasi terisi" + daftar yang belum diisi. Semua field tetap opsional; tidak ada field wajib baru. |
| Perubahan belum disimpan | Status "Ada perubahan yang belum disimpan.", penanda "Diubah" per field (aria-hidden; status live menyampaikannya), tombol "Batalkan perubahan" |
| Menyimpan | Field dikunci, tombol "Menyimpan…" `aria-busy`, satu PATCH; klik/submit berulang diabaikan (ref guard) |
| Berhasil | Hanya setelah respons `success` berisi objek profil lengkap yang valid. Form dan baseline diganti nilai yang dinormalisasi server. Pesan "Profil tersimpan. Peserta akan melihat informasi terbaru di direktori." |
| Validasi | Validasi Zod existing di client. Error per field (`aria-invalid`, `aria-describedby`), fokus ke field pertama yang salah, tidak ada request. Server 422 juga ditampilkan tanpa klaim sukses. |
| Gagal sementara | Isian tetap, alert + "Coba simpan lagi" (submit ulang). Timeout 15 detik. 401 → pesan sesi berakhir. 200 tanpa profil valid → "belum dapat dikonfirmasi". |
| Keluar saat belum tersimpan | `beforeunload` native untuk reload/close; konfirmasi untuk link internal (sidebar, back link). Membatalkan konfirmasi mempertahankan isian. |

Perbaikan perilaku lama: editor sebelumnya diam-diam memotong area fokus/bahasa ke 20 baris pertama, menganggap `success: true` sebagai sukses tanpa memeriksa data, dan tidak membedakan tersimpan vs belum tersimpan.

Copy editor dikumpulkan dalam objek `COPY`; nav psikolog dalam `PSYCHOLOGIST_NAV`. Style memakai token `--wb-*` dengan fallback agar Sprint 4 dapat memetakan tema.

## C. Direktori peserta: pemulihan filter

- `src/lib/psychologist/directory-state.ts`: `parseDirectoryState` hanya menerima `page` (1–10000), `focus` dan `language` (trim, whitespace digabung, karakter kontrol dibuang, maks. 50 karakter — sama dengan batas API). Parameter lain (`returnTo`, `next`, dll.) diabaikan. Nilai tidak valid dinormalisasi ke default.
- Link detail membawa state: `/participant/psychologists/<id>?focus=…&language=…&page=…`. Halaman detail mem-parse state yang sama dan `BackLink` menuju `/participant/psychologists?…`. State tersimpan di URL, sehingga refresh dan direct entry tetap benar.
- `BackLink` menerima `search` opsional yang hanya ditambahkan ke tujuan internal tetap dan hanya bila cocok dengan pola query ter-encode. Tidak ada return URL bebas.
- Tanpa state sebelumnya: kembali ke `/participant/psychologists`.
- Sorting: tidak ada parameter sorting yang didukung (urutan server tetap nama, id), jadi tidak ada yang perlu dipulihkan.
- Unavailable vs kosong: kegagalan loader menampilkan `ServiceUnavailable`; hasil filter kosong menampilkan "Tidak ada profil yang ditampilkan". Keduanya tidak tercampur (diuji).
- Defect: teks jumlah hasil berisi karakter rusak `?` diganti "· Waktu jadwal dalam WIB", dan memakai "n psikolog aktif" saat tanpa filter.
- Data profil tetap berasal dari `listPsychologists`/`getPsychologistById` (atau gateway `wb_guard.psychologist_directory` pada runtime terbatas): hanya akun `PSYCHOLOGIST` aktif, field profesional saja. Markup dipindah ke komponen presentasional `psychologist-directory.tsx`; tidak ada fetch profil di client dan tidak ada profil buatan.

## D. Kesiapan manajemen psikolog

Audit workflow existing (tanpa perubahan privilege):

| Area | Temuan | Tindakan |
| --- | --- | --- |
| Provisioning akun | Akun dibuat melalui Supabase Auth; role `PSYCHOLOGIST` hanya diberikan melalui proses database administrator tepercaya ([AUTH-MIGRATION.md](AUTH-MIGRATION.md)). Website tidak punya endpoint role assignment. | Dipertahankan. Tidak ada self-registration psikolog. |
| Profil profesional | Dibuat otomatis (upsert) saat psikolog pertama kali menyimpan; semua field opsional. | Halaman profil khusus + ringkasan kelengkapan. |
| Kelengkapan | Super Admin sudah memantau profil/kelengkapan di tab Psikolog ([PHASE6](PHASE6-SUPERADMIN-MANAGEMENT.md)). | Tidak diubah. |
| Aktivasi/penonaktifan | Super Admin dapat menonaktifkan/mengaktifkan psikolog dengan alasan dan konfirmasi; role tidak dapat diubah. | Tidak diubah. |
| Visibilitas direktori | Hanya `role = PSYCHOLOGIST` dan `isActive`. Psikolog aktif tanpa profil tetap tampil sebagai "Psikolog" tanpa ringkasan. | Didokumentasikan; profil kosong kini dijelaskan di halaman profil. |
| Ketersediaan & janji | Per psikolog dari sesi; appointment ownership dari server. | Tidak diubah; regresi browser lulus. |
| Defect terkonfirmasi | Mojibake direktori; nav anchor rusak di luar dashboard; truncation diam-diam; sukses tanpa verifikasi data; filter hilang dari detail. | Diperbaiki (lihat A–C). |

### Proses menambahkan psikolog baru (operator)

1. Kemitraan institusional dan verifikasi kredensial profesional dilakukan di luar aplikasi.
2. Calon psikolog mendaftar/akun dibuat melalui alur Supabase Auth resmi dan mengonfirmasi email.
3. Operator database tepercaya menetapkan `role = PSYCHOLOGIST` dan memastikan `is_active = true` pada `public.users` melalui proses administrator yang sudah disetujui (bukan melalui website, bukan oleh Super Admin aplikasi). Catat perubahan pada log operasional.
4. Psikolog masuk, membuka **Profil saya**, mengisi informasi profesional, lalu mengatur **Ketersediaan**.
5. Super Admin memverifikasi di tab Psikolog: status aktif, kelengkapan profil, jumlah slot. Penonaktifan dilakukan dari tab Pengguna & peran bila diperlukan.
6. Peserta melihat psikolog di direktori setelah akun aktif; booking mengikuti aturan existing.

Tidak ada akun yang dibuat dan tidak ada record production yang diubah dalam sprint ini.

## Batas otorisasi yang dipertahankan

Supabase Auth dan active-profile; `requirePageRole`/`requireApiRole`; owner profil dari sesi (`psychologistApi` → `actor.id`), payload `.strict()` menolak `userId`/`role`; same-origin dan JSON untuk mutation; runtime terbatas, DAL bertanda tangan, RLS, HMAC, TLS; aturan asesmen, skoring, kuota, imutabilitas; booking/konsultasi; akses laporan web; pemisahan consent psikolog dan chatbot `LATEST_CONSENTED`; audit. Tidak ada perubahan pada file API, service, SQL, atau policy.

## Hasil verifikasi aktual

Browser test memakai harness Vite loopback `127.0.0.1:4173`, Microsoft Edge headless, respons API mock dan fixture sintetis. Harness kini melayani path nyata `/participant/psychologists…` sehingga klik link, refresh, dan direct entry adalah navigasi dokumen sungguhan. **Bukan hosted acceptance dan tidak menyentuh database.** Persistensi "setelah reload" pada harness disimulasikan dengan sessionStorage harness; persistensi nyata adalah upsert service existing yang sudah diuji.

| Langkah (berurutan) | Hasil |
| --- | --- |
| Targeted Vitest (`directory-state`, `psychologist-profile-page`, `psychologist-api`) | 27/27 PASS |
| Targeted browser `phase9-psychologist.spec.ts` | Awal 9 gagal karena locator (lihat catatan), setelah perbaikan **22/22 PASS** |
| `prisma generate` | PASS |
| Full `npm.cmd test` (sekali) | **72 file, 892/892 PASS** (871 sebelumnya + 21 baru) |
| Full browser suite, 14 spec (run pertama) | 215/216 PASS. 1 gagal: `report-workflow.spec.ts:141`, test usang pre-existing (lihat bawah) |
| Setelah test laporan web diperbarui: `report-workflow` + `feature-completion` | 16/16 PASS |
| Full browser suite, 14 spec (run ulang) | **216/216 PASS** |
| `npm.cmd run build:vercel` | PASS; 46/46 static pages, termasuk `/psychologist/profile`. Diagnostic fail-closed prerender sama seperti sprint sebelumnya |
| `tsc --noEmit`, `npm.cmd run lint`, `git diff --check` | PASS |

Catatan:
- **Kegagalan `report-workflow` sudah ada sebelum Sprint 3.** Test mengharapkan link "Unduh laporan PDF" di daftar janji psikolog, tetapi sejak commit `6ab6df9` (refactor laporan web) `appointment-list.tsx` merender `SharedReport` web, bukan link PDF. File tersebut tidak diubah di Sprint 3, dan spec ini tidak termasuk regression Sprint 1/2. Atas persetujuan pemilik, test diperbarui ke perilaku laporan web tanpa melemahkan cakupan: hanya dua janji `AVAILABLE` yang menampilkan "Lihat laporan bersama"; tiga status lain tanpa aksi; tidak ada link PDF, transfer unduhan, atau Blob URL; setiap request ter-scope `/api/reports/<id>?appointmentId=<janji>`; penolakan 403 menampilkan alert tanpa detail server dan tanpa laporan; percobaan ulang setelah izin tersedia menampilkan ringkasan; tutup menghapus ringkasan.
- Kegagalan awal spec baru: (1) `aria-label="Area fokus"` pada kartu direktori bentrok dengan input filter → locator diganti role textbox; (2) penanda "Diubah" di dalam `<label>` mengubah nama aksesibel field saat diedit → **diperbaiki di UI** dengan `aria-hidden`. Setelah screenshot, nav mobile ternyata menyembunyikan "Profil saya" di luar layar → **diperbaiki di CSS** dan test diperketat menjadi `toBeInViewport`.
- `tests/local-website/booking-consent.spec.ts` diperbarui ke halaman profil baru; **tidak dijalankan** (butuh stack lokal Auth/database nyata).

Log lokal (ignored): `.tmp/phase9-sprint3-vitest.log`, `.tmp/phase9-sprint3-browser.log`, `.tmp/phase9-sprint3-build.log`.

## File yang diubah

| File | Perubahan |
| --- | --- |
| `src/app/psychologist/profile/page.tsx` (baru) | Route profil khusus |
| `src/lib/psychologist/profile-page.ts` (baru) | Loader profil milik sesi |
| `src/components/psychologist/profile-view.tsx` (baru) | Isi halaman profil (akun + editor/unavailable) |
| `src/components/psychologist/dashboard-view.tsx` (baru) | Isi dashboard tanpa editor |
| `src/app/psychologist/dashboard/page.tsx` | Tidak memuat/merender editor profil |
| `src/components/psychologist/profile-editor.tsx` | State dirty/saving/saved/error, validasi per field, retry, guard keluar |
| `src/components/workspace-shell.tsx`, `workspace-shell.css` | Nav route lengkap, Profil saya, state aktif, nav mobile wrap |
| `src/app/psychologist/psychologist.css` | Style profil, akun, alert, tombol sekunder |
| `src/lib/psychologist/directory-state.ts` (baru) | Validasi/normalisasi state URL direktori |
| `src/components/participant/psychologist-directory.tsx` (baru) | View direktori/detail presentasional |
| `src/app/participant/psychologists/page.tsx`, `[psychologistId]/page.tsx` | Memakai state tervalidasi dan view baru |
| `src/components/back-navigation.tsx` | `search` opsional tervalidasi |
| `tests/directory-state.test.ts`, `tests/psychologist-profile-page.test.ts` (baru) | 21 unit test |
| `tests/browser/phase9-psychologist.spec.ts` (baru) | 22 skenario browser |
| `tests/visual/main.tsx`, `next-navigation.ts` | Route harness direktori, view profil/dashboard, fixture sintetis |
| `tests/local-website/booking-consent.spec.ts` | Alur profil baru (tidak dijalankan) |
| `tests/browser/report-workflow.spec.ts` | Test psikolog diperbarui ke laporan web (test usang sejak `6ab6df9`) |

## Screenshot sintetis

![Profil saya, 1440 px](phase9-sprint3/profile-1440.png)
![Profil saya, 390 px](phase9-sprint3/profile-390.png)
![Dashboard dengan nav mobile, 390 px](phase9-sprint3/dashboard-390.png)
![Direktori terfilter halaman 2, 1440 px](phase9-sprint3/directory-1440.png)
![Detail dengan kembali ke filter, 390 px](phase9-sprint3/detail-390.png)

## Batasan

- Hosted/production acceptance **NOT TESTED**.
- Pencocokan filter direktori adalah term persis seperti tersimpan (path Prisma `has`; gateway memakai fungsi SQL `wb_guard.psychologist_directory`). Pencarian tidak peka huruf besar/kecil memerlukan perubahan fungsi database/migration, di luar izin sprint ini.
- Konfirmasi keluar mencakup link dan reload/close; tombol back browser antar-halaman Next tidak dicegat (konsisten dengan Sprint 1).
- Penanda "Diubah" bersifat visual; pembaca layar menerima status perubahan melalui live region.

## Kesiapan Sprint 4

Sprint 3 **IMPLEMENTED / LOCAL PASS**, belum di-commit, menunggu review. Sprint 4 (i18n dan tema terang/gelap) belum dimulai. Copy baru sudah dikelompokkan (`COPY`, `PSYCHOLOGIST_NAV`, `INSTRUMENT_INTRO_COPY`) dan style memakai token `--wb-*`; inventaris warna hard-coded pada CSS lama tetap diperlukan sebelum dark mode.

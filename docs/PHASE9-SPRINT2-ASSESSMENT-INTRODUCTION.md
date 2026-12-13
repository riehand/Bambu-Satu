# Phase 9 Sprint 2 — DASS-21 dan WEMWBS Introduction Experience (P9-04)

Tanggal: 13 Desember 2026. Branch `feat/phase9-sprint2-assessment-introduction`, dibuat dari checkpoint Sprint 1 `ee4f97b` (`feat(phase9): improve functional stability and interaction feedback`) di atas baseline `d2e78e4`. Perubahan Sprint 2 **belum di-commit**. Tidak ada push, merge, deployment, atau akses ke layanan/data production.

## Requirement awal

Pengujian pengguna meminta pengantar terpisah sebelum masing-masing instrumen. Alur yang diminta:

General introduction → DASS-21 introduction → 21 pertanyaan DASS-21 → WEMWBS introduction → 14 pertanyaan WEMWBS → review → konfirmasi pengiriman → hasil.

Pengantar harus berupa tampilan workflow penuh (bukan heading di atas pertanyaan pertama), tidak menambah session/quota/consent, dan tidak mengubah wording instrumen, skoring, atau aturan bisnis.

## Alur sebelum dan sesudah

| Sebelum | Sesudah |
| --- | --- |
| General introduction (consent) → tombol **Mulai DASS-21** membuat sesi | General introduction tidak berubah isinya; tombol menjadi **Mulai asesmen** karena tombol ini mencatat consent dan membuka sesi, bukan langsung memulai DASS-21 |
| Sesi baru langsung ke pertanyaan DASS-21 nomor 1 | Sesi baru membuka **pengantar DASS-21** (Bagian 1 dari 2) |
| Pertanyaan 21 → **Lanjut ke WEMWBS** → langsung pertanyaan WEMWBS nomor 1 | Pertanyaan 21 → **Lanjut ke WEMWBS** → setelah save diakui server → **pengantar WEMWBS** (Bagian 2 dari 2) → **Mulai WEMWBS** |
| Sebelumnya pada pertanyaan 1 nonaktif | Sebelumnya pada pertanyaan pertama setiap instrumen kembali ke pengantarnya |
| Review, konfirmasi, submit, hasil | Tidak berubah |

## Implementasi

Arsitektur questionnaire existing diperluas; tidak ada route, API, kolom database, migration, atau dependency baru.

- `src/lib/assessment/questionnaire-state.ts` — tipe `Step` (`intro` / `question` / `review`) dan fungsi murni:
  - `initialStep` — titik awal saat resume/refresh, diturunkan dari jawaban yang tersimpan di server.
  - `stepAfterDass` — tujuan setelah pertanyaan DASS-21 terakhir, dihitung dari jawaban yang sudah diakui.
  - `stepBefore` — Sebelumnya pada pertanyaan pertama instrumen kembali ke pengantar.
  - `instrumentProgress`, `firstMissingIndex`, `firstIndexOf` — completeness per question ID, **bukan** jumlah jawaban.
- `src/components/participant/instrument-introduction.tsx` — komponen pengantar. Copy UI dikumpulkan dalam `INSTRUMENT_INTRO_COPY` agar siap dipindah ke katalog i18n. Instruksi instrumen dan label jawaban **tidak** ditulis ulang; keduanya dirender verbatim dari question set yang dipublikasikan (`dassInstructions`, `wemwbsInstructions`, `dassOptions`, `wemwbsOptions`).
- `src/components/participant/questionnaire.tsx` — state `index` diganti `step`. Ref `acknowledged` menyimpan jawaban yang sudah diakui server secara sinkron sehingga keputusan transisi tidak memakai state React yang belum ter-commit. Navigasi tetap melalui `navigate()` Sprint 1 (satu Promise save, guard intent, retry, stale revision).
- `src/components/participant/introduction.tsx` — label tombol start menjadi **Mulai asesmen**. Konten, consent, kuota, privasi, dan disclaimer tidak berubah.
- `src/app/participant/participant.css` — style `.wb-intro*` memakai token existing (`--wb-green`, `--wb-ink`, `--wb-muted`, `--wb-border`, `--wb-mint`, `--wb-pale`) dan aksen biru WEMWBS existing (`#3c6a82`). Accent/tint didefinisikan sebagai custom property lokal agar sprint tema dapat memetakan ulang. Tidak ada animasi baru.

### Konten pengantar

| Elemen | DASS-21 | WEMWBS |
| --- | --- | --- |
| Posisi | Bagian 1 dari 2 | Bagian 2 dari 2 |
| Heading | Kenali perasaan Anda | Mari lanjut ke bagian berikutnya |
| Teks pendukung | Pengalaman dan perasaan selama satu minggu terakhir | Kesejahteraan dan pengalaman positif selama dua minggu terakhir |
| Status selesai | — | "Bagian DASS-21 telah selesai." hanya jika ke-21 jawaban DASS-21 sudah diakui server |
| Nama dan tujuan | Depression Anxiety Stress Scales (copy existing dari general introduction) | Warwick–Edinburgh Mental Wellbeing Scale (copy existing) |
| Fakta | Satu minggu terakhir · 21 pertanyaan · skala 0–3 | Dua minggu terakhir · 14 pertanyaan · skala 1–5 |
| Petunjuk | `dassInstructions` verbatim | `wemwbsInstructions` verbatim |
| Pilihan jawaban | `dassOptions` verbatim | `wemwbsOptions` verbatim |
| Disclaimer | Bukan diagnosis klinis | Bukan diagnosis klinis; tidak ada kategori diagnosis WEMWBS |
| Aksi utama / sekunder | Mulai DASS-21 / Kembali (ke `/participant/assessment`) | Mulai WEMWBS / Kembali ke DASS-21 |

Jumlah pertanyaan dan rentang skala diturunkan dari question set, bukan di-hardcode. Tidak ada estimasi waktu per instrumen (tidak ada sumber yang mendukungnya).

## Aturan transisi dan resume

Semua aturan diturunkan dari jawaban yang tersimpan di server. Tidak ada kolom database atau penyimpanan browser baru.

| Kondisi jawaban tersimpan | Tampilan awal (load/refresh) |
| --- | --- |
| Tidak ada jawaban DASS-21 (termasuk bila ada jawaban WEMWBS) | Pengantar DASS-21 |
| DASS-21 sebagian | Pertanyaan pertama yang belum dijawab (perilaku resume existing) |
| DASS-21 lengkap, WEMWBS kosong | Pengantar WEMWBS (progress 21/35) |
| WEMWBS sebagian | Pertanyaan pertama yang belum dijawab |
| Ada celah DASS-21 dan WEMWBS sudah terisi | Celah DASS-21 pertama |
| 35 lengkap | Review (existing) |
| COMPLETED | Redirect server existing ke hasil read-only; tidak diubah |

| Aksi | Perilaku |
| --- | --- |
| Lanjut ke WEMWBS (pertanyaan 21) | Menunggu save diakui (`saved: 1`, `revision + 1`). Gagal: jawaban tetap terpilih, alert dan retry, tidak berpindah. Stale revision: reload diperlukan, tombol terkunci. Klik berulang tidak membuat request tambahan. |
| Setelah save berhasil, DASS-21 lengkap, WEMWBS kosong | Pengantar WEMWBS |
| Setelah save berhasil, masih ada celah DASS-21 | Kembali ke celah pertama dengan pesan; pernyataan "selesai" tidak ditampilkan |
| Setelah save berhasil, WEMWBS sudah punya jawaban (edit dari review) | Langsung ke pertanyaan WEMWBS 1; pengantar tidak diulang |
| Mulai DASS-21 / Mulai WEMWBS | Hanya aksi eksplisit; tanpa request |
| Kembali ke DASS-21 | Pertanyaan 21 dengan jawaban tersimpan; tanpa request |
| Sebelumnya pada pertanyaan pertama instrumen | Pengantar instrumen tersebut (draft disimpan dulu seperti Sprint 1) |
| Simpan & lanjut nanti dari pengantar | Ke dashboard tanpa mutation (tidak ada draft) |
| Edit dari review | Langsung ke pertanyaan, tanpa pengantar |

Fokus pindah ke heading `h1` setiap pergantian step (pengantar, pertanyaan, review).

## Progress dan aturan bisnis

- Strip progress membedakan instrumen ("Bagian 1 dari 2 · DASS-21"), posisi ("Pengantar" atau "Pertanyaan n dari 21/14"), total tersimpan ("n dari 35 jawaban tersimpan") dan per instrumen ("DASS-21 x/21 · WEMWBS y/14").
- Pengantar tidak dihitung sebagai jawaban. Pada pengantar WEMWBS dengan tepat 21 jawaban, progress 21/35 (diuji).
- Satu session ID, satu periode akademik, aturan kuota existing, satu set 35 jawaban, satu submit, satu skor, satu laporan web. Tes end-to-end sintetis memverifikasi 35 PUT answers + 1 POST submit pada satu session ID, tanpa POST session baru. Service, scoring, quota, dan API tidak diubah.

## File yang diubah

| File | Perubahan |
| --- | --- |
| `src/lib/assessment/questionnaire-state.ts` | Model `Step` dan fungsi transisi murni |
| `src/components/participant/instrument-introduction.tsx` (baru) | Komponen pengantar dan copy terstruktur |
| `src/components/participant/questionnaire.tsx` | Step state, acknowledged ref, transisi batas instrumen, Sebelumnya ke pengantar |
| `src/components/participant/introduction.tsx` | Label "Mulai asesmen" |
| `src/app/participant/participant.css` | Style pengantar, responsive ≤640 px |
| `tests/questionnaire-state.test.ts` (baru) | 13 unit test aturan resume/transisi |
| `tests/browser/phase9-introduction.spec.ts` (baru) | 26 skenario browser |
| `tests/browser/assessment.spec.ts`, `assessment-review.spec.ts`, `phase9-functional.spec.ts` | Langkah eksplisit Mulai DASS-21/WEMWBS pada entry baru; label Mulai asesmen; tambahan overflow `questionnaire saved`. Tidak ada assertion yang dihapus atau dilemahkan. |
| `tests/visual/main.tsx` | Fixture sintetis batas instrumen (`dass-last`, `dass-gap`, `dass-gap-last`, `wemwbs-partial`, `wemwbs-only`, `review-gap`) |
| `tests/local-website/assessment.spec.ts`, `booking-consent.spec.ts` | Disesuaikan ke alur baru (juga memperbaiki label lama "Selanjutnya" yang sudah usang sejak Sprint 1). **Tidak dijalankan**: membutuhkan stack Next/Auth/database lokal terpisah. |
| `docs/phase9-sprint2/*.png` | Screenshot sintetis |

## Keamanan

Tidak ada perubahan pada Supabase Auth, role/active-profile, ownership, DAL/RLS/HMAC/TLS, published instrument versions, scoring, quota, immutability hasil COMPLETED, booking/konsultasi, laporan web, consent psikolog, kontrak chatbot LATEST_CONSENTED, atau audit. Tidak ada SQL, migration, env, atau perubahan privilege. Workflow state diturunkan dari data server yang sudah diotorisasi; tidak ada jawaban atau data klinis di localStorage/sessionStorage aplikasi (sessionStorage hanya dipakai oleh harness Vite pengujian). Pengantar tidak membuat request apa pun.

## Hasil verifikasi aktual

Semua browser test berjalan pada harness Vite loopback `127.0.0.1:4173`, Microsoft Edge headless (`PLAYWRIGHT_CHANNEL=msedge`), dengan respons API mock dan fixture sintetis. **Ini bukan hosted acceptance dan tidak menyentuh database.**

| Langkah (berurutan) | Hasil |
| --- | --- |
| `prisma generate` | PASS, exit 0 |
| Full `npm.cmd test` (sekali) | **70 file, 871/871 PASS**, exit 0 (858 baseline + 13 baru) |
| Browser regression: `assessment`, `assessment-review`, `admin`, `phase3`, `chatbot-consent`, `phase9-functional`, `phase9-introduction`, `consultation-lifecycle`, `consultation-chat`, `feature-completion`, `stability-hotfix` | **178/178 PASS dalam satu run**, exit 0 |
| `npm.cmd run build:vercel` | PASS, exit 0; 45/45 static pages. Diagnostic fail-closed `ASSESSMENT_API / UNAVAILABLE` saat prerender sama seperti Sprint 1 |
| `tsc --noEmit` | PASS |
| `npm.cmd run lint` | Awalnya **14 error** `react-hooks/refs` pada komponen baru (props berisi ref dibaca sebagai objek). Diperbaiki dengan destructuring props; rerun **PASS** |
| Rerun setelah perbaikan lint: 4 spec terdampak (`phase9-introduction`, `assessment`, `assessment-review`, `phase9-functional`) | **95/95 PASS** |
| Rerun `build:vercel`, `tsc`, `git diff --check` | PASS |

Catatan jujur: sebelum regression penuh, satu run targeted menghasilkan 1 kegagalan (`wemwbs confirmed selected answer at 1440px`, timeout menunggu tombol pada test pertama sesudah harness cold start). Rerun test itu 12/12 PASS dan regression penuh berikutnya 178/178 PASS; tidak ada perubahan test untuk menutupinya. Kegagalan awal lain (2 test) adalah locator ambigu karena label instrumen tampil dua kali; ini diperbaiki di UI (eyebrow pengantar dipersingkat menjadi "Bagian n dari 2"), bukan dengan melonggarkan assertion.

Log lokal (ignored): `.tmp/phase9-sprint2-vitest.log`, `.tmp/phase9-sprint2-browser.log`, `.tmp/phase9-sprint2-browser-rerun.log`, `.tmp/phase9-sprint2-build.log`.

## Screenshot sintetis

Diambil oleh `phase9-introduction.spec.ts` (fixture sintetis, bukan konten instrumen nyata) dan diperiksa secara visual. Tidak ada overflow pada 1440, 768, dan 390 px; tombol aksi ≥ 40 px.

![Pengantar DASS-21, 1440 px](phase9-sprint2/dass21-intro-1440.png)
![Pengantar DASS-21, 390 px](phase9-sprint2/dass21-intro-390.png)
![Pengantar WEMWBS, 1440 px](phase9-sprint2/wemwbs-intro-1440.png)
![Pengantar WEMWBS, 390 px](phase9-sprint2/wemwbs-intro-390.png)

## Batasan

- Hosted/production acceptance **NOT TESTED**. Tes local-website (stack nyata) diperbarui tetapi tidak dijalankan.
- Teks pengantar baru (heading, teks pendukung, tujuan) adalah copy antarmuka, bukan terjemahan instrumen. Bila ada persetujuan presentasi formal untuk copy pengantar, owner perlu meninjaunya sebelum rilis.
- Pada mobile, fakta pengantar ditumpuk vertikal; ini menambah panjang halaman tetapi menjaga keterbacaan.
- Browser back/forward tidak berpindah antar-step (step bukan URL); perilaku ini sama dengan Sprint 1.
- Filter direktori psikolog belum dipulihkan saat kembali dari detail (diteruskan ke Sprint 3).

## Kesiapan Sprint 3

Sprint 2 **IMPLEMENTED / LOCAL PASS**, belum di-commit, menunggu review. Sprint 3 (P9-05, profil psikolog) belum dimulai dan bergantung pada review/commit Sprint 2. Carry-forward: pemulihan filter direktori psikolog saat kembali dari halaman detail.

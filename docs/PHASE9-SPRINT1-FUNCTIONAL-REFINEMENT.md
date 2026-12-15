# Phase 9 Sprint 1 — Functional Refinement

Tanggal: 13 Desember 2026. Baseline `d2e78e4`, branch `feat/phase9-sprint1-functional-refinement`. Working tree awal bersih. Tidak ada commit/push/merge/deployment atau perubahan layanan production.

## Ringkasan dan feedback

Sprint ini menyelesaikan feedback penyimpanan jawaban, navigasi kembali pada rute/subview existing, dan defect recovery yang terkonfirmasi. Pengguna sebelumnya tidak mendapat feedback tombol yang jelas ketika autosave berjalan; halaman detail tidak selalu menyediakan tujuan kembali. Feedback prototype lain—pengantar instrumen, profil psikolog khusus, bahasa/tema, refinement visual—dipetakan ke [roadmap](PHASE9-ROADMAP.md), belum diimplementasikan.

## Penyebab dan perubahan

1. **Autosave dan Continue terpisah:** radio langsung melakukan PUT, sementara tombol lanjut nonaktif selama dirty. Klik lanjut tidak memiliki state penyimpanan sendiri. Sekarang satu Promise save dibagikan dengan navigasi; intent tombol langsung terlihat, repeated click diblokir, perpindahan hanya setelah respons sukses berisi `saved: 1` dan `revision + 1`.
2. **Failure/retry:** pilihan draft tetap terlihat. Continue, Previous, dan Save progress dapat mencoba penyimpanan yang gagal; tidak berpindah bila gagal lagi. Timeout PUT dibatasi 15 detik dengan penjelasan Indonesia. Respons hilang tidak dianggap sukses; revision server tetap melindungi dari overwrite ketika retry. STALE_REVISION tetap memerlukan reload.
3. **Acknowledgment tidak lengkap:** start sebelumnya langsung menggunakan session ID dan submit langsung menuju results setelah HTTP sukses. Sekarang envelope, ID sesi, dan status COMPLETED diverifikasi sebelum navigasi. Tidak ada fallback hasil atau sesi baru buatan client.
4. **Navigasi detail tidak konsisten:** `BackLink` menyediakan tujuan tetap dan `BackAction` menutup subview existing. Detail admin dan appointment mengembalikan fokus ke pemicunya. Booking kembali ke pemilihan jadwal tanpa POST dan menghapus pilihan consent agar perlu afirmasi baru.
5. **Refresh appointment tumpang tindih:** tombol refresh sebelumnya tidak mempunyai guard request aktif; failure setelah data pernah dimuat dapat meninggalkan daftar lama yang masih actionable. Sekarang refresh single-flight dengan label pending; kegagalan memindahkan tampilan ke recovery state, bukan empty state atau daftar lama. Consent mutation milik parent diblokir selama read; aturan backend dan komponen action existing tetap otoritatif.
6. **Copy bantuan usang:** bantuan sebelumnya menyatakan cancellation/reschedule/chat semuanya belum diaktifkan. Copy sekarang menjelaskan ketersediaan tindakan menurut status sesi dan batas waktu layanan, tanpa mengaktifkan capability apa pun.

## Matriks requirement

| Requirement | Implementasi | Bukti |
| --- | --- | --- |
| Saving immediate, disabled, no double mutation | Satu Promise autosave, guard intent/ref, spinner, `aria-busy`, radio tetap terpilih | Browser pending PUT/POST, repeated click, satu request |
| Success authoritative dan progress sinkron | saved/revision acknowledgment, COMPLETED submit acknowledgment | Browser progress 0→1 setelah response; satu perpindahan; invalid 200 tetap error |
| Failure mempertahankan jawaban + retry | draft tidak dibuang; retry revision sama; tidak advance/exit saat gagal | Browser retry Continue, failed exit, stale tab existing |
| Previous / exit aman | Menunggu Promise yang sama, tidak membuat save tambahan; warning native unload tetap ada | Browser previous, exit, reload dibatalkan pengguna, resume persisted answer |
| Navigasi internal dan role boundaries | Tujuan literal sesuai role; tidak menerima return URL dari pengguna | Browser direct entry/reload/keyboard dan tes authorization API existing |
| No duplicate session/quota | Guard start/submit existing dipertahankan; service tidak diubah | Browser same-session DASS→WEMWBS→review→results; assessment-service/API fixture |
| Recovery integrasi | Single-flight refresh dan unavailable state; auth/profile classification tidak diubah | Browser retry janji; auth-DAL/API dan consent/chat existing |

## Coverage navigasi

| Halaman/subview | Tujuan / perilaku |
| --- | --- |
| Landing `/` | Root; tidak diberi tombol kembali redundan |
| Login | `/` melalui AuthShell |
| Registration | `/auth/login` melalui AuthShell |
| Public help dan privacy | `/` |
| Dashboard participant | Root role; sidebar existing |
| Assessment introduction | `/participant/dashboard` |
| Questionnaire | Previous question dengan save; Save & lanjut nanti → dashboard setelah acknowledgment; native unload warning ketika dirty/submitting. Layar fokus memang tidak memiliki sidebar. |
| Review | Kembali ke pertanyaan; submit sukses memakai replace menuju results; completed session tetap dikontrol loader/service existing |
| Results | `/participant/history`; recovery results existing tetap read-only retry/history |
| History | `/participant/dashboard` |
| Directory | `/participant/dashboard`, termasuk unavailable |
| Psychologist detail | `/participant/psychologists`, termasuk unavailable |
| Booking selection | Kembali ke pilihan jadwal di halaman sama; tanggal/catatan tetap, selected slot/consent dibersihkan |
| Participant appointments dan privacy | `/participant/dashboard` |
| Appointment detail inline | Tutup detail, kembali ke daftar/filter yang sama, fokus ke tombol detail |
| Psychologist dashboard | Root role; subview appointments/availability/profile → `/psychologist/dashboard#overview` |
| Consultation/chat | Subview existing, bukan rute baru; close chat/list/history existing dipertahankan dan diuji |
| Admin dashboard | Root role; tab monitoring existing; detail pengguna/periode → daftar yang sama, filter tetap dan fokus dipulihkan |

Back links bukan mekanisme otorisasi. Layout/page/API tetap memeriksa role; tidak ada `router.back()` atau arbitrary return URL baru. Filter direktori belum dibawa dari daftar ke detail lalu kembali; tujuan tetap aman dan deterministik. Partial draft form admin/profile mengikuti perilaku existing; sprint ini tidak membuat draft persistence baru di luar asesmen.

## State penyimpanan

| State | Yang dilihat pengguna | Navigasi/request |
| --- | --- | --- |
| Idle | Simpan & lanjut; radio dan Previous sesuai validasi | Tanpa jawaban, Continue nonaktif |
| Autosaving | Status Menyimpan jawaban, spinner, radio terkunci | Klik Continue/Previous/exit bergabung ke save yang sama |
| Intent pending | Tombol konteks Menyimpan jawaban/progres, `aria-busy`, disabled | Tidak ada request save kedua |
| Saved | Jawaban tersimpan; progress mengikuti acknowledgment | Advance sekali dan fokus heading berikutnya |
| Error | Alert, pilihan tetap, retry tersedia | Tidak advance; revision tidak ditebak |
| Conflict | Penjelasan dan muat ulang jawaban tersimpan | Edit/continue diblokir |
| Final submit | Dialog tetap terbuka, Mengirim, cancel/confirm disabled | Satu POST; results hanya setelah COMPLETED |

Desain mempertahankan palette hijau, type scale, card, Icon, dan spacing existing. Spinner hanya menjelaskan pending; animasi dinonaktifkan pada reduced motion. Tidak ada delay buatan atau dependency baru. Skill antislop/impeccable digunakan untuk lingkup interaksi ini; context helper Impeccable tidak tersedia, sehingga konteks dibaca dari repository tanpa memasang engine.

## Audit integrasi terarah

| Journey | Hasil lokal dan tindakan |
| --- | --- |
| Register/login/profile | AuthShell memakai back link. Kontrak login, confirmation, active profile, outage classification dan DAL tetap; tes auth/API lulus. Login hosted tidak diulang. |
| Dashboard/quota/start/resume/submit/history | Perubahan hanya feedback/acknowledgment/navigation; quota dan skoring service tidak diubah. Browser menguji progress/resume/review/results memakai fixture. |
| Directory/booking/consent | Return target dan back-to-slot; failure/retry, uncertain booking reconciliation, affirmative consent, revoke/reconsent tetap diuji. Tidak ada hosted booking. |
| Psychologist profile/availability/appointments/report | Profil editor/API existing dipertahankan; back anchor pada subview. Browser mencakup BOOKED protection, failed-date retry, accept/cancel reason, report summary authorization response. |
| Consultation dan Human Chat | Existing browser cases meliputi role actions, check-in, start/end, pending, conflict refresh, draft/idempotency, polling, terminal denial, close. Tidak ada aktivasi production. |
| Chatbot consent | Existing suspended status/revoke dan approved fixture grant/revoke lulus. LATEST_CONSENTED/release policy tidak diubah. |
| Super Admin | Close detail mempertahankan filter/focus. Monitoring, search, pagination, conflict mutation, period activation/quota boundary dan audit diuji di fixture; tidak menyentuh periode hosted. |

## File yang diubah

- Shared back control: `src/components/back-navigation.tsx`, `back-navigation.module.css`.
- Assessment/participant components: `src/components/participant/questionnaire.tsx`, `introduction.tsx`, `results.tsx`, `appointment-center.tsx`, `psychologist-availability.tsx`.
- Detail dan auth shell: `src/components/appointments/details.tsx`, `src/components/admin/console.tsx`, `src/components/auth/auth-shell.tsx`.
- Halaman: `src/app/help/page.tsx`, `src/app/privacy/page.tsx`, `src/app/participant/history/page.tsx`, `appointments/page.tsx`, `privacy/page.tsx`, `psychologists/page.tsx`, `psychologists/[psychologistId]/page.tsx`, `src/app/psychologist/dashboard/page.tsx`.
- Styling: `src/app/participant/participant.css` untuk spinner/reduced motion dan panah Previous.
- Tes: `tests/browser/phase9-functional.spec.ts`, `assessment.spec.ts`, `assessment-review.spec.ts`, `admin.spec.ts`, `phase3.spec.ts`, `tests/visual/main.tsx` (fixture back navigation; tidak disajikan Next.js).
- Dokumen: laporan ini, `docs/PHASE9-ROADMAP.md`, dua screenshot di `docs/phase9-sprint1/`.

## Verifikasi aktual

Status akhir: **SPRINT 1 IMPLEMENTED / LOCAL PASS ? siap untuk review integrasi**, bukan production-verified.

Semua browser test menggunakan komponen aplikasi pada harness Vite loopback `127.0.0.1:4173`, Microsoft Edge headless, dan mock API/synthetic fixtures. Ini bukan hosted end-to-end atau pengujian database production.

| Pemeriksaan aktual | Hasil |
| --- | --- |
| Targeted Vitest: auth, auth-verification, auth-DAL, assessment API/service, appointment API, admin API, chatbot-consent API | **134/134 PASS**, 8 file |
| Targeted browser awal: assessment, assessment-review, admin, phase3, chatbot-consent, phase9-functional | 95 PASS / 2 gagal pada percobaan awal; keduanya masalah tes, dijelaskan di bawah |
| Browser tambahan: consultation lifecycle/chat, feature-completion, stability-hotfix | **50/50 PASS** |
| Browser perbaikan dan perluasan assertion | Rerun 6 kasus: 5 PASS / 1 test timeout; setelah perbaikan menunggu dialog, kasus itu **1/1 PASS**. Rerun 3 kasus terakhir (detail janji, pending final, malformed start): **3/3 PASS** |
| Total coverage browser unik pada kondisi akhir | **149 skenario unik PASS lintas run**, termasuk **11 skenario baru**; bukan 149 skenario baru dan bukan satu run full browser |
| `npm.cmd exec -- tsc --noEmit` | **PASS**, exit 0 |
| `npm.cmd run lint` | **PASS**, exit 0 |
| `git diff --check` | **PASS** |
| Full `npm.cmd test`, dijalankan sekali | **853 PASS**, 68 file PASS; 1 suite gagal collection karena generated Prisma Client sementara tidak tersedia saat build paralel menjalankan `prisma generate` |
| Rerun hanya `tests/chatbot-consent-api.test.ts` setelah build | **5/5 PASS**, exit 0. Total **858 tes unik PASS** dari full run + targeted recovery; full invocation awal tetap dicatat exit 1, tidak diklaim sebagai satu full run hijau |
| `npm.cmd run build:vercel` | **PASS**, exit 0; compile, TypeScript, dan 45/45 static pages selesai. Diagnostic fail-closed `ASSESSMENT_API / UNAVAILABLE` saat prerender tercatat; tidak ada fallback database atau perubahan konfigurasi untuk menghilangkannya |
| Hosted/production browser E2E | **NOT TESTED**, tidak diizinkan sebagai mutation dalam sprint ini |

Kegagalan tes browser awal: locator `Simpan & lanjut` juga mencocokkan `Simpan & lanjut nanti`; diperbaiki dengan exact match. Tes navigasi mengasumsikan sidebar ada pada questionnaire, padahal focused layout sengaja meniadakannya. Tes diganti dengan aksi nyata Save & exit dan native beforeunload, bukan menambahkan UI fiktif. Percobaan reload awal menunggu navigation yang dibatalkan; sekarang menunggu event dialog lalu dismiss. Tidak ada assertion authorization/persistence yang dihapus atau dilemahkan.

Build dan full test seharusnya dijalankan berurutan karena sama-sama bergantung pada generated Prisma Client. Kegagalan collection tersebut diselesaikan dengan targeted rerun, tanpa perubahan source atau mengulang full suite.

Perintah browser memakai `PHASE3_BROWSER_SERVER_READY=1` dan `PLAYWRIGHT_CHANNEL=msedge`; file terpilih: `assessment.spec.ts`, `assessment-review.spec.ts`, `admin.spec.ts`, `phase3.spec.ts`, `chatbot-consent.spec.ts`, `phase9-functional.spec.ts`, `consultation-lifecycle.spec.ts`, `consultation-chat.spec.ts`, `feature-completion.spec.ts`, `stability-hotfix.spec.ts`. Parameter env ini hanya pada proses pengujian, tidak mengubah `.env` aplikasi. Log verifikasi lokal tersedia di `.tmp/phase9-full-vitest.log` dan `.tmp/phase9-build.log` (ignored); artifact browser sementara berada di `test-results/` (ignored).

Git akhir: branch `feat/phase9-sprint1-functional-refinement`, perubahan Sprint 1 belum di-stage/commit. File tracked 22 diubah, 7 file baru (termasuk dua screenshot). Tidak ada perubahan backend service, migration, package/dependency, environment, atau file Git pada diff fitur.

## Screenshot sintetis

Viewport mobile 390×844, full-page. Sebelum: autosave pending dan Continue tidak memberi state tombol tersendiri. Sesudah: pengguna menekan Continue saat autosave pending; spinner dan label tombol terlihat, pilihan tetap ditampilkan, progress belum meningkat sebelum response. Nomor pilihan pada fixture berbeda tetapi tidak berisi konten instrumen nyata.

![Sebelum — autosave pending](phase9-sprint1/questionnaire-before.png)

![Sesudah — Continue menunggu acknowledgment](phase9-sprint1/questionnaire-after.png)

Kedua screenshot diperiksa secara visual. Layout mobile tidak overflow; status dan kontrol tetap terbaca. Browser responsive existing juga mencakup 768 dan 1440 px.

## Dampak keamanan dan batasan

Tidak ada perubahan ke Supabase, SQL/migration, env, pooling, TLS, signer, HMAC, RLS, role privileges, scoring, quota, consent contract, atau chatbot policy. Tidak ada credential/clinical data pada fixture dan screenshot. Completed assessment masih immutable di backend; tombol kembali tidak membuka editor completed.

Production acceptance **NOT TESTED**. Kualitas koneksi/provider dan konfigurasi hosted tidak dinyatakan selesai dari fixture. Browser back yang melewati document unload tetap mengikuti perilaku framework/browser existing; tidak dibuat penghalang History API baru. Reload/close ketika dirty menampilkan native warning, dan explicit exit menunggu save. Tidak ada jaminan data draft tersimpan jika pengguna sengaja menyetujui discard atau browser mati sebelum server mengonfirmasi.

Sprint 2 dapat direncanakan setelah review/integrasi Sprint 1. Jangan memulai pengantar instrumen, bahasa/tema, route profil psikolog, atau deployment secara otomatis.

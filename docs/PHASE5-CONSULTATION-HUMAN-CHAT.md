# Phase 5 - Consultation Lifecycle & Human Chat

Tanggal: 4 Desember 2026. Branch: riehand_branch. Baseline kerja: commit 6ab6df9; Phase 4 dipertahankan.

Status terkini: **PHASE 5 COMPLETE untuk cakupan acceptance yang disepakati.** Sesi aktif hosted berhasil pada 4 Desember 2026; bukti final ada pada bagian resume di akhir dokumen. Pemilik mengonfirmasi consultation-chat.sql sudah COMMIT beserta seluruh preflight dan pemeriksaan ACL/membership; flag phase5-v1 aktif dan terverifikasi melalui aplikasi. SQL tidak dijalankan ulang. Implementasi/local validation PASS; hasil acceptance hosted 4 Desember 2026 tercatat di bawah. Tidak ada deploy, commit, push, provisioning akun, atau perubahan Auth/Storage/chatbot/PDF oleh agen pada acceptance ini.

## Fungsi yang diselesaikan

- Ruang konsultasi tampil pada halaman janji peserta dan dashboard psikolog. Pending/rejected tanpa session tidak ditampilkan sebagai sesi rusak. Metadata memakai satu projection gateway, bukan query identitas terpisah untuk setiap appointment.
- Check-in dua pihak, READY, start oleh psikolog setelah keduanya check-in, end oleh psikolog, retry idempotent, status appointment/session sinkron. Gateway memakai identitas signed, RLS, lock pasangan/appointment/session, dan clock_timestamp(). Tidak menerima sender ID dari client.
- Baseline yang disetujui mengikuti BUSINESS RULES: check-in -10 menit, psikolog late +5 menit, no-show +15 menit. Start tidak sebelum jadwal. Tidak mengarang threshold participant-late/no-show. Prototype isolated lama tetap memakai gate existing bila opt-in Phase 5 tidak diset.
- Penutupan otomatis/no-show saat request refresh memakai jam database, mencatat SYSTEM dan reason, lalu mengakhiri consent janji atomik. Completion psikolog memakai PSYCHOLOGIST_COMPLETED. Standalone consent dan pesan/audit tetap disimpan. Terminal tidak dibuka ulang.
- Human Chat reuse schema, trigger, cursor, ordering dan clientMessageId existing; 2.000 karakter, plain text, tidak ada upload/AI. Gateway menolak sebelum aktif, setelah berakhir, actor tidak terkait, dan read history pascaselesai.
- Polling incremental tanpa request tumpang tindih; draft/idempotency key bertahan pada kegagalan yang dapat dipulihkan selama panel terbuka. Pesan disembunyikan saat jaringan gagal; terminal/unauthorized menghapus cache/draft dari UI. Tidak menyimpan pesan/token/draft ke localStorage atau file.
- Scroll mengikuti pesan bila pengguna berada di bawah; membaca pesan lama tidak dipaksa melompat. Prepend history mempertahankan posisi. Tombol pesan terbaru, loading/error/offline/sending/retry, timestamp WIB, dan layout mobile tersedia.
- Dashboard menampilkan waiting, ready, active, late, no-show, terminal serta actor/reason completion. Polling metadata tidak overlap dan berhenti bila hanya ada riwayat. Browser tidak menentukan hak transisi.

## Patch manual dan keamanan

File: deployment/hosted/consultation-chat.sql. **Sudah diterapkan pemilik dengan COMMIT; jangan dijalankan ulang.** Uraian berikut merekam desain patch; komentar praaktivasi pada artefak SQL bukan status deployment terkini.

Patch atomic menambahkan refresh_consultation(s), transition_consultation, gateway pesan read/send/confirm, private expiry helper, serta policy pesan untuk authority internal. Reuse wb_booking NOLOGIN dengan grants kolom lifecycle dan SELECT/INSERT pesan; tidak menambah grants skor klinis, membership runtime, direct message access runtime, atau bypass RLS. Private phase5_expire menyalin algoritme expiry yang sudah direview agar body/owner/ACL d_expire existing tetap utuh.

Trigger pesan existing dipertahankan body-nya, tetapi memakai SECURITY DEFINER dan owner authority restricted agar deferred validation saat COMMIT dapat membaca data scoped melalui RLS. Perubahan owner/security ini harus termasuk review manual. Timestamp pesan TIMESTAMPTZ diserialisasikan eksplisit UTC.

Guard memeriksa identitas operator/target yang disetel pada koneksi terverifikasi, fingerprint gateway Phase 4/expiry/trigger, collision fungsi, RLS dan authority role. Membership ADMIN-only supabase_admin dipertahankan; membership operator sementara dan CREATE schema dipulihkan. Snapshot-verification memastikan gateway lama, schema owner/ACL dan membership existing tetap sama. ACL/owner fungsi baru diverifikasi sebelum COMMIT. Tidak menyentuh chatbot.

Recovery: ON_ERROR_STOP dan ROLLBACK pada error sebelum COMMIT; tidak ada enum/migration terpisah pada paket ini. Setelah COMMIT, nonaktifkan opt-in aplikasi jika bermasalah; simpan data/audit dan lakukan forward repair. Jangan menjalankan ulang Phase 4 atau menghapus sesi/pesan untuk rollback.

## Batas otomatisasi dan keputusan produk

- Tidak ada scheduler baru. Polling/list/transition melakukan finalisasi otomatis pada akses berikutnya. Jika seluruh browser ditutup, status tersimpan tidak dijamin berubah tepat di deadline tanpa job hosted yang disetujui. Otorisasi baca/tulis chat tetap menolak pada deadline, bahkan sebelum finalisasi tersimpan.
- Tidak memperluas history chat setelah sesi. Tidak menambah reschedule/follow-up otomatis untuk NO_SHOW; alur Phase 4 tetap berlaku.
- Ambang peserta terlambat/no-show dan notifikasi eksternal tidak ditetapkan. UI hanya menerapkan baseline psikolog yang terdokumentasi; tidak mengirim email/notifikasi eksternal.
- Baseline 10/5/15 menit sudah dikonfirmasi pengguna. Persetujuan baseline tidak menjalankan SQL atau mengaktifkan lifecycle/chat hosted secara otomatis.

## Bukti validasi aktual

- Tes service/API terarah: consultation-service, consultation-api, chat-service, chat-api PASS. Run awal 123/123 termasuk SQL; setelah assertion tambahan, consultation-service 33/33 dan SQL 11/11 PASS. Angka ini bukan full regression.
- SQL in-memory memasang grants/RLS/HMAC asli; assertion bisnis memakai website_runtime NOSUPERUSER/NOBYPASSRLS. Privileged fixture setup hanya database ephemeral, tidak hosted. Mencakup actor lain, pending/early denied, early check-in, both-ready/start, retry send/conflict, terminal denial, completion consent, late/no-show, automatic end, preserved standalone, satu audit expiry dan timezone.
- Browser synthetic harness existing: lifecycle 8/8 dan chat 18/18 PASS. Tidak diklaim hosted E2E chat. Awalnya ada regresi stale-message rendering; diperbaiki dengan menyembunyikan pesan ketika error tanpa membuang cursor/draft.
- Browser hosted read-only dengan akun sintetis existing: login UI dan ruang konsultasi kedua role PASS; GET /api/consultations 200, masing-masing dua session historical, semua action disabled. Tidak membuat appointment atau pesan hosted baru. Bukti ignored: .tmp/phase5-hosted-readonly.json.
- TypeScript, ESLint file terdampak, git diff --check dijalankan terarah. Tidak menjalankan full suite atau build deployment.

## File perubahan

- deployment/hosted/consultation-chat.sql (baru).
- src/lib/consultations/{service,policy,local-policy,chat-policy}.ts.
- src/components/consultations/{dashboard,chat-panel}.tsx.
- src/app/participant/appointments/page.tsx; src/app/psychologist/dashboard/page.tsx.
- tests/web-report-sql.test.ts; tests/consultation-service.test.ts; tests/browser/consultation-chat.spec.ts.
- .env.example (hanya komentar opt-in); dokumen ini.

## Urutan aktivasi terdahulu (sudah selesai oleh pemilik)

Pemilik telah menyelesaikan review/preflight, COMMIT patch, serta konfigurasi WELLBEING_CONSULTATION_POLICY=phase5-v1. Tidak perlu perintah SQL, perubahan environment, atau restart tambahan pada acceptance ini. Next.js existing di localhost:3000 memuat perbaikan service melalui development reload.

## Checkpoint acceptance pagi - 4 Desember 2026 (historis)

Pengujian memakai Microsoft Edge headless melalui Playwright, UI login dua akun sintetis existing, restricted website_runtime dan Edge signer. Session/credential hanya di memori; tidak dicetak atau disimpan dalam bukti. Laporan resmi existing tetap eligible (booking-context HTTP 200, canBook=true); tidak membuat hasil asesmen atau memodifikasi data pengguna riil.

### Defect terkonfirmasi dan perbaikan

GET /api/consultations awalnya HTTP 503/DATABASE_UNAVAILABLE untuk kedua role. Diagnosis terarah pada transaksi signed website_runtime membuktikan Prisma P2010: hasil PostgreSQL void dari refresh_consultations() tidak dapat dideserialisasi. Query yang sama dengan cast ::text PASS. Service sekarang memakai SELECT wb_guard.refresh_consultations()::text AS refreshed; tidak mengubah fungsi, grants, SQL hosted, atau batas transaksi. Browser kedua role kemudian HTTP 200 dan policy notice aktif; database serverNow tercatat 2026-12-04T04:01:07.888Z dan 04:01:11.399Z.

### Hasil lifecycle dan timing hosted

- Login UI peserta/psikolog PASS. Satu availability Siang dibuat lewat UI psikolog; satu booking melalui UI peserta HTTP 201/PENDING, tanpa session. Check-in/start pada PENDING ditolak 409/CONSULTATION_TERMINAL; pengiriman pesan ditolak 409/CHAT_SEND_FAILED.
- Approval lewat UI psikolog PASS. Janji CONFIRMED dengan session SCHEDULED untuk **4 Desember 2026, 13.00-15.00 WIB**. Kedua halaman menampilkan ruang konsultasi; API kedua role HTTP 200 dan check-in disabled dengan CONSULTATION_NOT_OPEN. Jam database saat pemeriksaan sekitar 11.03 WIB.
- Dua request check-in bersamaan dari peserta dan psikolog sebelum jendela dibuka: **409 + 409 / CONSULTATION_NOT_OPEN**. Ini bukti concurrent denial, bukan bukti concurrent successful check-in.
- Start terlalu dini oleh psikolog: **409 / CONSULTATION_NOT_OPEN**. Start oleh peserta: **403 / FORBIDDEN**.
- Successful check-in/retry, READY, IN_PROGRESS, kedua pihak berkirim pesan, incremental ordering/timestamps, idempotency/conflict saat aktif, offline draft hosted, completion dan send/end race: **hosted NOT TESTED**, karena belum masuk waktu sah. Baseline -10/+5/+15 tidak diubah. Late/no-show/scheduled-end tetap bukti lokal terdahulu, bukan hosted PASS.

### Completion, consent, cleanup, dan batas bukti

Authorization hosted tambahan PASS: pesan kosong dan >2.000 karakter masing-masing 422/VALIDATION_ERROR; list/read/send anonim 401/UNAUTHORIZED; read ID janji tidak dikenal 403/FORBIDDEN; cross-origin send 403. Ini tidak menggantikan pengujian lintas pemilik dengan akun hosted lain. Akun tambahan tidak tersedia; bukti lintas pemilik tetap fixture lokal restricted terdahulu, hosted NOT TESTED.

Satu janji uji dibatalkan oleh psikolog melalui API aplikasi resmi setelah pemeriksaan pra-jadwal. Pembacaan ulang menunjukkan CANCELLED dan consent appointment tidak aktif. Availability dikembalikan ke keadaan semula (HTTP 200). Tidak ada janji uji baru yang dibiarkan aktif atau pesan sintetis berhasil dibuat; riwayat dan audit tidak dihapus.

Baca chat setelah pembatalan ditolak 409/CHAT_CLOSED; kirim ditolak 409/CHAT_SEND_FAILED. Ini bukti terminal cancellation, **bukan** completion sesi IN_PROGRESS. Expiry akibat completion, standalone consent tetap aktif setelah completion, dan cardinality fisik audit/pesan hosted belum diverifikasi. Tidak menggunakan operator untuk membaca tabel internal; fixture SQL restricted lokal sebelumnya tetap menjadi bukti lokal.

Kedua browser menampilkan Dibatalkan/CLOSED, check-in disabled dan tidak ada input pesan saat panel dibuka. DTO terminal: endedAt tersedia, endedBy SYSTEM, endReason null (pembatalan Phase 4, bukan completion psikolog). Retry end/start terhadap janji CANCELLED ditolak 409/CONSULTATION_TERMINAL; status dan consent tetap terminal. Locator harness semula memakai nama bulan lengkap, sedangkan UI memakai format medium “Des”; diperbaiki pada harness saja.

Harness pertama berhenti pada assertion yang mengharuskan CHAT_CLOSED untuk setiap operasi praaktif. Kode runtime memang memetakan kegagalan send ke CHAT_SEND_FAILED (409), sedangkan read mempertahankan CHAT_CLOSED. Assertion diperbaiki untuk membedakan operasi; hasil praaktif CONFIRMED yang tidak tersimpan per-request tidak dinyatakan PASS. Pemeriksaan terminal mencatat status/kode secara eksplisit. Tidak ada bukti pesan praaktif berhasil disimpan.

### Validasi setelah perbaikan

- Consultation service 33/33 dan consultation API 22/22: **55/55 PASS**. Run sandbox awal gagal spawn EPERM sebelum tes; run dengan izin child-process berhasil.
- TypeScript, ESLint src/lib/consultations/service.ts, git diff --check: PASS.
- Tidak mengulang full regression, migration, gateway atau browser harness lokal.
- Bukti aman di .tmp/phase5-transport-probe.json, phase5-acceptance-probe.json, phase5-hosted-acceptance.json dan phase5-hosted-authorization.json (ignored; tanpa credential, message body, atau skor).

### Langkah berikutnya dan Git

Jendela terdekat saat acceptance ini: **4 Desember 2026 check-in 12.50 WIB, start 13.00 WIB, akhir 15.00 WIB**; late psikolog 13.05 dan no-show 13.15 jika belum check-in. Fixture telah dibersihkan: perlu membuka kembali slot sah dan booking/approval melalui UI sebelum pengujian tersebut. Tidak menunggu dua jam atau mengubah clock/timestamp hosted. Bila jendela terlewat, gunakan slot Sore 16.00-18.00 (check-in 15.50) apabila tersedia melalui aplikasi.

Perubahan acceptance hanya src/lib/consultations/service.ts (cast hasil void) dan dokumen ini; harness/bukti .tmp ignored. Semua perubahan implementasi Phase 5 sebelumnya dipertahankan pada riehand_branch. Tidak commit/push/deploy. Rekomendasi commit setelah acceptance selesai: `feat: complete consultation lifecycle and human chat`.

Keputusan pada checkpoint pagi: **PHASE 5 BLOCKED** menunggu jendela sesi aktif. Keputusan ini digantikan hasil resume di bawah; SQL/flag tidak dijalankan ulang.


## Resume acceptance sesi aktif - 4 Desember 2026

Checkpoint 12.50 WIB: fixture baru dibuat melalui availability UI, booking UI dan approval UI untuk 13.00-15.00 WIB. Satu standalone consent uji dibuat melalui UI privacy (201). Jam database saat persiapan 2026-12-04T05:48:03.661Z. Tidak mengubah timestamp, menjalankan ulang SQL, atau menggunakan credential privileged.

Concurrent check-in peserta/psikolog hosted PASS (200 + 200); READY tercapai. Timestamp peserta 2026-12-04T05:50:16.608Z, psikolog 2026-12-04T05:50:14.765Z. Retry bersamaan 200 + 200 dengan timestamp tetap sama. Kedua dashboard menampilkan Siap dimulai. Start kemudian dijalankan sesudah jam database mencapai 06:00Z / 13.00 WIB. Bukti lanjutan: .tmp/phase5-active-hosted.json (ignored).


### Hasil final hosted - PASS

| Skenario tersisa | Bukti hosted nyata |
|---|---|
| Concurrent check-in dan retry | 200 + 200; kedua timestamp check-in tetap sama pada retry. READY terlihat pada kedua dashboard. |
| Start oleh psikolog | Melalui tombol UI setelah jadwal, HTTP 200; startedAt 2026-12-04T06:00:29.918Z (13.00.29 WIB). Appointment dan session IN_PROGRESS pada kedua akun/dashboard. |
| Human Chat dua arah | Peserta dan psikolog masing-masing mengirim melalui form browser, HTTP 200. Pesan diterima otomatis pada UI lawan tanpa reload; dua request incremental teramati. |
| Ordering, timestamp, sender | Urutan dua pesan sesuai timestamp server; dateTime valid, tampilan WIB; pesan sendiri berlabel Anda dan pesan lawan memiliki presentasi peer yang benar pada kedua UI. |
| Idempotency concurrent | Dua request dengan clientMessageId sama: 200 + 200, ID pesan sama, replayed false/true. Pembacaan ulang saat aktif menemukan tepat satu pesan untuk key tersebut. Body berbeda dengan key sama ditolak 409/IDEMPOTENCY_CONFLICT. |
| Gangguan jaringan dan draft | GET polling sengaja diputus pada browser saja; error terlihat, draft tetap ada. Setelah jaringan dipulihkan, polling/input kembali aktif dan draft tidak hilang. Respons backend tidak dimock. |
| Race kirim/completion | Pengiriman peserta dijalankan bersamaan dengan end melalui UI psikolog: send 200 dan end 200. Hasil serialisasi sah: pengiriman mendapat konfirmasi pasca-COMMIT; completion juga berhasil. Tidak mengklaim semua kemungkinan urutan race telah diuji. |
| Completion | Appointment dan session COMPLETED; endedBy PSYCHOLOGIST; endReason PSYCHOLOGIST_COMPLETED; endedAt 2026-12-04T06:01:31.889Z (13.01.31 WIB). Kedua dashboard menampilkan terminal dan timestamp yang sama. |
| Consent | Consent appointment menjadi tidak aktif. Standalone consent uji tetap aktif; psikolog masih dapat membuka laporan melalui consent mandiri (200). |
| Setelah completion | Baca pesan kedua role ditolak 409/CHAT_CLOSED; kirim ditolak 409/CHAT_SEND_FAILED. Retry end/start mengembalikan terminal COMPLETED (200), timestamp endedAt sama; sesi tidak dibuka ulang. |
| Cleanup | Janji tetap COMPLETED, consent appointment berakhir. Standalone uji dicabut (200), lalu akses laporan ditolak 403. Slot BOOKED historis dipertahankan; tidak dibuka kembali atau menghapus pesan/audit. |

Empat pesan unik mendapat konfirmasi server (dua melalui UI, satu key idempoten, satu race). Tidak membaca ulang isi pesan setelah completion, menghapus pesan/audit, memakai SQL langsung atau privileged credential. Bukti jumlah satu pesan idempoten berasal dari API saat sesi aktif; bukan klaim audit-count fisik hosted.

### Cakupan akhir dan batas bukti

- **Hosted PASS:** seluruh 12 skenario remaining acceptance pada permintaan resume, dengan rincian di atas. Login/otorisasi praaktif yang sudah PASS tidak diuji ulang sebagai fase baru; booking/approval diperlukan hanya untuk fixture sesi aktif baru.
- **Local PASS, hosted NOT TESTED:** ambang late/no-show/scheduled-end otomatis, lintas pemilik dengan akun tambahan, serta jumlah fisik event audit. Bukti lokal restricted terdahulu dipertahankan; tidak memanipulasi clock atau menambah akun/privilege untuk menutupnya.
- Pembatasan infrastruktur tetap: finalisasi otomatis pada request berikutnya, bukan scheduler latar belakang. Tidak ada keputusan baru tentang ambang keterlambatan peserta atau akses history chat setelah selesai.
- Tidak ada defect implementasi baru pada resume ini. Tidak mengulang tes lokal/full regression karena tidak ada perubahan kode aplikasi pada resume; perbaikan cast void beserta 55/55 targeted test, TypeScript dan lint dari checkpoint sebelumnya tetap berlaku.
- Perubahan resume hanya laporan ini; harness dan bukti .tmp/phase5-active-hosted.mjs serta .json diabaikan Git. Seluruh perubahan implementasi sebelumnya tetap dipertahankan pada riehand_branch. git diff --check PASS.
- Tidak ada fixture baru berstatus aktif, tidak ada standalone grant uji yang tersisa aktif. Availability BOOKED untuk janji COMPLETED dipertahankan sebagai histori sah. Tidak ada commit, push, deploy, migration, atau Phase 6.

**Keputusan akhir: PHASE 5 COMPLETE untuk cakupan acceptance yang disepakati**, dengan batas hosted NOT TESTED di atas tetap eksplisit. Tidak ada blocker untuk alur sesi aktif yang diminta. Rekomendasi commit (belum dijalankan): `feat: complete consultation lifecycle and human chat`.

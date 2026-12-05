# Phase 6 ? Super Admin Management & Operational Monitoring

Tanggal laporan: 5 Desember 2026 (Asia/Jakarta). Baseline `ecb01c5` (`phase 5`), branch `riehand_branch`.

Status terkini: **PHASE 6 COMPLETE** untuk ruang lingkup acceptance yang diotorisasi; pengecualian hosted dan bukti lokal dicatat di bawah. Pemilik telah mengonfirmasi COMMIT patch pada PostgreSQL 17.11 serta verifikasi role/ACL/membership/gateway. Acceptance di bawah memakai browser Edge nyata di localhost:3000, Supabase hosted dan restricted runtime; tidak memakai credential operator atau menjalankan SQL. Catatan validasi lokal di bawah merupakan checkpoint sebelumnya.

## Fitur yang diselesaikan

- Dashboard memakai gateway restricted untuk jumlah peserta, mahasiswa/dosen, psikolog aktif, asesmen, janji (termasuk PENDING dan REJECTED), konsultasi, availability, periode dan kuota. Jumlah akun global dibedakan dari metrik berfilter tanggal/periode. Status REJECTED diturunkan dari CANCELLED + resolution_action=REJECT; status tersimpan tetap ditampilkan.
- Pengguna: pencarian nama, filter role/status/jenis, pagination maksimal 50, detail administratif, aktivasi/penonaktifan peserta dan psikolog dengan alasan serta konfirmasi. Tidak memuat email, telepon, password, instrumen, jawaban, skor, laporan atau isi pesan. Role/provisioning tetap operator-only. SUPERADMIN/self tidak dapat diubah.
- Psikolog: profil profesional, kelengkapan, status, jumlah slot/janji/sesi. Janji dan konsultasi hanya dipantau, tanpa efek samping lifecycle, pembatalan atau akses percakapan.
- Periode: buat INACTIVE dengan kuota awal; edit INACTIVE yang belum dipakai dan belum menjadi historis; aktivasi dalam tanggal efektif WIB dengan penggantian periode aktif secara atomik; penonaktifan; kenaikan kuota aktif tanpa penurunan atau reset pemakaian.
- Aktivasi/deaktivasi periode ditolak jika masih ada asesmen IN_PROGRESS. Aktivasi membawa expectedActiveId sehingga intent lama tidak menimpa periode yang baru diaktifkan. Partial unique index existing mempertahankan maksimum satu ACTIVE.
- Mulai asesmen baru memerlukan ACTIVE dan tanggal efektif menurut clock database. Policy INSERT restrictive menegakkan syarat yang sama. Resume/save/submit tidak diberi syarat tanggal baru: periode yang secara alami berakhir tetap dapat menyelesaikan sesi IN_PROGRESS; penggantian periode masih ditolak selama sesi tersebut ada. Instrumen, scoring dan report tidak diubah.
- Penonaktifan akun ditolak bila ada asesmen IN_PROGRESS, janji PENDING/CONFIRMED/IN_PROGRESS, atau konsultasi nonterminal. Riwayat, pesan dan consent tidak dihapus/direvoke otomatis. Reaktivasi tidak membuka kembali objek terminal/consent kedaluwarsa. Pemeriksaan profil aktif dan gateway report existing menolak akses setelah status akun nonaktif, termasuk identitas sesi yang sebelumnya sah.
- Audit append-only mencatat actor, tindakan, entitas, nilai sebelumnya/baru, alasan, waktu database dan hasil. Mutasi serta audit satu transaksi; kegagalan audit membatalkan mutasi. Tidak ada API hapus/edit audit. Audit ini tidak mengimpor riwayat sebelum aktivasi patch.

## Komponen existing yang dipakai

AdminConsole, adminApi (verifikasi identitas/role, CSRF, respons private no-store), validasi Zod, pagination, restricted DAL + Edge signer, wb_guard.subject/actor_role, model User/AcademicPeriod/AssessmentSession/Appointment/ConsultationSession, unique index periode aktif, serta authorization web report/PDF/chat Phase 1?5. Tidak ada aplikasi kedua atau privileged runtime fallback.

## SQL manual dan batas kewenangan

`deployment/hosted/superadmin-management.sql` adalah satu patch transaksi, bukan Prisma migration historis. Jangan menjalankan ulang gateway/migration Phase 1?5.

Objek additive:

- Role NOLOGIN `wb_admin_management`, function `wb_guard.admin_management(text,jsonb)`, policy operasional terbatas pada tujuh tabel website; SELECT per kolom dan UPDATE hanya is_active atau kolom periode yang diperlukan.
- `wb_guard.admin_events`, dua index, RLS SELECT/INSERT admin; pemilik `wb_identity_guard`. Tidak ada hak UPDATE/DELETE runtime atau authority admin.
- Role NOLOGIN `wb_admin_locker` dan function internal tanpa argumen `wb_guard.admin_lock()`. PostgreSQL membutuhkan privilege tingkat tabel untuk LOCK, bukan grant per kolom. Role ini mendapat UPDATE untuk lima tabel website hanya agar dapat mengambil lock, tetapi restrictive policy USING(false)/WITH CHECK(false) menolak semua operasi baris. Tidak diberi SELECT, login, membership runtime, atau EXECUTE function ini kepada website_runtime. Function hanya memeriksa actor SUPERADMIN lalu mengambil lock tabel tetap; tidak menerima SQL/identitas/objek arbitrer. Ini bukan owner fallback.
- Policy restrictive `wb_phase6_start_dates` untuk INSERT assessment_sessions oleh website_runtime. Tidak mengubah policy resume/submit existing.

Runtime mengatur SET LOCAL lock_timeout=2s dan statement_timeout=5s sebelum statement gateway dimulai. admin_lock/admin_management juga menetapkan lock_timeout=2s pada konfigurasi function; tidak mengandalkan SET statement_timeout di dalam function untuk membatasi statement luar yang sudah berjalan. DAL existing membatasi acquisition 5s dan interactive transaction 15s (READ COMMITTED), termasuk penandatanganan actor. Tidak ada retry mutasi otomatis.

Gateway mengambil lock users ? academic_periods ? tabel aktivitas sebelum membaca prasyarat. Lock ini sengaja menahan perubahan konkurens selama administrasi singkat; timeout gagal tertutup, tanpa retry mutasi otomatis. Pembaca biasa tetap dapat membaca. Pertimbangkan latensi admin pada trafik tinggi; pengujian multi-koneksi hosted masih diperlukan, bukan diklaim PASS dari PGlite.

Patch memeriksa fingerprint/owner gateway Phase 3?5, single-active index, RLS, collision objek, schema owner dan membership operator. Membership serta owner/ACL/body/config function existing disnapshot; yang ditambahkan hanya USAGE schema dan EXECUTE subject/actor_role kepada role baru. Temporary CREATE dan grant membership operator dilepas dengan GRANTED BY CURRENT_USER RESTRICT. Dua membership ADMIN-only bawaan dari supabase_admin ke postgres diperiksa segera setelah CREATE ROLE, disnapshot, dan dipertahankan; tidak memberi INHERIT/SET. Final guard membandingkan baseline ditambah tepat dua membership yang sudah diverifikasi, menolak grant lain dan jalur MEMBER/USAGE/SET runtime. Pemeriksaan akhir menolak privilege klinis/pribadi yang tidak diperlukan atau ACL tak terduga. Patch tidak mengubah ledger/checksum migration, Auth, Storage, signer, PDF worker, chatbot, atau fungsi gateway existing.

Pemulihan: sebelum COMMIT kegagalan harus ROLLBACK seluruh patch; gunakan ON_ERROR_STOP dan tutup koneksi gagal. Setelah COMMIT jangan DROP audit/riwayat atau replay patch lama. Hentikan tindakan admin yang terdampak, pertahankan data dan lakukan forward repair terkontrol. Backup/recovery point perlu diverifikasi operator sebelum perubahan nyata; laporan ini tidak mengklaim backup lama masih memadai.

## Urutan aktivasi manual

1. Pemilik meninjau SQL final, termasuk role penguncian dan dampak lock singkat. Verifikasi target `bofoowyzlnfhwcstlmgp`, koneksi TLS verify-full, backup privat yang dapat dipulihkan, serta baseline Phase 1?5 terkini. Jika fingerprint/owner/membership berbeda, berhenti; jangan menonaktifkan guard.
2. Pada koneksi operator resmi yang telah diverifikasi, set `wellbeing.approved_hosted_ref` ke project ref tersebut, lalu jalankan **hanya** `superadmin-management.sql` dengan `psql -X -v ON_ERROR_STOP=1` (konfigurasi koneksi dari service file/credential privat). Ref setting adalah guard tambahan, bukan bukti identitas endpoint. Jangan gunakan credential operator untuk Next.js.
3. Catat COMMIT dan verifikasi metadata role NOLOGIN, membership runtime kosong, owner/ACL function, RLS, policy restrictive, table audit serta index satu periode aktif. Jangan mengulang file jika koneksi terputus; pastikan status COMMIT dahulu.
4. Restart `npm run dev` dengan restricted configuration yang sudah dipakai. Tidak ada deployment publik atau secret baru yang dibutuhkan untuk fitur admin ini.
5. Provisioning SATU akun SUPERADMIN sintetis harus diotorisasi terpisah lewat operator/Auth resmi. Tidak ada endpoint self-promotion. Sediakan credential privat, bukan chat/repository. Gunakan peserta/psikolog sintetis yang diotorisasi dan periode uji sah; jangan mengubah periode aktif bersama atau akun nyata untuk acceptance tanpa persetujuan dampaknya.
6. **Perlindungan periode bersama:** Semester Ganjil 2026/2027 adalah periode nyata. Jangan mengaktifkan periode sintetis, menonaktifkan/mengganti periode itu, mengeditnya, atau mengubah kuotanya tanpa persetujuan pemilik yang secara khusus menyebut tindakan dan dampaknya. Patch DDL ini sendiri tidak mengubah baris periode. Jangan memakai penggantian periode sebagai skenario uji yang lalu "dikembalikan": aturan historis membuat periode yang pernah dipakai/dinonaktifkan tidak dapat diaktifkan ulang melalui gateway. Gunakan fixture PostgreSQL terisolasi untuk replacement, deaktivasi, kenaikan kuota aktual dan concurrency; jangan menjalankan negative test berisiko menulis jika asumsinya salah pada periode shared.
7. Acceptance hosted yang aman: login admin; dashboard/filter/list/detail; periode INACTIVE/edit; audit; pemeriksaan tampilan periode bersama tanpa mutation; status akun dengan konflik dan tanpa konflik; penolakan sesi lama/report setelah disable; reaktivasi tanpa perubahan consent; penolakan route admin oleh peserta/psikolog dan laporan/chat oleh admin. Pertahankan semua audit/history.

## Validasi aktual

- Tes terarah layanan admin, API admin, restricted SQL PGlite dan layanan asesmen: **114/114 PASS** pada run final. SQL menggunakan session website_runtime non-superuser/NOBYPASSRLS dengan HMAC asli yang terikat PID/transaksi, bukan identity stub. Hak setup fixture hanya digunakan untuk DDL/data sintetis lokal.
- Browser Chrome nyata pada harness Vite localhost, API sintetis: **15/15 PASS** (13 existing yang disesuaikan dengan UI baru + 2 skenario pengguna/aktivasi/audit). Ini **local PASS**, bukan acceptance Supabase.
- TypeScript dan ESLint: **PASS** pada pemeriksaan terakhir; **git diff --check PASS** setelah penyelesaian.
- Checkpoint sebelum acceptance: hosted belum diuji. Status ini digantikan oleh bagian acceptance hosted di bawah.
- Concurrency PostgreSQL antar-koneksi: **NOT TESTED**. Local SQL menguji stale-intent rejection, rollback audit dan invariant status; PGlite tidak membuktikan perilaku penjadwalan dua koneksi hosted.
- Tidak menjalankan full regression/build karena perubahan ini diuji terarah sesuai permintaan.

## File perubahan

- `deployment/hosted/superadmin-management.sql`
- `src/lib/admin/{types,runtime,service}.ts`
- `src/lib/validations/admin.ts`
- `src/lib/dal/context.ts` (pemetaan error domain yang aman)
- `src/lib/assessment/service.ts` (clock database untuk eligibility mulai baru)
- `src/app/api/admin/users/route.ts`, `users/[userId]/route.ts`, `audit-logs/route.ts`, `periods/[periodId]/route.ts`
- `src/components/admin/console.tsx`
- `tests/{admin-api,admin-service,assessment-service,web-report-sql}.test.ts`, `tests/browser/admin.spec.ts`
- Dokumen ini.

## Prasyarat pada checkpoint lokal (telah dipenuhi pemilik sebelum acceptance)

Tidak ada keputusan produk baru yang ditunggu untuk periode/kuota/status akun: aturan pemilik sudah diimplementasikan. Provisioning psikolog/SUPERADMIN dan perubahan role tetap workflow operator sesuai batasan. Indikator klinis/agregat sensitif tetap tidak diaktifkan. Pada checkpoint lokal, aktivasi dan acceptance masih diperlukan; status aktual tercatat di bagian acceptance hosted.

## Hotfix kompatibilitas hosted ? 5 Desember 2026

- SQL mempertahankan membership bootstrap ADMIN-only dan memakai grant sementara eksplisit ADMIN FALSE, INHERIT TRUE, SET TRUE, GRANTED BY CURRENT_USER. Revoke hanya grant operator dengan RESTRICT. Snapshot original ditambah snapshot dua grant otomatis yang sudah tervalidasi; seluruh membership role lain serta jalur efektif runtime tetap ditolak. Owner, ACL, RLS dan hak per kolom dipertahankan.
- Fixture existing kini menjalankan patch sebagai postgres NOSUPERUSER CREATEROLE, bukan superuser. Setup fixture memodelkan pemilik objek website dan nama bootstrap supabase_admin. Membership baru dibuat otomatis oleh mesin PostgreSQL embedded, tidak disisipkan langsung ke pg_auth_members. Tes tambahan menyuntikkan grant runtime tak terduga sebelum guard awal maupun akhir, lalu membuktikan rollback penuh dan tidak ada sisa role/tabel audit. Business assertions tetap memakai website_runtime dengan signed identity asli.
- **Batas bukti:** PGlite melaporkan PostgreSQL **18.6**. Ini pengujian embedded dengan model deployment Supabase/aturan membership PG17, bukan PostgreSQL 17 native atau hosted acceptance. PostgreSQL/psql native tidak tersedia di PATH; tidak ditemukan listener pada 5432/54322/55432; Docker Engine tidak tersedia. Tidak menyalakan atau memprovision database baru. Lock contention dua koneksi dan perilaku timeout server native tetap NOT TESTED.
- Referensi: [PostgreSQL 17 role attributes](https://www.postgresql.org/docs/17/role-attributes.html) menjelaskan automatic ADMIN-only grant oleh bootstrap superuser; [runtime timeout configuration](https://www.postgresql.org/docs/17/runtime-config-client.html) menjelaskan batas statement dan lock.
- Hasil hotfix: **87/87 PASS** (SQL, runtime, service dan API admin); setelah penyesuaian akhir guard operator, **20/20 SQL/runtime PASS**. TypeScript, lint berkas terdampak dan git diff --check **PASS**. Tidak mengulang browser acceptance/full regression, karena UI/business rules tidak berubah.
- Blocker pada checkpoint hotfix saat itu (bukan status terbaru): review SQL final dan prasyarat operator/backup/target, aktivasi manual berizin, serta akun admin sintetis untuk acceptance aman. Tidak ada izin tersirat untuk mutation periode bersama. Pengujian replacement dan concurrency harus terisolasi; hasilnya tidak boleh diberi label hosted PASS.

Berkas hotfix: `deployment/hosted/superadmin-management.sql`, `src/lib/admin/runtime.ts`, `tests/web-report-sql.test.ts`, `tests/admin-runtime.test.ts`, dan dokumen ini. Semua perubahan Phase 6 sebelumnya tetap dipertahankan.

Review locking: assessment melakukan lock pengguna sebelum periode; booking melakukan lock pengguna sebelum slot/appointment; consultation memakai d_lock_appointment yang memanggil d_lock_pair (pengguna) sebelum lock appointment/session. admin_lock tetap users ? academic_periods ? assessment_sessions/appointments/consultation_sessions; tidak ada perubahan urutan atau perluasan desain. Verifikasi signed actor/role tetap sebelum gateway dan di dalam lock helper. Konflik lock/timeout menghasilkan kegagalan transaksi dan pesan aman untuk memuat ulang; unit test membuktikan tidak ada retry otomatis. Bukti contention/timing dua koneksi native belum tersedia.


## Acceptance hosted ? 5 Desember 2026

Identitas ketiga akun QA diverifikasi dari sesi Auth dan detail administratif, bukan nama dari file credential. Credential hanya dibaca ke memori; tidak disimpan di laporan, trace, screenshot, atau Git. Semua mutation memakai API aplikasi dengan sesi pengguna dan pemeriksaan same-origin. Tidak ada SQL operator, perubahan migration, deployment, commit atau push.

| Skenario | Bukti aktual |
|---|---|
| Login SUPERADMIN / dashboard | Hosted PASS: login UI HTTP 200, heading dashboard tampil. |
| Statistik dan filter | Hosted PASS: overview rentang tanggal dan periode HTTP 200, private no-store; tab statistik terbuka. |
| Pengguna | Hosted PASS: pencarian dua akun sintetis, detail UI, pagination limit=1 menghasilkan halaman berbeda. DTO daftar hanya id/name/role/userType/active/createdAt. |
| Psikolog | Hosted PASS: monitor HTTP 200 dan tabel UI terlihat. |
| Periode QA | Hosted PASS: satu periode `Phase 6 QA Hosted 2026-12-05` dibuat melalui UI, kemudian diedit menjadi `Phase 6 QA Hosted 2026-12-05 Edited`, 1 Agustus?30 September 2027, kuota 4; tetap INACTIVE. |
| Status akun tanpa konflik aktivitas | Hosted PASS: masing-masing peserta/psikolog menerima tepat satu HTTP 200 dan satu HTTP 409 ADMIN_STATE_CONFLICT dari dua request penonaktifan bersamaan. Status nonaktif dibaca ulang dari gateway. |
| Sesi lama / pemulihan | Hosted PASS setelah hotfix: JWT/cookie sebelumnya mendapat HTTP 403 pada API, peserta ditolak dari laporan, halaman dashboard redirect ke login. Setelah reaktivasi sesi yang sama kembali membuka dashboard. |
| Consent / audit | Hosted PASS: consent sebelum/sesudah toggle sama; event PERIOD_CREATED, PERIOD_EDITED, ACCOUNT_STATUS_CHANGED dibaca melalui API dan tabel audit. |
| RBAC / privasi | Hosted PASS: peserta dan psikolog ditolak HTTP 403 dari lima route baca admin dan mutation periode QA. Admin ditolak HTTP 403 dari web report, PDF, riwayat asesmen dan chat. Peserta pemilik membuka web report resmi HTTP 200; chat terminal HTTP 409. Anonymous admin HTTP 401; cross-origin mutation HTTP 403; filter berlebih/ekspansi clinical HTTP 422. |
| Smoke Phase 1?5 | Hosted PASS: profil/appointment psikolog, direktori peserta, kuota, riwayat, booking-context eligible, consent dan konsultasi HTTP 200. Ini smoke jalur baca, bukan pengulangan lifecycle/chat aktif atau pipeline PDF. |

Defect yang ditemukan: `ACTIVE_PROFILE_REQUIRED` dari transaksi profil ditangkap API bersarang sebelum mapping pada boundary DAL luar, sehingga akses sudah ditolak tetapi respons menjadi HTTP 503. `getCurrentProfile()` kini memetakan kegagalan identitas/akun aktif ke AuthError sebelum handler API. Tidak ada perubahan SQL, RLS, Auth token, atau privilege. Mock unit lama diperbarui agar mencerminkan `verifiedDatabaseSubject` dan transaksi yang sudah digunakan runtime; bukan bukti hosted.

Verifikasi hotfix: **54/54 auth dan assessment API tests PASS**, TypeScript dan lint tiga berkas terdampak PASS. Tidak menjalankan full regression. Hambatan awal harness (proses dev berakhir, announcer Next terbaca sebagai alert, nama fixture tidak cocok profil) diperbaiki pada harness privat; bukan defect aplikasi.

Bukti lokal yang tetap dibatasi: penggantian/deaktivasi periode, kenaikan kuota aktif, historical immutability dan konflik asesmen IN_PROGRESS memakai fixture lokal sebelumnya. Tidak ada pengujian mutasi terhadap periode bersama. Uji dua request status akun hosted membuktikan stale-intent protection, bukan pengukuran lock-timeout atau race aktivasi periode antar-koneksi.

Commit yang disarankan (belum dibuat): `feat(admin): complete restricted management and hosted Phase 6 acceptance`.


Catatan fixture konflik: percobaan booking tanpa `reportConsent` ditolak HTTP 403 sesuai aturan, dan pemeriksaan daftar memastikan tidak ada appointment baru. Ketersediaan dipulihkan. Fixture berikutnya memakai workflow resmi dengan consent eksplisit peserta sintetis dan laporan persisted existing yang eligible; bukan skor/rekam asesmen buatan atau bypass gateway. Tidak membuat asesmen baru atau mempublikasikan instrumen dalam acceptance ini.


### Hasil akhir dan cleanup

- **Hosted PASS ? konflik aktivitas:** satu appointment sintetis sah pada 8 Desember 2026 dibuat (HTTP 201), lalu dibaca ulang PENDING. Upaya menonaktifkan masing-masing pihak ditolak HTTP 409 `ACCOUNT_HAS_ACTIVE_WORK`; kedua akun tetap aktif. Monitoring berfilter PENDING HTTP 200 dan tabel jadwal browser menampilkan fixture. Monitoring rentang 1?8 Desember mengembalikan 5 baris, 2 dengan status sesi tersimpan; tanpa isi percakapan/hasil klinis.
- **Hosted PASS ? cleanup:** appointment dibatalkan melalui workflow peserta dan dibaca ulang CANCELLED. Ketersediaan hari uji dikembalikan ke nilai awal melalui API psikolog (HTTP 200); baris/history tidak dihapus. Consent khusus appointment memiliki expiredAt dan tidak aktif; seluruh standalone consent tetap sama. Tidak menghapus pesan, audit, appointment atau consent historis.
- **Hosted PASS ? audit:** filter ACCOUNT_STATUS_CHANGED mengembalikan enam event QA dengan actor, reason, timestamp serta previous/new values. Event concurrency yang kalah tidak mengubah status. Event periode dibuat/diedit juga sudah diverifikasi. Tidak menyalin identitas actor/target atau isi audit ke laporan ini.
- Peserta dan psikolog dikembalikan ACTIVE seperti semula. Periode QA tetap INACTIVE, kuota 4. Periode bersama tetap **Semester Ganjil 2026/2027, ACTIVE, 1 September 2026?31 Januari 2027, kuota 3**; tidak pernah dikirim mutation terhadap periode tersebut.
- **Hosted NOT TESTED dengan sengaja:** aktivasi/replacement/deaktivasi periode bersama, kenaikan kuota bersama, race aktivasi periode dan konflik periode dengan asesmen IN_PROGRESS. Bukti aturan tersebut tetap **local PASS** dari fixture sebelumnya, bukan hosted PASS. Tidak memerlukan mutation berisiko terhadap periode aktual untuk menyatakan acceptance aman selesai.
- **Local PASS:** 54/54 auth/assessment API tests setelah hotfix, TypeScript, ESLint berkas hotfix, git diff --check. Full regression tidak diulang.
- Berkas tambahan yang diubah pada acceptance ini: `src/lib/auth/session.ts`, `tests/auth.test.ts`, `tests/assessment-api.test.ts`, dan laporan ini. Seluruh perubahan Phase 6 sebelumnya dipertahankan. Harness dan bukti status-only berada di `.tmp/` yang diabaikan Git; tidak berisi credential/session atau konten klinis.
- Next.js tetap tersedia di **http://localhost:3000** menggunakan restricted hosted runtime. Tidak ada commit, push, deployment atau Phase 7. Tidak ada blocker implementasi Phase 6 yang tersisa dalam acceptance berizin ini.

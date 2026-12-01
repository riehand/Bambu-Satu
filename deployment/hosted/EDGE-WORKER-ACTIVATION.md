  # Edge PDF worker — paket aktivasi terpisah

28 November 2026. **Implementasi siap diuji hosted; worker produksi belum di-deploy.**
Supabase Edge Free dipilih pemilik; proposal Render Starter/disk sebelumnya tidak berlaku.
Tidak ada SQL migration/gateway/policy/bucket yang perlu dijalankan ulang.

## Implementasi

- `pdf-renderer.ts` dan `worker-core.ts` dipakai bersama Node/Edge: template, authoritative
  gateway input, SHA-256, read-back, HMAC issuer/kid/nonce/expiry/finalize tidak berubah.
- `edge-database.ts`: Postgres.js 3.4.7 pinned, parameterized SQL, restricted
  `wb_pdf_worker`, CA+hostname TLS verification, max satu koneksi per invocation,
  prepare false, statement/lock/connect timeout. Role, effective memberships, ownership
  dan bypass flags diperiksa dalam transaksi yang sama sebelum gateway query.
- `edge-machine-auth.ts`: password grant per request, JWT maksimum 900 detik sesuai
  hook reviewed; tidak menyimpan refresh token/disk. Logout scope local dalam finally,
  termasuk kegagalan job; tidak retry login/transaction otomatis. Retry-After diteruskan.
- `edge-storage.ts`: bucket tetap private/PDF-only/5 MiB, UUID path, create-only;
  tidak menyediakan update/delete. RLS tetap penentu izin dan revocation mesin.
- `edge-worker-handler.ts`: bearer server wajib, input hanya jobId/ticketId UUID,
  body dibatasi 1 KiB, satu pekerjaan per isolate; tidak menerima skor dari caller.
- Next `runtime.ts` mendukung endpoint Edge yang dipin. Recheck ownership/consent
  setelah download tetap dilakukan sebelum bytes dikirim ke browser.

## Secret/config final (tanpa nilai)

Hanya Edge Secrets: `WELLBEING_EDGE_WORKER_DATABASE_URL` (restricted URL tanpa query;
host pooler approved, port 5432/6543), `WELLBEING_PDF_SIGNING_KEY` (key hosted-v1
existing, transfer langsung privat; jangan membuat key pengganti),
`WELLBEING_STORAGE_WORKER_SUB`, `WELLBEING_STORAGE_WORKER_EMAIL`,
`WELLBEING_STORAGE_WORKER_PASSWORD`, `WELLBEING_AUTH_PUBLISHABLE_KEY`,
`WELLBEING_PDF_WORKER_TOKEN` (transport server-to-server).

Website/server developer hanya mendapat `WELLBEING_PDF_WORKER_MODE=supabase-edge`,
`WELLBEING_PDF_WORKER_URL=https://bofoowyzlnfhwcstlmgp.supabase.co/functions/v1/wellbeing-pdf-worker/`
dan transport token privat server-side. Credential mesin/DB worker/attestation key
tidak dibagikan dalam repository, browser, atau .env developer.

Build: `node scripts/build-edge-worker.mjs`. Entrypoint `build/edge-worker/index.js`.
Function `wellbeing-pdf-worker`, `verify_jwt=false`: bearer aplikasi diperiksa handler;
gateway SQL mengotorisasi job/ticket, bukan klaim caller. Tidak memakai
`SUPABASE_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY`, owner atau project JWT signing secret.
Default privileged secrets disediakan platform tetapi tidak dibaca adapter.
Secret Supabase berlaku project-wide: function lain dalam project adalah trust boundary
yang sama. Jangan memberi akses deployment function kepada pihak tak tepercaya.

## Hasil aktual dan batas bukti

| Komponen | Bukti/status |
|---|---|
| Renderer Edge | PoC hosted sebelumnya PASS; bukan pipeline laporan resmi |
| Driver restricted | PASS dari Node ke hosted: wb_pdf_worker, parameterized value, TLS CA/hostname verified |
| TLS metadata | pg_stat_ssl menunjukkan pooler→Postgres tidak TLS; ini berbeda dari socket client→pooler yang diverifikasi driver. Tidak mengubah konfigurasi jaringan shared. |
| Driver pada isolate Edge | NOT TESTED: deployment worker belum disetujui |
| Auth pengguna biasa | Hosted login 200, refresh 200, subject sama, role authenticated tetap, logout sesi uji 204; ini baseline sebelum hook diaktifkan |
| Auth mesin | Unit scoped claims/rate-limit/error/logout PASS; hosted BLOCKED sampai akun+hook disetujui |
| Storage scoped/revocation | Adapter unit PASS; operasi hosted dengan identitas mesin NOT TESTED |
| Attestation/download | Invariant worker/API unit PASS; pipeline hosted NOT TESTED tanpa report/job sah |

Tidak ada fake report/score/appointment atau perubahan konten klinis. Evidence read-only
driver dan Auth di `build/edge-worker/*-results.json`, Git ignored, tanpa credential.
CPU/peak memory worker lengkap belum diukur; log API PoC sebelumnya 403.

## Persetujuan dan urutan berikutnya

1. Pemilik menyetujui perubahan bootstrap-once menjadi **password grant per request**:
   password mesin tetap secret hosted. Crash bisa meninggalkan session Auth; JWT maksimal
   15 menit dan policy registry-disabled tetap menolak token lama. Logout gagal membuat
   respons 503 walaupun artifact mungkin sudah final; baca status database sebelum retry.
   Tidak stress-test limit Auth shared; 429 ditangani tanpa retry dan limit tidak dinaikkan.
2. Izin eksplisit aktivasi **satu identitas mesin baru dan hook reviewed**. Periksa config
   Auth terbaru melalui Dashboard pemilik atau PAT dengan izin baca/ubah Auth yang sesuai
   (akses sebelumnya 403). Jangan overwrite hook yang muncul sejak pemeriksaan terakhir.
   Registry disabled/reserved UUID terlebih dahulu, lalu Auth Admin resmi dengan UUID/email
   yang sama sesuai paket existing. Credential operator hanya provisioning, bukan worker.
3. Aktifkan hook; uji login+refresh manusia segera. Bila gagal, pulihkan setting hook
   sebelumnya dan jangan enable mesin. Enable hanya identitas baru yang cocok; tidak
   mengubah akun psikolog/peserta existing. Belum ada akun/email mesin baru dibuat.
4. Persetujuan deploy **worker Edge gratis** + transfer secrets privat. Deploy hanya
   function ini, tidak signer/probe. Uji role/TLS dari Edge sebelum membuka traffic aplikasi.
5. Setelah JWT scoped valid, uji satu PDF nonklinis di path UUID baru tanpa ledger klinis,
   create/read/hash; deny update/delete, deny controlled cross-bucket fixture, disabled-machine
   denial. Fixture lintas bucket harus disetujui dan diketahui ada; jangan memakai data Flutter
   atau menyimpulkan deny hanya dari 404 bucket acak. Object uji tidak dapat dihapus worker;
   pencatatan dan pembersihan operator memerlukan persetujuan terpisah.
6. Setelah semua checks berhasil, set config website Edge. Alur laporan resmi/booking
   tetap menunggu instrumen berizin, jawaban sah dan report/job gateway valid.

Tidak ada provisioning berbayar. Kuota Edge/Storage/egress tetap shared dengan project;
max satu koneksi per isolate bukan batas global autoscaling. Traffic burst harus dipantau
terhadap pool dan rate limit Auth. Tidak membuat tabel antrean/lock atau framework baru.

## Checkpoint aktivasi 28 November 2026 03:56 UTC

Pemilik menyetujui stateless password grant dan provisioning mesin bertahap; aktivasi
hook global masih memerlukan konfirmasi terpisah. GET project HTTP 200, identitas cocok.
GET `/config/auth` kembali **403**: konfigurasi hook terbaru belum dapat dibaca.
Belum membuat registry/account mesin, memasang secret baru, atau deploy worker.
`scripts/check-worker-auth-config.mjs` menyimpan hanya status/field hook nonsecret,
bukan seluruh konfigurasi Auth, di `build/edge-worker/auth-config-preflight.json`.

Perubahan hook yang akan diajukan setelah akses pulih: hanya
`hook_custom_access_token_enabled=true` dan
`hook_custom_access_token_uri=pg-functions://postgres/wb_machine/access_token_hook`.
Tidak mengubah provider, SMTP, redirect, JWT signing keys, trigger, atau akun existing.
Jika ditemukan hook aktif, berhenti tanpa overwrite. Snapshot field sebelumnya disimpan
sebelum aktivasi; rencana ini belum merupakan persetujuan aktivasi.

Pemulihan: hentikan traffic/enable mesin; jika uji login/refresh manusia gagal, kembalikan
field hook persis ke snapshot sebelumnya dan verifikasi manusia kembali. Registry mesin
tetap disabled; jika sudah sempat enabled, disable hanya UUID mesin tersebut sehingga
JWT lama ditolak Storage. Revoke hanya sesi mesin. Tidak menghapus Auth user, tabel,
policy atau data dan tidak rollback migration.

Tindakan pemilik sekarang: perbaiki scoped PAT untuk project ini, dengan Auth Config
Read (`auth_config_read`) dan Write untuk aktivasi/pemulihan setelah konfirmasi.
Pertahankan izin Edge/Secrets existing. Simpan privat menggunakan
`powershell -NoProfile -File scripts/save-supabase-management-token.ps1 -Replace`.
Input tersembunyi, DPAPI CurrentUser, penggantian file atomik di luar Git. Jangan kirim token.

## Token baru: checkpoint 28 November 2026 08:17 UTC

Identitas project HTTP 200 dan Auth Config Read HTTP 200. Hook aktual:
`hook_custom_access_token_enabled=false`, `hook_custom_access_token_uri=null`.
Tidak ada PATCH, akun/registry mesin baru, secret baru atau deployment pada pemeriksaan ini.
Auth Config Write **NOT VERIFIED**: GET tidak membuktikan izin tulis; tidak melakukan
no-op PATCH untuk menguji permission sebelum konfirmasi aktivasi global.

`edge-machine-activation-plan.json` berisi UUID baru yang baru dialokasikan offline,
email mesin usulan, patch dua field dan recovery patch berdasarkan hasil GET terbaru.
UUID **belum reserved di database**, akun **belum dibuat**, password **belum dihasilkan**.
Periksa ulang dua field hook tepat sebelum perubahan; stop jika drift. Setelah konfirmasi,
respons PATCH aktual akan menentukan apakah token memiliki izin tulis. Jika 403, stop;
tidak mencoba credential fallback atau memperluas izin otomatis.

## Percobaan aktivasi disetujui — 28 November 2026 08:21 UTC

- GET Auth config ulang: disabled/null, tidak ada drift; body fungsi hook cocok paket.
- Baseline akun manusia: login/refresh/logout PASS, role authenticated, claims stabil.
- Satu registry mesin UUID `a5a64568-1257-485e-af89-3f086b52c0c0` berhasil
  di-INSERT dan COMMIT dengan `enabled=false`; akun Auth mesin belum dibuat.
- PATCH aktivasi: **HTTP 403**. Hook **tidak pernah berhasil aktif**.
- GET sesudah kegagalan: disabled/null tetap; tidak perlu mengirim recovery PATCH.
- Login/refresh/logout manusia setelah penolakan tetap PASS. Tidak ada secret dipasang,
  akun existing diubah, atau function di-deploy.
- Evidence: `build/edge-worker/hook-activation-result.json` tanpa credential/claims mentah.

Endpoint PATCH memerlukan **kedua** permission `auth_config_write` dan
`project_admin_write` (Dashboard Auth Config Read-write dan Project Settings Read-write).
403 membuktikan akses write saat ini ditolak, tetapi tidak menentukan mana yang kurang.
Perbarui scoped PAT project yang sama melalui penyimpanan DPAPI existing; persetujuan
aktivasi user tetap berlaku, tidak perlu meminta persetujuan ulang jika paket tidak berubah.
Referensi: https://supabase.com/docs/reference/api/v1-update-auth-service-config

## Aktivasi berhasil — 28 November 2026 08:38 UTC

Token operator baru: Auth GET/PATCH/read-back berhasil. Hook `wb_machine.access_token_hook`
**ACTIVE**. Registry mesin existing tetap disabled; tidak dibuat row duplikat.
Login 200, refresh 200, logout 204 untuk akun manusia existing setelah aktivasi.
Claims stabil dibandingkan dengan baseline sebelum aktivasi dan sesudah refresh:
seluruh payload dibandingkan setelah mengecualikan waktu/session/jti dan timestamp AMR;
role tetap authenticated. Claims/JWT tidak disimpan ke evidence.
Tidak ada kegagalan manusia sehingga recovery hook tidak diperlukan.

Provisioning akun mesin masih **BLOCKED**: GET `/api-keys?reveal=false` HTTP 403
pada 08:39 UTC. Tidak membaca nilai key, membuat akun mesin, memasang secret, atau deploy.
Auth Admin adalah API terpisah dari Management Auth Config. Provisioning resmi memerlukan
credential operator administratif sementara, hanya di memori proses provisioning dan tidak
pernah diberikan kepada worker. Tidak membuat Auth user melalui SQL sebagai jalan pintas.

Izin PAT minimum berikutnya: API Keys Read (`api_gateway_keys_read`) serta
API Key Secrets Read (`api_gateway_keys_secret_read`) untuk mengakses key operator existing
melalui jalur privat. Bukan izin runtime worker. Registry tetap disabled sampai akun baru
terverifikasi; worker tetap hanya menerima password mesin dan JWT scoped, bukan key operator.
Jangan jalankan activation script ulang karena hook kini aktif: lanjutkan provisioning saja
setelah pemeriksaan bahwa hook aktif masih URI yang sama.

## Provisioning mesin — 28 November 2026 08:53 UTC

- Izin API Keys Read dan API Key Secrets Read: HTTP 200. Secret operator modern
  digunakan sementara di memori untuk Auth Admin createUser dengan UUID reserved;
  tidak dipasang ke worker. Auth Admin diperlukan untuk menentukan UUID registry;
  signup biasa tidak dapat menjamin UUID itu.
- Satu akun mesin dibuat melalui Auth Admin dengan UUID/email dalam activation plan.
  Tidak membuat profil manusia. Hook existing hanya dibaca, tidak diubah.
- Registry disabled menolak password grant (HTTP 500 dari penolakan hook).
  Setelah enable sementara, login HTTP 200; Auth `/user` memverifikasi token dan UUID.
  Role `wb_report_storage`, issuer/audience sesuai, lifetime 900 detik. Logout HTTP 204.
- Setelah Auth PASS, SUB/EMAIL/PASSWORD dikirim ke Edge Secrets. POST sukses dengan
  body kosong menyebabkan parser lama melempar error; registry dikembalikan disabled.
  GET metadata berikutnya mengonfirmasi ketiga nama secret tersedia. Tidak mengulang
  createUser, tidak mengganti password, tidak mengulang POST secrets. Parser telah
  diperbaiki agar menerima body kosong. Password tidak disimpan di disk developer.
- Akun manusia existing: login 200, refresh 200, subject sama, role authenticated,
  logout 204. Ini pemeriksaan subject/role; pembandingan claims lengkap telah PASS
  saat aktivasi hook sebelumnya.
- **Status sekarang: akun mesin ada; JWT scoped PASS; registry DISABLED; secrets
  hosted tersedia; Storage/revocation JWT terhadap Storage NOT TESTED.** Jangan
  mengklaim revocation Storage dari penolakan password grant saja.
- Bundle worker dibangun: 3,739,696 byte; belum deploy. Verifikasi Storage berikutnya
  perlu eksekusi hosted karena password hanya tersedia sebagai Edge Secret. Tahap
  terbaru meminta persiapan deployment; konfirmasi deployment hanya worker sebelum
  menjalankan uji hosted. Fixture lintas bucket terkontrol masih belum tersedia;
  jangan memakai objek Flutter atau menyatakan 404 bucket acak sebagai bukti isolasi.

Evidence lokal tersanitasi: `build/edge-worker/machine-provision-result.json`
menyimpan kejadian awal termasuk status penyimpanan yang sempat ambigu; checkpoint
ini mencatat rekonsiliasi GET metadata sesudahnya. Jangan rerun provisioning script:
guard sengaja menolak secret/account yang sudah ada.

## Deployment worker dan acceptance bertahap — 28 November 2026 09:02–09:08 UTC

- Persetujuan pemilik: deploy hanya `wellbeing-pdf-worker`, tanpa signer/Next.js.
- Worker versi **1 ACTIVE**, SHA-256 bundle
  `d86db422478ea5f18e1c61ede5982d9c2ea81571c550535b52e82fe18c38e38b`.
- Secret restricted DB, attestation key existing, dan server transport token dipasang
  langsung ke Edge Secrets. Tidak memakai credential owner/service_role di worker.
- Acceptance hosted: tanpa auth **401**, token invalid **401**, endpoint operator
  `verify-database` **200**, role `wb_pdf_worker`, hak efektif PASS,
  TLS CA+hostname verification PASS. Registry mesin **disabled terverifikasi 09:02:36Z**.
- Persiapan acceptance Storage menambahkan endpoint privat berflag sementara,
  PDF nonklinis, create/read/hash/update/delete/anonymous/revocation checks. Bundle
  ini **belum deployed**: koneksi operator saat precheck registry menghasilkan
  `CONNECT_TIMEOUT` sebelum konfigurasi, deployment versi berikutnya, atau enable mesin.
- Tahap berikutnya dihentikan sesuai instruksi pemilik. Tidak ada upload PDF, akun
  baru, perubahan hook, atau akses data Flutter. Worker tetap versi 1 ACTIVE.
- Recheck status registry melalui Management SQL read-only mendapat **403**;
  psql read-only TLS verify-full juga tidak berhasil terhubung. Karena itu disabled
  terbaru belum dapat direkonfirmasi; status terakhir terverifikasi disabled dan
  tidak ada langkah enable yang dijalankan setelahnya.
- Bucket fixture `wellbeing-worker-isolation-test` sudah disetujui pemilik pada turn
  ini (private, PDF-only, 5 MiB, tanpa policy baru), tetapi **belum dibuat** karena
  tahap sebelumnya terhenti. Uji lintas bucket dan seluruh acceptance Storage
  **NOT TESTED**, bukan PASS. Jangan hubungkan worker ke alur PDF aplikasi dahulu.
- Pemeriksaan lokal relevan: TypeScript PASS, lint dua file worker berubah PASS,
  tiga boundary tests PASS, build bundle PASS. Tidak full regression.

Evidence tersanitasi: `build/edge-worker/deployment-result.json`,
`storage-hosted-result.json`, `recovery-state.json`, `machine-state-psql.json`.
Lanjutkan dengan pemulihan akses operator dan read-only konfirmasi registry terlebih
dahulu; jangan rerun first-deployment script karena worker/secrets sudah tersedia.

## Koneksi pulih dan fixture kontrol siap — 28 November 2026 22:20 WIB

- DNS pooler menghasilkan dua IPv4; AAAA ENODATA. Keduanya lolos TCP 5432,
  PostgreSQL SSL negotiation, TLS 1.3 dengan CA/hostname verification, dan login
  operator resmi via psql. Query read-only keduanya: tepat satu registry mesin,
  `enabled=false`. Timeout sebelumnya tidak tereproduksi; akar penyebab historis
  belum terbukti. Tidak mengganti credential, grants atau memakai worker sebagai operator.
- Bucket `wellbeing-worker-isolation-test` dibuat sesuai persetujuan: private,
  PDF-only, 5242880 byte. Objek kontrol nonklinis
  `reports/0d2b3cd3-c61a-4a92-852d-7b735f1b319b.pdf` dibuat create-only dan
  read-back SHA-256 cocok. Tidak ada policy baru atau akses bucket Flutter.
- Worker masih versi 1 ACTIVE. Tidak enable mesin, rotate secret, atau deploy.
  Versi 1 tidak memiliki endpoint `verify-storage`; endpoint itu hanya ada dalam
  bundle lokal. Password mesin hanya di Edge Secrets, sehingga acceptance scoped
  tidak dapat dilakukan memakai proses operator tanpa mengubah desain/credential.
- Bundle acceptance lokal 3,743,223 byte, SHA-256
  `3d583ac6f5f0ff79838189d1534b39220a3ffa69f0b0ab4327fd236ca65ebe5b`.
  TypeScript dan lint file berubah PASS. Script acceptance memerlukan argumen baru
  `--approved-worker-redeploy-and-storage`; jangan jalankan tanpa persetujuan redeploy.
  Sebelum enable, script memeriksa metadata bucket serta objek kontrol yang sudah ada.
  Menguji deny read objek kontrol existing dan deny create, kemudian revocation JWT
  di Edge dengan disable operator. Flag verifikasi dimatikan pada akhir pengujian.
- **Storage acceptance BLOCKED menunggu izin redeploy hanya worker** sesuai larangan
  terbaru untuk deploy ulang tanpa instruksi. Finalization/download laporan resmi
  belum diuji: belum ada job/report eligible yang terverifikasi; tidak membuat skor palsu.
  Evidence koneksi/fixture: `build/edge-worker/operator-diagnosis.json` dan
  `build/edge-worker/storage-control.json` (tanpa secret).

## Acceptance hosted — 28 November 2026 22:28–22:30 WIB

- Deploy hanya `wellbeing-pdf-worker`; API mengembalikan versi **3**. Bundle
  SHA-256 `0057f03f499f81b9dca8097d41f1262de194d226b813262747777bad194c05b5`.
  Perubahan dibatasi endpoint acceptance. Token acceptance khusus terpisah dari
  runtime token; tidak menerima bucket/path/operasi dari body request.
- Hosted auth: tanpa token 401, token invalid 401; token acceptance tidak dapat
  memanggil generate (401). Restricted DB recheck berhasil sebelum enable mesin.
- Satu PDF nonklinis dibuat di `assessment-reports`:
  `reports/d8b5b4bd-a628-4c55-b34d-8f62d95e7a7f.pdf`.
  Upload PASS, read-back SHA-256 PASS, duplicate create ditolak, update ditolak,
  delete tidak menghapus objek (read-back/hash tetap cocok), anonymous read ditolak.
- Cross-bucket: read objek kontrol yang keberadaannya dikonfirmasi ditolak;
  create pada bucket kontrol ditolak 403. Tidak memakai data Flutter/klinis.
- **Revocation BLOCKED:** setelah sinyal READY_FOR_REVOCATION, operator menjalankan
  disable dan memastikan objek masih ada. Worker tidak mengamati denial dalam
  30 percobaan baca (jeda satu detik), lalu mengembalikan `REVOCATION_TIMEOUT`.
  Jangan mengklaim revocation PASS. Belum terbukti apakah penyebabnya jalur cache,
  policy efektif, atau timing pengamatan/streaming; pengujian tidak merekam timestamp
  commit disable dan tiap request sehingga belum cukup menentukan penyebab tersebut.
- Tahap berikutnya dihentikan. Registry DISABLED_VERIFIED pada finally dan dikonfirmasi
  lagi lewat psql read-only pukul 22:30 WIB. Flag `WELLBEING_PDF_VERIFICATION_ENABLED`
  berhasil diubah false. Tidak deploy pembersihan karena acceptance belum berhasil;
  endpoint diagnostik masih dalam bundle tetapi dinonaktifkan oleh flag. Setelah
  masalah terselesaikan, tetap wajib deploy bundle tanpa diagnostik sebelum produksi.
- Tidak mengaktifkan pipeline klinis/eligibility, tidak mengulang migration/gateway/
  policy, tidak redeploy signer/PoC/Next.js, tidak commit/push. Artefak uji tetap private.
- TypeScript PASS, lint terarah PASS, empat boundary tests PASS. Evidence hosted:
  `build/edge-worker/storage-hosted-result.json`; konfirmasi disabled:
  `build/edge-worker/machine-state-psql.json`. Field crossBucket pada evidence mentah
  masih berlabel pending karena script hanya menetapkan status akhir setelah semua
  acceptance selesai; event cross-bucket read/create denial sudah tercatat.

## Diagnosis revocation terarah — 28 November 2026 22:34–22:37 WIB

- `REVOCATION_TIMEOUT` dilempar setelah 30 `objects.download` selesai tanpa error;
  bukan HTTP timeout atau polling belum selesai. HTTP exact/timestamp tidak direkam
  harness lama. GET log Storage agregat fixture pada window acceptance ditolak 403.
- Read-only aktual: kedua policy mesin pada objects/buckets RESTRICTIVE ALL memakai
  `wb_machine.storage_enabled()`. Fungsi SECURITY DEFINER, STABLE, search_path pg_catalog;
  membaca registry sesuai sub dari request.jwt.claims. Role NOLOGIN/NOBYPASSRLS,
  bukan owner tabel, tanpa effective membership, tidak punya UPDATE/DELETE.
- Evaluasi SQL read-only sebagai wb_report_storage dengan identitas mesin yang sama:
  read committed, storage_enabled=false, fixture terlihat=0; operator memastikan
  fixture tetap ada (count=1). Ini bukti RLS database, bukan acceptance JWT/HTTP.
  STABLE memakai snapshot statement, bukan cache global lintas request. Tidak ada
  bukti kebutuhan perubahan policy/fungsi produksi.
- Download memakai authenticated Storage API, bukan signed/public URL. Dokumentasi
  resmi mengonfirmasi cache authenticated CDN dapat tetap melayani JWT sampai expiry:
  https://supabase.com/kb/troubleshooting/storage-private-bucket-files-still-accessible-after-remove-access-or-logout
  Cache adalah kandidat penyebab kuat, belum terbukti untuk request hosted kita karena
  header cache dan waktu commit disable historis tidak tersedia. Timing streaming
  juga belum tereliminasi. Jangan menyatakan cache-busting saja memperbaiki keamanan.
- Disiapkan harness revocation-only lokal: satu JWT, objek nonklinis existing,
  HTTP/status/header cache whitelist, waktu emission/receipt dan commit registry,
  pembanding SAME_URL vs CACHE_BYPASS_COMPARISON. Tidak mengulang upload/delete/
  cross-bucket, tidak refresh JWT, tidak otomatis PASS untuk 404/error/timeout.
- **Belum deploy/enable/uji ulang.** Worker hosted tetap v3; registry disabled pada
  query terbaru; flag diagnostik tetap nonaktif. Token mesin hanya tersedia di Edge.
  Diperlukan persetujuan deploy hanya worker untuk endpoint `verify-revocation`, lalu
  satu pengujian terkontrol. Setelah PASS, siapkan penghapusan diagnostik dan minta
  persetujuan deployment pembersihan sesuai instruksi terbaru.
- TSC/lint terarah/build dan empat boundary tests PASS. Evidence:
  `revocation-metadata.json`, `revocation-log-status.json` di build/edge-worker.

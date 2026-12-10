# PDF worker: evaluasi hosting gratis

Status 28 November 2026: **renderer hosted Edge PASS; worker Edge end-to-end BELUM TERBUKTI**.
Render Starter tidak dipilih dan tidak diprovision.

## Hasil deployment dan acceptance hosted

Atas persetujuan pemilik, `wellbeing-pdf-probe` v1 ACTIVE pada 2026-11-28 03:31:42 UTC.
Bundle SHA256 `538461287006b2fccc0a8d44262ae94ddf3b928f3d39bcb63397a49a622583c3`.
Target `bofoowyzlnfhwcstlmgp`; signer tidak di-deploy ulang, tidak ada secret baru.
Runtime aktual: Supabase Edge Runtime 1.79.1, compatible Deno 2.1.4.

- Tanpa token: HTTP 401. Token invalid: HTTP 403.
- Akun psikolog uji terkonfirmasi: lima request HTTP 200, melalui tiga execution ID.
- Empat PDF 2 halaman: render + parse 341–436 ms; 14.592 byte.
- Satu PDF 8 halaman: render + parse 903 ms; 23.092 byte.
- Semua hash identik dengan PDF lokal sesuai jumlah halaman.
- Sampel heapUsed sebelum/sesudah: sekitar 24,7–31,7 MiB; external 4,9–8,2 MiB.
  `rss=0` dari runtime tidak berarti konsumsi memori nol. Sampel ini bukan peak RSS.
- Tidak ada HTTP 546 pada lima request. Ini bukan pengujian kapasitas/konkurensi.
- Logout hanya sesi uji: HTTP 204; refresh token tidak disimpan.
- Pembacaan platform CPU/memory via Management Logs API: **HTTP 403**.
  CPU exact dan peak memory tetap **NOT MEASURED**; jangan menggantinya dengan wall time.
  Dashboard Edge Functions → wellbeing-pdf-probe → Metrics/Logs dapat dipakai pemilik
  untuk melihat shutdown CPU/memory; akses PAT saat ini tidak mencakup log tersebut.
- Lint terarah PASS. Tidak menjalankan regression aplikasi.

Evidence privat/lokal: `build/pdf-edge-probe/deployment.json`, `hosted-results.json`,
`platform-metrics.json` (Git ignored). PoC tetap aktif dan dibatasi akun uji; ini bukan
endpoint worker produksi dan tidak mengembalikan PDF klinis atau menyimpan objek Storage.

**Rekomendasi berdasarkan bukti:** lanjutkan adaptasi worker ke Supabase Edge Free;
renderer dan font existing terbukti berjalan di hosted tanpa disk. Jangan mengklaim
pipeline produksi siap: transport restricted SQL, Auth mesin stateless, Storage nyata,
consent/ticket dan finalization masih harus diintegrasikan/diverifikasi. Tidak perlu VPS
untuk renderer yang telah diuji. Plan/remaining quota dan CPU peak belum terverifikasi.

## PoC yang dapat diulang

```powershell
node scripts/pdf-edge-probe/benchmark.mjs
node scripts/pdf-edge-probe/build.mjs
```

Hanya memakai dependency/font existing. Output di `build/pdf-edge-probe` (diabaikan Git).
PDF jelas berlabel NONKLINIS, tanpa skor, instrumen, identitas peserta, atau baris database.
Memakai pdf-lib, fontkit, dua NotoSans, subset font, drawing A4 dan parse/read-back.
Ini menguji mekanisme renderer, bukan template klinis ataupun otorisasi pipeline.

Pengukuran Node 22.17 Windows: 2 halaman 14.592 byte, tiga run 374/256/223 ms wall,
641/453/297 ms CPU; 8 halaman 23.092 byte, 437 ms wall/609 ms CPU.
Peak RSS proses benchmark sampai 129,5 MiB. Hash tiga PDF dua halaman identik.
Angka ini **bukan** pengukuran CPU/memori Supabase Edge.
Bundle browser ESM termasuk font 3.044.313 byte; tidak memerlukan filesystem runtime.
Lint terarah dijalankan terpisah; tidak ada regression aplikasi ulang.

`deploy.mjs --approved-free-probe` hanya digunakan setelah persetujuan deployment PoC,
dengan PAT melalui environment privat. Menolak overwrite function existing.
Function baru `wellbeing-pdf-probe` memvalidasi JWT melalui Auth project yang dipin,
memerlukan email terkonfirmasi dan UUID psikolog uji yang telah disetujui.
Tidak mengakses SQL/Storage/secret signer. Tidak mengubah secret project.
`verify_jwt:false` hanya melewati verifikasi JWT gateway lama; verifikasi Auth di handler wajib.
Function mengembalikan metrik, bukan data peserta. Input dibatasi 2/8 halaman tetap.
Pengujian hosted harus mencakup tanpa token, token invalid, dan token akun uji valid;
memori sebelum/sesudah bukan peak, wall-time bukan CPU. Ambil CPU/peak dari Metrics/log
platform jika tersedia; HTTP 200 saja tidak menjamin headroom pada konkurensi.

## Kompatibilitas worker existing

| Bagian | Temuan/adaptasi minimum |
|---|---|
| PDF | JavaScript murni; 2 font total 1.253.056 byte. PoC membundel font publik, tanpa fetch/font disk. |
| Prisma 5 worker | Memakai engine native; bundle Node existing bukan bundle Edge. Ganti transport query saja dengan driver Postgres Deno/TCP, parameterized, TLS verified, role `wb_pdf_worker`; gateway SQL tetap. Belum diimplementasikan/diuji. |
| Session Auth | Store AES-GCM + fsync + lock file saat ini memang memerlukan disk durable. Tidak boleh dipindahkan begitu saja ke `/tmp` Edge. |
| Storage | Tetap publishable key + JWT `wb_report_storage`, bucket private, policy machine-enabled; tidak ada service_role. |
| Integritas | Tetap input resmi gateway, create-only upload, read-back, SHA256, HMAC finalization nonce/expiry dan download ticket. |
| Secrets Edge | Supabase menyuntikkan default privileged env. Adapter harus menerima allowlist config eksplisit, tidak memakai default SUPABASE_DB_URL/service-role. Secret project juga tersedia lintas function; bukan isolasi secret per function. |

## Jalur stateless yang diprioritaskan (rancangan, belum aktif)

Gunakan identitas mesin khusus dan Custom Access Token Hook existing. Setelah request
server terautentikasi dan job gateway valid, lakukan password grant mesin, simpan access
token hanya di memori request, dan gunakan untuk operasi Storage. Tidak menyimpan atau
memperbarui refresh token lintas invocation; request berikutnya memperoleh sesi baru.
Password mesin tetap long-lived secret **hanya di hosted**, bukan laptop/browser.
Tutup sesi sendiri dengan logout scope local pada akhir request (bukan global), termasuk
error path. Verifikasi perilaku logout dengan custom role sebelum adopsi. Crash dapat
meninggalkan session Auth; access token dibatasi hook 15 menit, registry disabled tetap
menolak Storage segera. Tidak ada jaminan penghapusan memori pada GC.

Konsekuensi: mengganti kebijakan bootstrap-once dengan credential mesin online;
menambah Auth login/logout dan kemungkinan rate limit/CAPTCHA serta sesi sisa saat crash.
Perlu persetujuan perubahan desain dan validasi Auth shared/pengguna biasa sebelum aktif.
Jangan menaikkan limit Auth shared untuk menutupi masalah. Tidak menggunakan project JWT
signing secret, token pengguna untuk worker, atau service_role. Jika ini ditolak, diperlukan
store refresh token terenkripsi eksternal dengan locking/fencing atomik; Storage object
biasa bukan pengganti lock file yang aman.

## Pilihan gratis dan keputusan

Prioritas **Supabase Edge**, tetapi keputusan GO worker menunggu pengukuran hosted dan
adaptasi DB/Auth. Batas resmi: 256 MB RAM, 2 detik CPU per worker, Free wall 150 detik,
bundle API 5 MB. Free menyertakan 500.000 invocation; penggunaan signer ikut kuota yang
sama. Storage/egress/Auth juga memakai kuota project. Status plan/kuota tersisa belum
diverifikasi; tidak ada janji gratis tanpa batas atau perubahan billing.

Render Free kompatibel dengan runtime Node/native Prisma, tetapi **worker existing tidak
kompatibel tanpa adaptasi session**: tidak ada persistent disk dan tidur setelah 15 menit.
Store eksternal memerlukan encrypted refresh token serta serialisasi refresh lintas restart
dan instance. Ini berarti tambahan tabel/ACL/gateway yang belum disetujui; jangan memakai
ledger klinis atau key-value ephemeral. Karena menambah infrastruktur/perubahan DB, opsi
ini tidak diprioritaskan selama hasil Edge belum diketahui. Belum di-deploy/diuji di Render.

Sumber resmi: [Edge limits](https://supabase.com/docs/guides/functions/limits),
[quota](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations),
[serverless SQL](https://supabase.com/docs/guides/database/connecting-to-postgres/serverless-drivers),
[Auth limits](https://supabase.com/docs/guides/auth/rate-limits),
[Render Free](https://render.com/docs/free).

Tidak ada perubahan migration/gateway, bucket/policy, Flutter, Auth Hook atau akun mesin.
Pipeline laporan resmi masih memerlukan konten berizin dan jawaban sah; benchmark ini
tidak memenuhi prasyarat tersebut dan tidak dapat membuka eligibility booking.

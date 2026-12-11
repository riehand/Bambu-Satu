# Assessment Authentication Stability Fix

Tanggal: 11 Desember 2026. Status: implementasi dan verifikasi lokal PASS; belum dideploy atau diverifikasi di produksi.

## Ringkasan

Kegagalan sementara Auth, signer, dan database sekarang gagal tertutup tanpa disalahartikan sebagai logout. Submit yang berhasil melakukan satu navigasi ke hasil. Peserta dapat memuat ulang halaman hasil tanpa mengirim ulang jawaban. Identitas, konfirmasi email, profil aktif, RBAC, restricted DAL, RLS, SSL, scoring, kuota, dan consent tetap dipertahankan.

## Temuan terkonfirmasi

1. `withVerifiedDatabaseRequest` sebelumnya mengubah **semua** error `getSession/getUser` menjadi `AUTH_REQUIRED`. Gangguan Auth/rate limit dapat menjadi 401 ?Akses peserta diperlukan?. Sekarang hanya penolakan sesi/token eksplisit atau sesi/konfirmasi email yang tidak ada yang merupakan kegagalan autentikasi. Error lain menjadi `AUTH_UNAVAILABLE`; callback database tidak dijalankan.
2. `requirePageRole` sebelumnya mengarahkan semua error pemuatan profil, termasuk database/signer unavailable, ke login. Sekarang hanya `AuthError` yang memicu redirect; gangguan layanan memicu pemulihan. `unstable_rethrow` tetap menjaga control flow Next.js.
3. Login sebelumnya memanggil `signOut` pada **semua** kegagalan profil setelah password berhasil. Sekarang sign-out hanya untuk penolakan profil/otorisasi yang terkonfirmasi, bukan kegagalan infrastruktur.
4. Proxy sebelumnya mengarahkan setiap error claims ke login dan hanya mencakup `/api/auth`. Sekarang mencakup `/api/*` agar cookie hasil refresh diteruskan ke request handler dan browser. Kegagalan proxy sementara diteruskan ke verifikasi otoritatif pada DAL/API, bukan mengizinkan data tanpa verifikasi.
5. Questionnaire melakukan `replace(results)` lalu `refresh()` segera, menghasilkan dua operasi navigasi yang tidak diperlukan. Refresh tersebut dihapus, termasuk refresh segera sesudah `push` saat keluar. Dampak race pada insiden produksi belum dapat dibuktikan dari bukti yang tersedia.
6. Layout dan halaman memanggil verifikasi profil secara terpisah. React `cache` sekarang menduplikasi hanya dalam render pass: client Supabase, verifikasi identitas, dan profil halaman. Tidak menggunakan `use cache`, cache persisten, atau global map identitas. Route Handler tetap memverifikasi setiap request; setiap caller tetap memasuki ALS masing-masing dan setiap transaksi tetap ditandatangani terpisah.

Bukti: regression test untuk 503 tanpa sign-out/redirect; expiry dan role yang salah ditolak; callback SQL tidak berjalan ketika Auth gagal; request paralel menggunakan subject masing-masing; browser mencatat hanya satu `replace` setelah submit. Bukti persistence produksi (COMPLETED, 35 jawaban, skor dan report) berasal dari laporan pemilik, bukan query baru dalam pekerjaan ini.

## Batas kesimpulan dan koneksi

Belum ada korelasi log produksi yang membuktikan apakah pemicu awal adalah Supabase Auth, refresh race antar-request, signer, pool acquisition, atau jaringan. Tidak mengklaim seluruh masalah infrastruktur telah hilang. Refresh-token reuse yang ambigu tetap unavailable, tidak otomatis logout atau retry mutasi.

Vercel tetap menggunakan transaction pooler port 6543, `pgbouncer=true`, connection limit 1, serta sertifikat dan verifikasi SSL existing. `maxWait=5000`, timeout transaksi 15000 ms, signer timeout 5000 ms, dan claim 30 detik tidak diubah. Menambah pool tanpa metrik produksi tidak dibenarkan. Pengurangan pembacaan/navigasi duplikat mengurangi pekerjaan; bukan bukti bahwa pool sebelumnya penuh. Binding HMAC tetap memakai PID + transaction ID yang diperoleh di dalam interactive transaction yang sama; `set_config(..., true)` tetap transaction-local.

Log baru hanya berisi stage dan code allowlist: AUTH_SESSION, AUTH_USER, AUTH_PROXY, PAGE_PROFILE, LOGIN_PROFILE, ASSESSMENT_API, DAL_TRANSACTION, DAL_SIGNER. Prisma P2024/P2028 dan kegagalan signer dapat dibedakan. Tidak ada exception mentah, URL, JWT, identitas, jawaban, skor, atau bindings SQL. Error yang tidak dikenal dicatat sebagai UNAVAILABLE.

## File dan alasan perubahan

- `src/lib/auth/verification.ts`: klasifikasi eksplisit sesi ditolak vs layanan unavailable.
- `src/lib/diagnostics.ts`: logger stage/code dengan allowlist.
- `src/lib/dal/context.ts`: klasifikasi Auth, memoization render-pass, diagnosis transaksi/signer; boundary transaksi tetap sama.
- `src/lib/supabase/server.ts`: satu client per render-pass; cookie adapter existing dipertahankan.
- `src/lib/auth/session.ts`: deduplikasi profil halaman dan tidak redirect pada kegagalan sementara.
- `src/proxy.ts`: cakupan API, cookie propagation, klasifikasi claims failure.
- `src/app/api/auth/login/route.ts`: jangan hapus sesi karena profil temporarily unavailable.
- `src/lib/assessment/http.ts`: diagnosis 503 yang aman, tanpa mengubah service submit.
- `src/components/participant/questionnaire.tsx`: satu navigasi sesudah submit/leave.
- `src/components/participant/request-recovery.tsx`: retry read-only dan link history.
- `src/app/participant/layout.tsx`: fallback tanpa children terlindungi jika verifikasi profil gagal; layout berada di luar error boundary segmennya sendiri.
- `src/app/participant/assessment/[sessionId]/results/page.tsx`: pemulihan pembacaan hasil tanpa submit ulang.
- Tes: `auth-verification`, `auth-dal-stability`, `auth`, `participant-boundary`, `proxy`, `staging-request`, browser `assessment-review`, dan adapter visual `main`/`next-navigation`.

`participant/error.tsx` tetap menggunakan prop `retry` sesuai dokumentasi Next.js 16.4.6 lokal. Assessment service, gateway SQL, idempotency, scoring dan kuota tidak diubah. Hasil COMPLETED tetap dapat dibaca dari history; retry submit mengembalikan skor/report existing, bukan membuat ulang.

## Dampak keamanan

Akses protected tidak diberikan saat identitas atau profil tidak dapat diverifikasi. Fallback layout tidak merender children. Endpoint tetap memeriksa role, profil aktif, ownership dan origin. Sesi asli yang invalid tetap ditolak. API, Server Action, dan request berikutnya tidak memakai memoized identitas dari request sebelumnya. Tidak ada retry otomatis mutation, perubahan database, secret, environment produksi, release policy chatbot, worker, atau deployment.

## Hasil eksekusi

- Tes terarah: **121/121 PASS** (8 file).
- Full Vitest akhir: **858/858 PASS**, 69 file. Run awal memiliki satu fixture legacy `error: "invalid"` yang tidak merepresentasikan penolakan JWT eksplisit; diganti menjadi `{code: "bad_jwt", status: 401}` dan seluruh suite dijalankan ulang. Assertion penolakan akses tetap dipertahankan.
- Playwright: **60/60 PASS** untuk assessment, review dan chatbot consent; setelah menambah UI pemulihan, file review dijalankan ulang **10/10 PASS**. Total 61 skenario unik, bukan 70 skenario unik.
- Browser menggunakan harness Vite sintetis existing, bukan login hosted atau E2E Vercel. Mencakup submit satu navigasi, autosave/resume, riwayat, kegagalan simpan, recovery tanpa POST, serta consent chatbot.
- `npm.cmd exec -- tsc --noEmit`: PASS.
- `npm.cmd run lint`: PASS.
- `npm.cmd run build:vercel`: PASS (Prisma generate dan Next.js production build, termasuk Cache Components/PPR).
- `git diff --check`: PASS.
- Tidak menjalankan SQL hosted, mutation produksi, atau akun/data klinis nyata. Unit/isolated SQL tests memakai data sintetis; HMAC forwarding dan ALS isolation diuji dengan client sintetis.

## Instruksi deployment oleh pemilik

1. Review perubahan dan otorisasi commit/push/deployment secara terpisah. Tidak ada tindakan tersebut dijalankan otomatis.
2. Build/deploy source yang sama dengan `npm run build:vercel`, tanpa migrasi atau perubahan environment. Pertahankan restricted URL, TLS, signer dan feature gating existing.
3. Melalui akun uji resmi: login, start/resume, submit, pastikan satu navigasi hasil, lalu buka kembali history. Jangan mengulang asesmen yang sudah COMPLETED untuk memulihkan halaman hasil.
4. Periksa log allowlisted pada Vercel jika gagal. Bedakan AUTH_USER/AUTH_SESSION, DAL_SIGNER, DAL_TRANSACTION (mis. P2024/P2028), PAGE_PROFILE. Jangan membagikan token/cookie atau data klinis.
5. Validasi sesi benar-benar expired masih menuju login/401, profil inactive/role salah tetap ditolak, dan browser menerima cookie hasil refresh. Observasi produksi ini masih NOT TESTED.

## Rollback

Gunakan deployment Vercel sebelumnya yang telah dikenal, atau revert hanya perubahan dalam daftar di atas lalu rebuild setelah persetujuan pemilik. Tidak ada rollback database/migration, reset kuota, pembatalan hasil, atau penghapusan cookie massal yang diperlukan. Rollback aplikasi tidak membatalkan assessment yang sudah tersimpan.

## Blocker tersisa

Tidak ada blocker lokal. Validasi gejala intermittent pada Vercel dan korelasi timeout aktual memerlukan deployment yang disetujui serta observasi produksi. Jangan menaikkan connection limit atau mengubah TLS sebagai dugaan perbaikan.

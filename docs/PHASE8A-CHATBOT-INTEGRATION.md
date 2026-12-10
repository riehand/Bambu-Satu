# Phase 8A.1 ? Chatbot integration finalization

**PHASE 8A.1 READY FOR OPERATOR REVIEW** ? paket kode dan prosedur siap direview, **bukan READY FOR ACTIVATION**. Tanggal 6 Desember 2026. Tidak ada mutation hosted, credential generation, release enablement, deployment, commit atau push.

## Perubahan aplikasi

- Results selalu memasang consent panel; status/withdrawal tidak bergantung pada flag pemberian izin baru.
- GET STATUS dan POST REVOKE tetap melalui verified participant, signed DAL, same-origin CSRF untuk mutation, UUID/strict body validation, expectedGrantId dan private no-store. Tidak mengembalikan skor.
- GRANT memerlukan konfigurasi hosted/gateway, website flag, disclosure terstruktur yang disetujui; gateway tetap mengecek release_policy.enabled secara independen. Tidak ada bypass DB gate.
- Schema consent dipakai server dan browser. UNAVAILABLE dapat memiliki metadata grant lengkap atau null/null; tidak diterjemahkan menjadi NONE. Partial metadata ditolak. Known unavailable grant tetap dapat diminta revoke; hasil final ditentukan DB.
- Panel menampilkan scope per asesmen, exact technical field set, pemisahan consent, expiry WIB, withdrawal limitations, emergency suspension. Approved recipient/processing/duration/retention berasal notice configuration saja; jika absent tidak ada grant button. Tidak mengarang approval atau retensi.
- Gateway failure hanya memengaruhi panel, bukan rendering hasil asesmen. Tidak menggunakan owner, mock, PDF requirement, atau fallback yang menganggap consent kosong.

File utama: `consent-runtime.ts`, `consent-contract.ts`, route `/api/chatbot/consent`, `chatbot-consent-connected.tsx`, results page; targeted runtime/API/browser tests dan view harness lokal. Tidak mengubah SQL gateway existing.

## Bukti hosted terkini (read-only restricted)

Koneksi menggunakan project endpoint yang sesuai dan session_user **website_runtime**, tanpa superuser/BYPASSRLS/CREATEROLE/CREATEDB. Client certificate verification memakai CA Supabase existing; percobaan pertama tanpa CA ditolak SELF_SIGNED_CERT_IN_CHAIN, lalu berhasil tanpa menonaktifkan verifikasi. `pg_stat_ssl` pada backend pooler mengembalikan false: jangan menafsirkan ini sebagai bukti TLS seluruh hop; operator harus mengonfirmasi koneksi provider.

| Komponen | Hasil 6 Desember |
| --- | --- |
| website_runtime | LOGIN, NOINHERIT; tidak ada reachable role via USAGE/SET |
| chatbot_app | LOGIN, INHERIT; NOSUPERUSER/NOBYPASSRLS; tidak ada reachable role via USAGE/SET |
| wb_chatbot_reader / writer | NOLOGIN, NOINHERIT, NOSUPERUSER/NOBYPASSRLS |
| manage_consent_v1 | SECURITY DEFINER, owner writer, runtime EXECUTE; hash `4629eafe755550ba11332f3d451a2390` cocok |
| read_assessment_v1 | SECURITY DEFINER, owner reader, runtime EXECUTE false; hash `1c563ae60f771bd669a74d0880c1044c` cocok |
| read_latest_assessment_v1 | **Sudah installed**, owner reader, runtime EXECUTE false; hash `8d49867d6c98590fdf5cbbfe66a0cb73` cocok |
| search_path ketiga gateway | pg_catalog, pg_temp |
| 4 tabel wb_chatbot | RLS enabled; website_runtime direct SELECT false |
| chatbot_app clinical access | Direct SELECT/INSERT false pada users, sessions, answers, scores, reports; audit direct SELECT/INSERT false |
| audit authorities | reader/writer INSERT true; dua audit INSERT policies terdaftar |
| web_report | Installed SECURITY DEFINER, owner wb_pdf_access, website EXECUTE true |

Tidak membaca rows key/policy/grants/audit, participant, scores, messages atau questions. Key existence/32-byte length, nilai enabled/duration/reference, isi evidence instrumen dan versi published **belum diverifikasi terkini** karena restricted access; tidak memakai owner untuk menutup keterbatasan ini. Preflight operator baru memeriksa ini tanpa mengembalikan key maupun data peserta. Bukti dormant kosong pada 2 Desember tetap historis, tidak dianggap status sekarang. **Jangan replay Stage 10D/10F atau web-report patch.**

## Kontrak assessment selection dan FastAPI

Tidak ditemukan source FastAPI/consumer dalam repository ini. Kontrak dokumentasi tersedia, tetapi pilihan yang benar-benar dipakai backend belum dapat dikonfirmasi. Rekomendasi bersyarat: gunakan latest gateway hanya jika kedua lead menyetujui per-assessment withdrawal dan fallback ke grant lama.

Stage 10F mengurutkan completion time DESC, session UUID DESC (bukan consent time); hanya completed owned session dengan matching active consent, finite timestamp, valid score/category dan matching report. PENDING PDF diperbolehkan. Revoked/expired grants dikecualikan; hasil terpilih invalid gagal tertutup, tidak fallback. Revoke newest grant dapat memilih older active grant: **withdrawal per asesmen, bukan global**. Tidak mengubah semantik secara diam-diam.

Backend environment yang diperlukan kontrak:

| Variable | Isi / custody |
| --- | --- |
| WELLBEING_CHATBOT_DATABASE_URL | Dedicated chatbot_app connection, server secret store, verified TLS + bounded pool |
| WELLBEING_CHATBOT_SIGNER_KEY_HEX | Exactly 64 hex chars encoding 32 raw random bytes; terpisah website actor key |
| WELLBEING_CHATBOT_CONTEXT_ENABLED | Backend stop flag, false sampai authorized |
| ASSESSMENT_WEBSITE_URL | URL website untuk navigasi, bukan REST context handoff |

Tidak menambahkan nama env Auth/provider yang tidak terbukti dipakai consumer. Mobile lead harus memetakan konfigurasi Auth existing ke project yang sama. Tidak ada direct clinical SQL dari Flutter.

FastAPI wajib: verifikasi JWT Supabase (signature/issuer/audience/expiry), confirmed canonical Auth UUID; sub tidak berasal input user. Gateway independently checks active PARTICIPANT. Login langsung chatbot_app, satu pinned transaction (transaction pooling hanya jika driver mempertahankan connection sepanjang BEGIN?COMMIT; disable incompatible prepared statements). Ambil pid/tx/epoch pada transaksi yang sama; sign exact serialized UTF-8 JSON sekali dengan HMAC-SHA256 raw decoded 32-byte key, audience `wellbeing-chatbot-hosted-bofoowyzlnfhwcstlmgp-v1`, TTL 1?30 detik, recipient/purpose/scope sesuai handover. Latest memakai selection=LATEST_CONSENTED tanpa explicit IDs; explicit gateway memakai matching session/report IDs. Query parameterized. Validasi AssessmentResultV1; gunakan hasil **hanya sesudah commit audit berhasil**. Failed commit/audit/validation = discard, generic support tanpa skor. Jangan membuka transaksi selama inference atau memakai cached scores/retry signature lama. Minimalkan context provider ke approved scores/categories/date; IDs, DB credential, HMAC, raw scores/context response tidak dikirim ke Flutter. Persetujuan LLM terpisah wajib ada.

## Validasi aktual

- **Local PASS:** 33 tests runtime/contract + Stage9 signed consent + Stage10C/10F SQL fixture; kemudian 5 API auth/CSRF tests tambahan (38 total). Mencakup disabled STATUS/REVOKE/GRANT, expected grant, cross-owner/invalid signature/transaction binding, inactive, missing/revoked/expired, invalid score, PENDING PDF, direct access denial, required audit/audit failure dan latest selection. Failed commit di adapter diuji sebagai mocked transaction failure, bukan kegagalan network COMMIT hosted.
- **Local browser PASS:** 5 tests panel suspension, revoke exact grant, missing gateway, UNAVAILABLE, malformed state, NONE tanpa grant action. Harness sintetis existing, bukan hosted grant.
- TypeScript dan targeted lint PASS; diff-check PASS. Tidak menjalankan full suite atau build ulang yang tidak diminta.
- SQL fixture PGlite memakai role/session authorization dan gateway bodies, bukan bukti login Supabase aktual. Operator preflight script belum dieksekusi dan bukan hosted PASS. Multi-connection race/in-flight revocation **NOT TESTED pada fase ini**; review lock order user?grant konsisten, namun tidak menjamin cancellation read yang sudah berjalan. Joint acceptance perlu bukti tersebut.
- Hosted read-only metadata PASS sebatas tabel di atas. Hosted grant/revoke/read-with-audit dan FastAPI/mobile end-to-end **NOT TESTED**; operasi tersebut membutuhkan approval dan konfigurasi aktif.

## Urutan manual dan blocker aktivasi

1. Review `CHATBOT-ACTIVATION-RUNBOOK.md`, target, recovery point, lalu jalankan `deployment/hosted/chatbot-activation-preflight.sql` read-only memakai operator.
2. Cocokkan effective ACL/RLS, key presence/length, release state, approval metadata, question counts/options dan academic-period metadata. STOP jika drift; jangan replay patch.
3. Data owner memberi evidence notice/duration/recipient/provider/retention serta persetujuan instrument; kedua lead memilih explicit vs latest/fallback semantics. Mobile lead menyediakan actual consumer evidence. Metadata publication tidak membuktikan lisensi/wording approved.
4. Provisioning credential/key/policy dormant hanya setelah izin tersendiri. Verifikasi credential website existing tanpa rotasi yang tidak perlu. Konfigurasi notice sesuai approved DB duration.
5. Review window global release dan joint synthetic acceptance sebelum enable; tidak ada synthetic-only allowlist pada singleton policy. Owner menyetujui enable secara eksplisit.

## Joint checklist (belum dieksekusi)

1. Register akun sintetis lewat website, konfirmasi email; cocokkan canonical UUID pada login mobile.
2. Complete approved instrument melalui website; buka web report. Jika instrumen belum approved, STOP pembuatan asesmen baru; existing valid synthetic result hanya boleh dipakai bila diotorisasi.
3. Berikan consent eksplisit setelah approved notice; kirim request chatbot mobile.
4. Backend mengambil context lewat gateway, validasi V1, COMMIT audit sebelum context digunakan. Operator memverifikasi audit tanpa menyalin isi klinis. Pastikan Flutter response/log tidak memuat raw context/identifiers.
5. Cabut consent; request berikutnya tidak dapat membaca asesmen yang dicabut. Untuk latest, uji older grant sesuai keputusan pemilik, jangan menamakan fallback sebagai global revoke.
6. Uji simultaneous read/revoke, bound timeout dan failed commit; jangan gunakan context dari transaksi gagal. Dokumentasikan in-flight read yang lebih dahulu linearized.
7. Disable release policy: reads dan new grants ditolak; STATUS/REVOKE tetap bekerja. Hentikan external inference yang belum disetujui; disabled release bukan penghapusan downstream copies.

Periode bersama wajib tetap ACTIVE Semester Ganjil 2026/2027, 1 September 2026?31 Januari 2027, quota 3. Tidak ada tindakan phase ini mengubahnya.

Recommended commit (belum dibuat): `fix(chatbot): preserve withdrawal during suspension and prepare hosted activation review`

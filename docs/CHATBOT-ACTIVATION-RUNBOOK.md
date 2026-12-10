> **SUPERSEDED - 10 December 2026:**
> Historical procedure. Do not execute its provisioning
> or activation commands against the current hosted database.
> Current specification:
> [CHATBOT-INTEGRATION-CURRENT.md](CHATBOT-INTEGRATION-CURRENT.md).

> **Phase 8A.2 update (6 December 2026):** owner confirms operator preflight passed with empty key/policy, PG17.11 and published instrument metadata. No hosted execution in Phase 8A.2. Decisions: explicit selection, 90 days, OpenAI API, no permanent score copies. Approval reference/wording and actual provider retention remain required inputs. Executable commands and recovery semantics: [provisioning report](PHASE8A2-CHATBOT-PROVISIONING.md). Separate approval: [controlled activation](CHATBOT-CONTROLLED-ACTIVATION.md). Consumer contract: [FastAPI explicit handover](CHATBOT-FASTAPI-EXPLICIT-HANDOVER.md). Do not rerun migrations or activate latest fallback.

# Chatbot activation runbook ? operator review only

Target: `bofoowyzlnfhwcstlmgp`, Supabase PostgreSQL 17. Tidak ada langkah aktivasi dalam runbook ini yang telah dieksekusi pada Phase 8A.1. Jangan mengulang Stage 10D/10F: ketiga gateway sudah ditemukan dengan hash sesuai repository pada pemeriksaan restricted 6 Desember 2026.

## Stop conditions dan prasyarat

1. Pemilik database memverifikasi project ref di Dashboard dan hostname/project-qualified username koneksi. Nama database `postgres` bukan bukti target. Gunakan koneksi operator resmi, TLS verify-full dengan CA Supabase yang diverifikasi, password melalui secret manager/secure prompt; jangan URL ber-password di command history.
2. Verifikasi backup/recovery point yang benar-benar tersedia, waktu backup, akses dekripsi dan prosedur restore. Backup historis bukan bukti recovery point terkini. Jangan melakukan restore shared secara otomatis. Simpan snapshot konfigurasi release dan credential version secara privat; jangan ekspor key ke laporan.
3. Jalankan `psql -X -v ON_ERROR_STOP=1 -P pager=off -f deployment/hosted/chatbot-activation-preflight.sql` dengan koneksi privat yang sudah ditetapkan. File memakai READ ONLY, timeout dan ROLLBACK. Tidak membaca peserta/skor/isi audit. Error/missing object/drift = STOP, bukan alasan replay migration.
4. Cocokkan function hashes, owner, search_path, SECURITY DEFINER, effective EXECUTE, RLS/column grants dan reachable memberships. `website_runtime` hanya consent management; `chatbot_app` hanya dua reader. Role internal NOLOGIN. PUBLIC/anon/authenticated/service_role tidak boleh mengeksekusi gateway. `chatbot_app` tidak boleh membaca tabel clinical/key/audit secara langsung. Reader/writer harus mampu INSERT audit sesuai policy. Membership bootstrap ADMIN-only postgres dari supabase_admin pada PG17 tidak sama dengan runtime inheritance; jangan mencabutnya atau menambah grant sementara tanpa kebutuhan.
5. TLS client?pooler harus terverifikasi. `pg_stat_ssl` mengukur koneksi backend: hasil false melalui pooler tidak membuktikan client tidak memakai TLS, tetapi juga bukan bukti TLS pooler?database. Konfirmasikan transport sisi provider sebelum sign-off. Jangan menggunakan rejectUnauthorized:false.

## Keputusan pemilik sebelum provisioning

- Institusi/data owner: penerima dan provider AI yang diizinkan, tujuan/scope, durasi detik, wording notice/version, referensi persetujuan, retensi/downstream deletion, batas withdrawal, training/logging/lokasi pemrosesan.
- Keputusan owner Phase 8A.2: explicit assessment selection melalui read_assessment_v1 saja, tanpa automatic latest/older fallback. Durasi tepat 7776000 detik. Older assessment hanya dengan pilihan baru eksplisit dan consent aktif. Latest gateway tetap terpasang, tidak dipakai consumer.
- Mobile lead: source FastAPI aktual, bukti verifikasi Supabase JWT, pinned transaction, commit-before-inference, dan secret custody. Repository ini belum berisi implementasi consumer tersebut.
- Bukti penggunaan/publikasi instrumen dan persetujuan joint synthetic acceptance. Jangan menganggap reference string atau synthetic fixture sebagai approval institusi.

## Provisioning privat, tetap disabled

Hanya setelah persetujuan terpisah. Operator menjalankan parameterized statements dari runner privat, tanpa SQL trace/log parameter. Jangan menempelkan secret pada Dashboard, file SQL atau terminal history.

1. `chatbot_app` sudah LOGIN menurut metadata. Jangan mengubah password jika credential existing sah tersedia di secret store backend. Bila belum tersedia, pemilik menyetujui provisioning/rotation khusus role itu; gunakan admin driver yang mengutip password secara aman (DDL role tidak menerima bind password), tidak menulis statement ke log. Jangan mengubah website_runtime atau credential Flutter. Verifikasi login actual chatbot_app, role flags, effective privileges dan TLS sesudahnya.
2. Verifikasi credential website_runtime existing dengan SELECT session_user dan effective privilege checks; tidak perlu rotasi. Tidak ada pemberian owner/service_role fallback.
3. Jika preflight memastikan signer_key kosong: generate **32 byte CSPRNG** di memori runner privat; kirim raw byte melalui bind parameter ke `INSERT INTO wb_chatbot.signer_key(singleton,secret) VALUES(true,$1::bytea)`. Simpan representasi lowercase hex **64 karakter** ke secret store backend `WELLBEING_CHATBOT_SIGNER_KEY_HEX`. Jangan gunakan website actor key. Jangan overwrite key existing; existence berarti koordinasikan pemilik dahulu.
4. Dalam transaksi terbatas (lock_timeout 3s, statement_timeout 15s), insert policy hanya bila belum ada: `INSERT INTO wb_chatbot.release_policy(singleton,enabled,consent_duration_seconds,approval_reference) VALUES(true,false,$1::integer,$2::text)`. Parameter berasal approval yang diverifikasi. Unique conflict menghentikan operasi; jangan upsert blind. Jika policy existing, review nilai dan owner change request terpisah sebelum perubahan.
5. Commit konfigurasi dormant, verifikasi count/length key saja, duration/approval-presence dan enabled=false. Tidak mengembalikan key. Jika DB gagal, jangan menyalakan backend; hapus pending secret version yang tidak menjadi aktif sesuai prosedur secret store, bukan menghapus history database.
6. Website: `WELLBEING_CHATBOT_SHARING_ENABLED=false`; backend: `WELLBEING_CHATBOT_CONTEXT_ENABLED=false`. Konfigurasi public disclosure website di `WELLBEING_CHATBOT_APPROVED_NOTICE_JSON`: policyVersion, approvalReference, recipient, processingScope, durationSeconds, retention, withdrawal. Seluruh field harus bersumber persetujuan; duration harus cocok dengan policy DB. Tidak ada default angka/penerima/provider yang dianggap disetujui. Env bukan bukti approval.

## Controlled acceptance dan enablement

Tidak ada per-user allowlist dalam release_policy singleton saat ini: enable mengizinkan semua pemilik eligible untuk memberikan consent. Karena itu jangan menyebut enable global sebagai isolated synthetic-only release. Gunakan window terkoordinasi, website/backend sharing tetap off sampai tim siap, hanya akun sintetis berizin, dan persetujuan owner khusus untuk window tersebut. Jangan membuat flag seolah memberi isolasi yang tidak ada.

Setelah prasyarat lengkap, owner menyetujui urutan: policy enabled=true ? backend context enabled untuk acceptance ? website sharing enabled dengan notice resmi. Gunakan transaksi bersyarat terhadap expected policy/reference/duration, pastikan tepat satu row berubah, COMMIT lalu verifikasi. Jangan aktifkan jika approval/reference tidak cocok. Uji checklist bersama di laporan Phase 8A; apabila gagal, lakukan emergency disable. Ini bukan izin pemrosesan LLM eksternal; pengambilan gateway dapat diuji tanpa mengirim context ke provider.

## Emergency stop, rotation, recovery

- Owner: `UPDATE wb_chatbot.release_policy SET enabled=false WHERE singleton` dalam transaksi dengan timeout; pastikan COMMIT dan baca ulang false. Backend context false dan website sharing false. **STATUS/REVOKE website tetap tersedia.** Website flag sendirian tidak menghentikan backend reads.
- Tidak menghapus grants/audit atau menonaktifkan RLS. Grants tersimpan tidak otomatis dicabut; enable ulang dapat memulihkan akses grant yang belum expired/revoked. Pemilik harus memutuskan perilaku restart sebelum enable ulang.
- Read yang sudah berjalan/committed tidak dibatalkan retroaktif. Gateway mengunci user lalu grant; revoke menunggu transaksi pemegang lock. Downstream harus berhenti memakai context baru saat suspension, jangan menyimpan/reuse skor. Tidak menjanjikan pembatalan inference yang sudah terkirim.
- Key rotation: disable policy, hentikan request baru, drain bounded transactions, generate key baru secara privat, replace satu singleton lewat parameter binding dalam transaksi, distribusikan secret version backend saat masih disabled; uji signature valid/invalid dan commit-before-use. Single-key schema tidak mendukung overlap. Jangan memulihkan key yang bocor; gunakan key baru. Tidak rotasi website actor key.
- Gagal provisioning/activation: pertahankan disabled; pulihkan konfigurasi backend/website ke versi sebelum perubahan. Jangan menjalankan DROP/reset/restore shared otomatis. Recovery database hanya setelah operator mengevaluasi transaksi committed, backup dan dampak terhadap kedua tim. Role/ACL drift membutuhkan patch reviewed terpisah, bukan privilege bypass.

## Instrument publication (separate approval)

Operator memeriksa metadata question-set dan counts menggunakan preflight. Pemilik instrumen membandingkan exact 21 DASS-21 +14 WEMWBS Indonesian items, order, options, dimensions, instructions dan scoring dengan materi berlisensi secara privat; metadata/count tidak membuktikan wording benar. Jika belum approved/published: siapkan import parameterized versi **unpublished** melalui workflow operator yang disetujui, validasi lengkap menggunakan validator existing, tinjau evidence, baru publikasi dalam transaksi dengan trigger tetap aktif. Jangan memodifikasi published set atau sessions pinned; revisi memerlukan versi baru. Jangan mengubah periode bersama ACTIVE/kuota 3. Jangan memakai seed sintetis atau membuat hasil peserta di database.

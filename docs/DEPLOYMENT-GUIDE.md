# WellBeing Hub — Deployment Guide (Provider-Neutral)

Panduan ini menjelaskan kebutuhan deployment mandiri (*standalone*) website **WellBeing Hub** tanpa mengasumsikan penyedia hosting tertentu.

---

## 1. Kebutuhan Runtime & Build

- **Runtime**: Node.js LTS (v20+ direkomendasikan) dengan dukungan penuh server-side Next.js App Router (bukan *static export*).
- **Install**: `npm ci`
- **Prisma Client**: `npx prisma generate`
- **Build**: `npm run build`
- **Start**: `npm run start` (mendengarkan port dari `PORT` / default `3000`)

---

## 2. Inventaris Environment Variables (Tanpa Nilai)

### A. Konfigurasi Publik (Browser-Safe)
- `NEXT_PUBLIC_SUPABASE_URL` — URL project Supabase (`https://<ref>.supabase.co`).
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Publishable key Supabase Auth.

### B. Konfigurasi Server-Side Wajib
- `SITE_URL` — Origin kanonik website produksi (`https://<domain-produksi>`).
- `WELLBEING_RUNTIME` — Set ke `hosted`.
- `WELLBEING_HOSTED_PROJECT_REF` — Project ref Supabase (`bofoowyzlnfhwcstlmgp`).
- `DATABASE_URL` — Connection string PostgreSQL untuk role terbatas **`website_runtime`** melalui Supabase pooler (`sslmode=require&sslaccept=strict&connection_limit=1`). **Jangan pernah** menggunakan `postgres` atau `service_role`.
- `WELLBEING_SIGNER_URL` / `WELLBEING_SIGNER_MODE` & `WELLBEING_SIGNER_TOKEN` — Konfigurasi signer identitas transaksi DAL (64-char hex token, server-side only).

### C. Konfigurasi Opsional / Fitur Terpisah
- `WELLBEING_CONSULTATION_POLICY` — Set ke `phase5-v1` jika kebijakan konsultasi & live chat diaktifkan.
- `WELLBEING_PDF_WORKER_URL`, `WELLBEING_PDF_WORKER_TOKEN`, `WELLBEING_PDF_WORKER_MODE` — Opsional; laporan web berfungsi penuh tanpa PDF worker.

### D. Konfigurasi Chatbot (Ditunda / Nonaktif)
- `WELLBEING_CHATBOT_SHARING_ENABLED` — Biarkan `false` atau tidak disetel.
- `WELLBEING_CHATBOT_APPROVED_NOTICE_JSON` — Tidak diperlukan selama sharing nonaktif.

---

## 3. Konfigurasi Supabase Auth & Database

1. **Supabase Auth Redirects**: Pada Dashboard Supabase → *Authentication → URL Configuration*, tambahkan domain HTTPS produksi pada **Site URL** dan **Redirect URLs** (`https://<domain-produksi>/auth/confirm`).
2. **TLS & Pooler**: Gunakan Supabase session/transaction pooler dengan `sslmode=require&sslaccept=strict` dan sertifikat CA Supabase (`deployment/hosted/supabase-prod-ca-2021.crt`).
3. **Database**: Jangan menjalankan `prisma db push` atau `prisma migrate reset` ke database *hosted*. Skema, instrumen `v1.0-id`, dan periode akademik aktif sudah terpasang.

---

## 4. Urutan Deployment & Verifikasi Pasca-Deploy

1. Siapkan environment variables server-side di secret manager platform hosting (jangan simpan di Git).
2. Jalankan `npm ci`, `npx prisma generate`, dan `npm run build`.
3. Jalankan aplikasi (`npm run start`) di belakang HTTPS.
4. Verifikasi pasca-deploy:
   - `/`, `/auth/login`, `/auth/register`, `/help`, `/privacy` mengembalikan HTTP `200`.
   - `/participant/dashboard`, `/psychologist/dashboard`, `/admin/dashboard` tanpa sesi me-redirect ke `/auth/login`.
   - Endpoint `/api/assessment/quota` tanpa sesi mengembalikan HTTP `401`.
   - Login akun uji untuk masing-masing peran (Participant, Psychologist, Super Admin) berhasil mengarahkan ke dashboard masing-masing.

---

## 5. Prosedur Rollback

1. Arahkan trafik kembali ke deployment/versi sebelumnya pada platform hosting.
2. Karena website ini *stateless* dan tidak menjalankan migrasi otomatis saat startup, rollback aplikasi tidak memerlukan perubahan skema database.

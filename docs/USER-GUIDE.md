# WellBeing Hub — Panduan Pengguna Singkat

Panduan penggunaan fitur utama website **WellBeing Hub** untuk tiga peran pengguna.

---

## 1. Participant (Mahasiswa / Dosen)

1. **Registrasi & Masuk**: Daftar melalui `/auth/register` menggunakan email institusi dan verifikasi email, lalu masuk di `/auth/login`.
2. **Mengisi Asesmen**:
   - Buka **Dashboard** (`/participant/dashboard`) untuk melihat kuota asesmen pada periode akademik aktif.
   - Mulai asesmen, setujui *consent* pemrosesan data, lalu jawab kuesioner DASS-21 dan WEMWBS. Progres tersimpan otomatis dan dapat dilanjutkan kapan saja sebelum dikirim.
   - Klik **Kirim & lihat hasil** untuk melihat skor resmi berbasis web (`/participant/assessment/[sessionId]/results`) dan riwayat di `/participant/history`.
3. **Booking & Konsultasi Psikolog**:
   - Telusuri psikolog dan jadwal tersedia di `/participant/psychologists`.
   - Buat janji temu dan kelola persetujuan (*consent*) berbagi hasil asesmen ke psikolog di `/participant/appointments`.
   - Lakukan *check-in* saat jadwal tiba dan gunakan *live chat* konsultasi hingga sesi selesai.
4. **Integrasi Chatbot**: Fitur berbagi hasil asesmen ke chatbot saat ini **ditunda / belum diaktifkan** dan tidak memengaruhi penggunaan website.

---

## 2. Psychologist (Psikolog)

1. **Masuk & Profil**: Masuk melalui `/auth/login` untuk diarahkan ke `/psychologist/dashboard`. Lengkapi profil dan atur jadwal ketersediaan.
2. **Manajemen Janji Temu & Konsultasi**:
   - Pantau daftar janji temu peserta yang masuk.
   - Akses hasil asesmen peserta hanya tersedia apabila peserta telah memberikan *consent* aktif untuk janji temu tersebut.
   - Lakukan *check-in*, mulai sesi konsultasi, berkomunikasi melalui *live chat*, dan selesaikan sesi. Akses hasil asesmen otomatis berakhir setelah *consent* dicabut atau kedaluwarsa.

---

## 3. Super Admin

1. **Masuk & Monitoring**: Masuk melalui `/auth/login` untuk diarahkan ke `/admin/dashboard`.
2. **Fungsi Administratif**:
   - Memantau statistik operasional, log audit, dan daftar janji temu/konsultasi (tanpa akses ke skor atau jawaban klinis individu).
   - Mengelola akun pengguna dan psikolog (aktivasi/deaktivasi).
   - Mengelola periode akademik dan kuota asesmen.

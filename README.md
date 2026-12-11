# NSolve API

Backend API untuk portal siswa dan guru NSolve-Tech. PostgreSQL adalah database utama; API tidak lagi menjalankan SQLite.

## Prasyarat

- Node.js 22.5 atau lebih baru
- PostgreSQL 15 atau lebih baru untuk development lokal

## Menjalankan secara lokal

1. Buat database PostgreSQL lokal:

   ```sql
   CREATE USER nsolve WITH PASSWORD 'ganti-password-lokal';
   CREATE DATABASE nsolve OWNER nsolve;
   ```

   Jalankan perintah tersebut melalui `psql` atau SQL client seperti DBeaver.

2. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD`, dan `JWT_SECRET`. Secret JWT harus sekurangnya 32 byte. Untuk PostgreSQL lokal, gunakan `DATABASE_SSL=false`.

3. Instal dependensi, buat tabel, dan muat data development:

   ```bash
   npm install
   npm run migrate
   npm run seed
   ```

4. Jalankan API:

   ```bash
   npm run dev
   ```

   Health check tersedia di `http://localhost:3001/health`, dengan respons:

   ```json
   { "status": "ok", "database": "postgres" }
   ```

Frontend siswa/guru dan panel admin menggunakan API yang sama. Pastikan `VITE_API_URL` pada kedua frontend menunjuk ke origin API, misalnya `http://localhost:3001`. Default development CORS mengizinkan `http://localhost:5173` dan `http://localhost:5174`; daftarkan origin deployment kedua aplikasi melalui `FRONTEND_ORIGINS` pada production.

Panel admin terpisah berada di direktori `../NSolve-admin-fe`. Untuk menjalankannya:

```bash
npm install --prefix ../NSolve-admin-fe
npm run dev --prefix ../NSolve-admin-fe
```

Panel admin tersedia pada `http://localhost:5174` dan hanya dapat diakses akun dengan role Admin.

## PostgreSQL ter-host

Railway dan Supabase dapat dikonfigurasi dengan `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD`, dan `DATABASE_SSL=true`. Alternatifnya, isi `DATABASE_URL` dengan connection string PostgreSQL dan set `DATABASE_SSL=true` bila penyedia mewajibkan TLS. Untuk Neon, gunakan `DATABASE_URL` (koneksi pooled) saat API berjalan dan `DATABASE_URL_UNPOOLED` (koneksi langsung) untuk migrasi. `npm run migrate` otomatis memilih `DATABASE_URL_UNPOOLED` bila tersedia. Jangan commit file `.env` atau kredensial database.

Terapkan migrasi sebelum merilis versi API baru:

```bash
npm run migrate
```

Jalankan `npm run seed` hanya untuk mengisi skenario development. Seed demo tidak boleh diaktifkan pada production (`SEED_DEMO_DATA=false`).

## Deploy ke Vercel

Vercel dapat menjalankan Express API dari `index.js` sebagai satu Vercel Function. Hubungkan repo API, gunakan root directory repo, dan biarkan framework terdeteksi otomatis. API memerlukan `NODE_ENV=production`, `SEED_DEMO_DATA=false`, `DATABASE_URL`, `DATABASE_SSL=true` bila koneksi memerlukannya, `JWT_SECRET` minimal 32 byte, `COOKIE_SECURE=true`, dan `FRONTEND_ORIGINS` berisi origin frontend tanpa trailing slash. Gunakan `COOKIE_SAME_SITE=None` untuk frontend lintas-site. `DATABASE_URL_UNPOOLED` hanya diperlukan untuk migrasi Neon.

`SUPER_ADMIN_EMAIL` dapat disetel secara eksplisit ke `nsaayasmrjk@gmail.com`; jika tidak disetel, alamat Super Admin tersebut tetap digunakan. Email bukan syarat startup API: `RESEND_API_KEY`, `EMAIL_FROM`, dan `PUBLIC_APP_URL` opsional. Notifikasi email aktif hanya jika ketiganya tersedia dan valid; jika belum lengkap, fungsi API tetap berjalan dan notifikasi dilewati dengan catatan log. `SCHOOL_APPLICATION_NOTIFY_EMAIL` opsional dan secara default menggunakan `SUPER_ADMIN_EMAIL`. Vercel otomatis memakai satu trusted proxy hop (`trust proxy = 1`); jangan set `TRUST_PROXY=true`. Jika perlu override, gunakan `TRUST_PROXY=1`. Gunakan koneksi pooled Neon untuk `DATABASE_URL`, koneksi langsung untuk `DATABASE_URL_UNPOOLED`, dan jalankan `npm run migrate` secara manual sebelum deploy schema baru.

Migration 023 menambahkan role Super Admin, metadata sekolah, kelas aktif, pengajuan sekolah, dan undangan Admin Sekolah. Pengajuan sekolah dan aktivasi Admin Sekolah mengirim email hanya ketika konfigurasi Resend lengkap. Tanpa konfigurasi email, API tetap berjalan, tetapi notifikasi dan tautan aktivasi tidak akan dikirim. Jangan jalankan migrasi terhadap database production tanpa persetujuan operasional.

## Memindahkan data SQLite lama

1. Cadangkan file SQLite lama dan konfigurasi koneksi PostgreSQL pada `.env`.
2. Terapkan schema PostgreSQL terlebih dahulu dengan `npm run migrate`.
3. Impor data menggunakan Node.js 22.5+:

   ```bash
   npm run migrate:sqlite -- /path/ke/nsolve.sqlite
   ```

   Tanpa argumen, script mencoba `server/data/student.sqlite`; atau gunakan variabel `SQLITE_SOURCE`. Script hanya membaca SQLite dan mengimpor tabel akun, sesi, ujian, jawaban, hasil, serta tabel workflow guru yang tersedia. Periksa jumlah baris hasil dan hasil login setelah impor sebelum mengarsipkan database lama.

## Multi-tenant and class access

Schema mencakup `schools`, `teachers`, `students`, `classes`, dan `subjects`. Siswa harus memilih sekolah dan kelas saat mendaftar; keanggotaan kelas tersebut menentukan ujian yang muncul pada dashboard. Administrator sekolah menetapkan kelas ajar melalui `teacher_classes`, dan guru hanya dapat memilih kelas yang ditugaskan saat membuat ujian. Data ujian, hasil, keanggotaan, dan log aktivitas dibatasi ke tenant sekolah.

Pemantauan menutup atau meninggalkan halaman ujian, perpindahan tab, dan fokus jendela bersifat best-effort karena browser dan sistem operasi tidak menyediakan deteksi menyeluruh untuk perpindahan aplikasi. Aktivitas internal halaman ujian tidak dihitung sebagai pelanggaran. Aktivitas yang berhasil dilaporkan tampil pada panel pengawasan admin.

## API dan pengujian

Daftar endpoint dan payload tersedia pada [docs/API.md](./docs/API.md). Tes integrasi menggunakan PostgreSQL embedded khusus test:

```bash
npm test
```

Untuk provisioning akun Guru Emma pada database yang telah dimigrasikan:

```bash
npm run create-teacher
```

CLI meminta email dan password melalui terminal interaktif; password tidak dicetak.

Untuk membuat akun Admin Platform NSolve yang dapat mengelola semua sekolah, jalankan:

```bash
npm run create-admin
```

CLI meminta nama, email, ID akun, dan password melalui terminal interaktif; password tidak dicetak. ID default adalah `jk-23.11.2026-15.16`. Admin Platform dapat memilih sekolah dari dashboard Admin.

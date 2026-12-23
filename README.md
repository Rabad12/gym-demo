# Gym Demo (Apex Gym / KINETIC)

Aplikasi manajemen gym: membership online, absensi QR dinamis (token berlaku 60 detik), booking Personal Trainer, dan pembayaran lewat Midtrans.

**Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Prisma 6 · PostgreSQL (Supabase) · Supabase Auth · Midtrans

---

## Prasyarat

- **Node.js 20.9 atau lebih baru** (dikembangkan dengan Node 24)
- **npm** (ikut terpasang bersama Node.js)
- **Akun Supabase** dengan project PostgreSQL aktif
- *(Opsional)* Akun **Midtrans Sandbox** untuk menguji pembayaran

---

## Instalasi

### 1. Clone repository

```bash
git clone <url-repository> gym-demo
cd gym-demo
```

### 2. Pasang dependency

```bash
npm install
```

Perintah ini juga menjalankan `prisma generate` lewat langkah build, dan akan dijalankan ulang otomatis saat `npm run build`.

### 3. Siapkan file environment

Salin template lalu isi nilainya dengan milik Anda sendiri:

```bash
cp .env.example .env        # macOS / Linux / Git Bash
copy .env.example .env      # Windows CMD / PowerShell
```

Variabel yang dibutuhkan:

| Variabel | Keterangan |
| --- | --- |
| `DATABASE_URL` | Connection string pooler Supabase (port `6543`, tambahkan `?pgbouncer=true`) |
| `DIRECT_URL` | Connection string langsung/session pooler (port `5432`), dipakai untuk migrasi |
| `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase (`https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key Supabase. **Rahasia**, jangan dibagikan ke sisi browser |
| `QR_JWT_SECRET` | Secret untuk menandatangani token QR. Minimal **32 karakter** |
| `MIDTRANS_SERVER_KEY` | Server key Midtrans (gunakan key Sandbox untuk development) |
| `MIDTRANS_IS_PRODUCTION` | `false` untuk Sandbox, `true` untuk production |
| `NEXT_PUBLIC_PAYMENT_SIMULATION` | `true` memunculkan tombol "Simulasi Lunas" di `npm run dev`. Hanya untuk database dev yang terpisah |
| `CRON_SECRET` | Secret untuk endpoint cron `/api/cron/expire` |
| `NEXT_PUBLIC_APP_URL` | Base URL aplikasi, misalnya `http://localhost:3000` |

> **Penting:** file `.env.example` di repository ini berisi nilai contoh yang terlihat seperti kredensial sungguhan. Ganti semua nilainya dengan milik Anda, dan jangan pernah commit file `.env`.

#### Pengaturan Supabase

Kerjakan sebelum merilis, karena daftar akun dan login admin bergantung pada ini:

1. **Authentication → SMTP Settings:** pasang SMTP sendiri. Email bawaan Supabase hanya terkirim ke anggota tim project dan dibatasi 2 email per jam.
2. **Authentication → URL Configuration:** isi Site URL dengan alamat aplikasi, lalu tambahkan `<alamat aplikasi>/auth/confirm**` ke Redirect URLs.
3. **Authentication → Email Templates:** ganti link di dua template ini, supaya link juga jalan kalau dibuka di perangkat lain.
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
4. **Authentication → Providers → Email:** nyalakan **Confirm email**. "Allow new users to sign up" juga harus menyala.
5. **Authentication → Multi-Factor:** pastikan TOTP menyala. Admin diminta memasang authenticator saat login pertama. Kalau HP-nya hilang, hapus faktor MFA akun itu di Authentication → Users.

### 4. Siapkan database

Jalankan migrasi untuk membuat tabel di database:

```bash
npm run db:deploy      # production / database baru: terapkan migrasi yang sudah ada
# atau
npm run db:migrate     # development: buat & terapkan migrasi baru jika schema berubah
```

Isi data awal (landing page, paket membership, akun contoh):

```bash
npm run db:seed
```

> Script seed memakai `npx tsx`. `tsx` belum tercantum di `devDependencies`, jadi `npx` akan mengunduhnya saat pertama dijalankan. Untuk memasangnya secara permanen: `npm install -D tsx`.

### 5. Jalankan aplikasi

```bash
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000).

---

## Script npm

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server development |
| `npm run build` | `prisma generate` lalu `next build` |
| `npm run start` | Menjalankan hasil build (`next start`) |
| `npm run lint` | Menjalankan ESLint |
| `npm run typecheck` | Pengecekan tipe TypeScript (`tsc --noEmit`) |
| `npm test` | Menjalankan test dengan Vitest |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Buat & terapkan migrasi (development) |
| `npm run db:deploy` | Terapkan migrasi yang ada (production) |
| `npm run db:seed` | Isi data awal dari `prisma/seed.ts` |

---

## Deploy

- `vercel.json` sudah mengatur region `hnd1` dan cron harian `/api/cron/expire` (pukul 17:00 UTC).
- Set seluruh variabel di `.env` pada dashboard Vercel, termasuk `CRON_SECRET`.
- Untuk migrasi di production gunakan `npm run db:deploy`, bukan `db:migrate`.

---

## Troubleshooting

**`'next' is not recognized as an internal or external command`**
Dependency belum terpasang. Jalankan `npm install`.

**`@prisma/client did not initialize yet. Please run "prisma generate"`**
Jalankan `npm run db:generate`, lalu restart `npm run dev`. Jika error masih muncul, hapus folder `.next` sebelum menjalankan ulang.

**`Environment variable ... belum dikonfigurasi`**
Ada variabel di `.env` yang kosong atau belum ada. Periksa tabel variabel di atas.

**`QR_JWT_SECRET wajib dikonfigurasi minimal 32 karakter`**
Secret terlalu pendek. Gunakan string acak minimal 32 karakter.

---

## Struktur folder singkat

```
src/app/            Route (App Router) dan API route handler
src/components/     Komponen UI (admin, dashboard, ui)
src/lib/            Helper: Prisma, Supabase, pembayaran, QR, env
prisma/             schema.prisma, migrasi, dan seed.ts
docs/               PRD, rencana, dan contoh tampilan
```

# Product Requirements Document (PRD): Aplikasi Web Manajemen Gym

**Versi:** 1.0  
**Referensi Arsitektur Awal:** [plangymdemo.md](file:///D:/CODING/gym-demo/docs/plangymdemo.md)  
**Status:** Draft Siap Implementasi (Mengadopsi Arsitektur Opsi 2 — *Hardened Production Schema*)

---

## 1. Ringkasan Produk & Tujuan

Aplikasi web terpadu untuk operasional gym modern yang menggabungkan:

1. **Landing Page Publik & CMS Ringan** untuk menarik calon member (SEO-friendly).
2. **Manajemen Membership & Pembayaran Otomatis** (QRIS, Virtual Account, E-Wallet).
3. **Absensi QR Code Dinamis** di pintu masuk/resepsionis untuk mencegah penyalahgunaan *screenshot* QR.
4. **Booking Personal Trainer** dengan penjadwalan bebas bentrok (*anti double-booking*).

### Tujuan Bisnis & Produk

- Mengurangi antrean dan pencatatan manual di meja resepsionis melalui check-in QR real-time.
- Mengotomatisasi penjualan dan perpanjangan membership serta sesi trainer 24/7 lewat integrasi payment gateway.
- Memberikan visibilitas penuh kepada admin terhadap okupansi gym, pendapatan, dan status aktif member.

---

## 2. Target Pengguna & Hak Akses (RBAC)


| Role               | Deskripsi                                | Hak Akses Utama                                                                                                                                    |
| :------------------ | :---------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GUEST (Publik)** | Pengunjung website yang belum login      | Melihat landing page, katalog paket membership, profil trainer, dan halaman daftar/masuk.                                                          |
| **MEMBER**         | Pelanggan terdaftar / anggota gym        | Membeli/memperpanjang membership, melihat QR absensi dinamis, booking & membayar sesi trainer, melihat riwayat transaksi dan kehadiran.            |
| **TRAINER**        | Instruktur / Personal Trainer            | Mengelola profil keahlian, mengatur jadwal rutin & blokir waktu cuti (`TrainerTimeOff`), melihat daftar booking & menyelesaikan sesi.              |
| **ADMIN**          | Pengelola operasional & staf resepsionis | Mengelola seluruh paket, user, trainer, konten landing page, memantau pembayaran, dan menjalankan mode pemindai QR (*kiosk/receptionist scanner*). |


---

## 3. Keputusan Arsitektur & Stack Teknis

Dokumen ini mengunci keputusan arsitektur dari hasil review [plangymdemo.md](file:///D:/CODING/gym-demo/docs/plangymdemo.md) (Opsi 2):


| Lapisan                    | Pilihan Final                                      | Catatan Implementasi                                                                                                                                |
| :-------------------------- | :-------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework**              | Next.js (App Router) + TypeScript                  | SSR/SSG untuk landing page; Route Handlers / Server Actions untuk API & webhook.                                                                    |
| **UI & Styling**           | Tailwind CSS + shadcn/ui                           | Responsif untuk desktop (admin/kiosk) dan mobile (member QR & booking).                                                                             |
| **Autentikasi**            | **Supabase Auth**                                  | Sumber kebenaran tunggal autentikasi. Tabel `public.users` menyimpan `id` (UUID sama dengan `auth.users.id`) dan `role`, **tanpa** `password_hash`. |
| **Database & ORM**         | Supabase PostgreSQL + **Prisma ORM**               | Konfigurasi `DATABASE_URL` (pooler) dan `DIRECT_URL` (migrasi). Akses Prisma berjalan di server (*trusted backend*).                                |
| **Object Storage**         | **Supabase Storage**                               | Menyimpan aset gambar (`LandingContent.imageUrl`, `TrainerProfile.photoUrl`).                                                                       |
| **Payment Gateway**        | **Midtrans** (default) / *adapter* siap **Xendit** | Mendukung QRIS, VA, E-Wallet dengan verifikasi signature webhook dan pemrosesan idempoten.                                                          |
| **Hosting & Cron**         | **Vercel** + Vercel Cron                           | Cron harian untuk menandai `EXPIRED` pada membership dan pembersihan hold booking kedaluwarsa.                                                      |
| **Zona Waktu Operasional** | `Asia/Jakarta` (WIB / UTC+7)                       | Diterapkan konsisten saat mengonversi jadwal trainer (`HH:mm`) ke timestamp `Timestamptz`.                                                          |


---

## 4. Ruang Lingkup & Kebutuhan Fungsional (Functional Requirements)

### Epic 1: Landing Page Dinamis & Katalog Publik

- **FR-1.1**: Halaman publik (`/`) menampilkan bagian konten dinamis dari `LandingContent` (`hero_banner`, `promo_banner`, `facilities`, dll.) yang berstatus `isPublished = true`.
- **FR-1.2**: Menampilkan daftar `MembershipPlan` yang `isActive = true` beserta harga, durasi hari, dan deskripsi.
- **FR-1.3**: Menampilkan daftar `TrainerProfile` yang `isAvailable = true` beserta foto, spesialisasi, bio, dan tarif per sesi.
- **FR-1.4**: Admin dapat mengubah teks, mengunggah gambar ke Supabase Storage, dan mengatur status terbit (`isPublished`) konten landing page tanpa deploy ulang.

### Epic 2: Autentikasi & Manajemen Pengguna

- **FR-2.1**: Registrasi dan login pengguna menggunakan Supabase Auth (email + password; opsional OAuth di fase lanjutan).
- **FR-2.2**: Saat user baru mendaftar di Supabase Auth, backend/trigger memastikan baris terkait dibuat di `public.users` dengan role default `MEMBER`.
- **FR-2.3**: User dapat memperbarui `fullName` dan `phoneNumber`. Perubahan `role` hanya dapat dilakukan oleh `ADMIN`.
- **FR-2.4**: Penghapusan akun user menggunakan *soft delete* (`deletedAt`) agar riwayat transaksi `Payment`, `Attendance`, dan `TrainerBooking` tidak hilang.

### Epic 3: Manajemen Paket & Langganan Membership

- **FR-3.1**: Admin dapat membuat, mengubah harga/durasi, dan menonaktifkan (`isActive = false`) paket di `MembershipPlan` tanpa memengaruhi langganan member yang sudah berjalan.
- **FR-3.2**: Member dapat memilih paket dan memulai checkout. Sistem membuat record `UserMembership` berstatus `PENDING` dan `Payment` berstatus `UNPAID`.
- **FR-3.3**: Saat pembayaran lunas (`PAID`), membership berubah menjadi `ACTIVE`:
  - Jika member **tidak** punya membership `ACTIVE` yang masih berlaku: `startDate = now()`, `endDate = now() + durationDays`.
  - Jika member **sudah** punya membership `ACTIVE` (`existing.endDate > now()`): terapkan *stacking* (`startDate = existing.endDate`, `endDate = existing.endDate + durationDays`).
- **FR-3.4**: Penentuan keaktifan membership pada seluruh fitur (termasuk absensi) wajib memeriksa `status == ACTIVE && startDate <= now() && endDate >= now()` secara *real-time*, tidak hanya bergantung pada Cron Job harian.
- **FR-3.5**: Cron Job harian mengubah `UserMembership` dengan `status = ACTIVE` dan `endDate < now()` menjadi `EXPIRED`.

### Epic 4: Pembayaran & Webhook Idempoten

- **FR-4.1**: Satu `UserMembership` atau `TrainerBooking` dapat memiliki **lebih dari satu** percobaan `Payment` (relasi `1:N` dari entitas transaksi ke `Payment`) sehingga jika pembayaran pertama `FAILED` atau `EXPIRED`, user bisa membuat transaksi pembayaran baru tanpa error duplikat.
- **FR-4.2**: Setiap pembuatan pembayaran menghasilkan `orderId` / `idempotencyKey` unik sebelum memanggil API Midtrans/Xendit.
- **FR-4.3**: Webhook tidak memercayai isi notifikasi: status diambil ulang dari API status Midtrans (`GET /v2/{order_id}/status`, autentikasi server key). Order yang tidak dikenal Midtrans ditolak (`404`). (Xendit: *callback token*.)
- **FR-4.4**: Pemrosesan webhook bersifat **idempoten** di dalam `prisma.$transaction`:
  - Jika `Payment.status` sudah `PAID`, webhook ulang diabaikan dengan aman (`200 OK`).
  - Jika `PAID`, simpan `paidAt`, `paymentMethod`, `rawPayload`, lalu aktifkan `UserMembership` atau konfirmasi `TrainerBooking` dalam transaksi atomik yang sama.
  - Jika `FAILED` / `EXPIRED`, perbarui status `Payment`; untuk `TrainerBooking` yang masih `PENDING_PAYMENT`, lepaskan slot (`CANCELLED`).
- **FR-4.5**: Membership bisa dibayar **tunai di tempat**. Member mengajukan (berlaku 15 menit), admin menekan "Terima tunai" setelah memegang uangnya, dan aktivasi lewat proses yang sama dengan pembayaran online. Tunai dan online tidak bisa terbuka bersamaan untuk satu membership.
- **FR-4.6**: Pembayaran online membuka popup Midtrans Snap di dashboard. Tanpa client key atau kalau popup gagal dimuat, member diarahkan ke halaman Midtrans. Status lunas selalu dari server, bukan dari popup.

### Epic 5: Absensi QR Code Dinamis

- **FR-5.1**: Halaman profil member menghasilkan QR code berisi JWT bertanda tangan server (`HS256`/`EdDSA`) dengan payload `{ sub: userId, jti: uuid, iat, exp }` berdurasi **60 detik** (tidak menggunakan kolom statis `qrToken` di database). UI member otomatis me-refresh token sebelum kedaluwarsa.
- **FR-5.2**: Halaman scanner Admin/Resepsionis (`/admin/check-in`) menggunakan kamera browser untuk memindai QR code member.
- **FR-5.3**: Server memvalidasi signature & masa berlaku JWT, memeriksa `jti` belum pernah dipakai dalam jendela 60 detik (cache/Redis atau tabel/in-memory store terkurasi) untuk mencegah *replay attack*, lalu memeriksa membership aktif member.
- **FR-5.4**: Setiap pemindaian valid tercatat di `Attendance`:
  - Jika punya membership aktif: `status = GRANTED`, `membershipId` terisi, `checkInTime = now()`.
  - Jika tidak ada membership aktif / sudah lewat `endDate`: `status = DENIED` dan `denialReason` terisi (misal `MEMBERSHIP_EXPIRED`, `NO_ACTIVE_MEMBERSHIP`).
  - Token QR kadaluarsa/tidak valid mengembalikan respons error UI yang jelas tanpa membuat baris `GRANTED`.
- **FR-5.5**: Resepsionis atau sistem dapat mencatat `checkOutTime` pada record `Attendance` hari berjalan saat member keluar.

### Epic 6: Manajemen & Booking Personal Trainer

- **FR-6.1**: Admin dapat menunjuk user menjadi `TRAINER` dan membuat/mengedit `TrainerProfile` (`specialization`, `bio`, `hourlyRate`, `photoUrl`, `isAvailable`). Saat menambah trainer baru, admin wajib mengisi minimal satu shift mingguan.
- **FR-6.2**: Admin mengatur jadwal operasional mingguan (`TrainerSchedule`: `dayOfWeek`, `startTime`, `endTime` dalam zona waktu gym) dan pengecualian libur/cuti (`TrainerTimeOff`: rentang `startAt`–`endAt`, `reason`).
- **FR-6.3**: Saat member memilih trainer dan tanggal, sistem menghitung slot tersedia berdasarkan `TrainerSchedule`, dikurangi `TrainerTimeOff` dan `TrainerBooking` aktif (`PENDING_PAYMENT` yang belum kedaluwarsa + `CONFIRMED`). Hanya slot yang mulai minimal 3 jam lagi dan paling jauh 14 hari (tanggal WIB) yang bisa dipesan.
- **FR-6.4**: Saat member membuat booking:
  - Sistem memvalidasi `sessionStart < sessionEnd`, durasi sesuai aturan sesi (misal kelipatan 60 menit), berada dalam jam kerja trainer, dan member bukan trainer itu sendiri.
  - Booking dibuat dengan status `PENDING_PAYMENT` dan `holdExpiresAt = now() + 15 menit`.
  - Database menegakkan **PostgreSQL Exclusion Constraint** (`btree_gist`) pada `(trainer_id WITH =, tstzrange(session_start, session_end) WITH &&)` untuk baris berstatus `PENDING_PAYMENT` atau `CONFIRMED`, sehingga dua booking paralel tidak mungkin mengambil slot yang sama.
- **FR-6.5**: Cron/background check atau validasi saat query membebaskan booking `PENDING_PAYMENT` yang melewati `holdExpiresAt` menjadi `CANCELLED`.
- **FR-6.6**: Trainer atau Admin dapat menandai booking `CONFIRMED` menjadi `COMPLETED` setelah sesi selesai.
- **FR-6.7 — Pembatalan sesi lunas**:
  - Member, minimal 12 jam sebelum sesi: refund 100%. Kurang dari 12 jam: tanpa refund. Setelah sesi mulai: tidak bisa batal.
  - Trainer, sebelum sesi mulai: wajib mengisi `cancelReason` (terlihat oleh member), member selalu mendapat refund 100%. Admin mengikuti aturan yang sama dan tetap bisa membatalkan setelah sesi mulai.
  - Refund menandai `Payment` sebagai `REFUND_NEEDED`. Admin mengembalikan uang secara manual, lalu menandainya `REFUNDED`.

### Epic 7: Dashboard Operasional

- **FR-7.1 — Member Dashboard**: Status & sisa hari membership, tombol perpanjang/beli paket, QR Code dinamis 60 detik, jadwal sesi trainer mendatang, dan riwayat pembayaran/absensi.
- **FR-7.2 — Trainer Dashboard**: Daftar sesi `CONFIRMED` hari ini/minggu ini, tombol tandai `COMPLETED`, pembatalan dengan alasan, jadwal mingguan & tanggal libur (hanya baca). Nama halaman: **Booking Trainer**.
- **FR-7.3 — Admin Dashboard**: Ringkasan metrik (member aktif, check-in hari ini, pendapatan bulan berjalan, booking hari ini), manajemen user/paket/trainer/konten, daftar log pembayaran & absensi, serta akses cepat ke Scanner QR.

---

## 5. Kebutuhan Non-Fungsional (Non-Functional Requirements)

1. **Keamanan**:
   - Semua Route Handler / Server Action memeriksa sesi Supabase Auth dan `role` di sisi server sebelum mengakses Prisma.
   - Rahasia JWT QR (`QR_JWT_SECRET`) dan kunci payment gateway hanya tersimpan di *environment variables* server.
   - Validasi input semua API menggunakan `zod`.
2. **Integritas Data & Konkurensi**:
   - Nol *double-booking* di bawah request paralel (dijamin oleh `EXCLUDE USING gist` PostgreSQL, bukan sekadar pengecekan aplikasi).
   - Tidak ada `onDelete: Cascade` ke tabel `Payment`, `Attendance`, atau `TrainerBooking` dari `User`.
3. **Performa & Ketersediaan**:
   - Landing page memanfaatkan SSR/ISR Next.js agar LCP cepat dan ramah SEO.
   - Validasi QR check-in merespons dalam < 500 ms pada kondisi jaringan normal.
4. **Observabilitas**:
   - Webhook payment menyimpan payload mentah (`rawPayload` JSONB) dan mencatat error terstruktur untuk memudahkan rekonsiliasi jika terjadi selisih transaksi.

---

## 6. Pembaruan Skema Database (Delta dari `plangymdemo.md`)

Dibandingkan skema awal pada [plangymdemo.md](file:///D:/CODING/gym-demo/docs/plangymdemo.md), implementasi akhir wajib menerapkan perubahan berikut:

1. **`datasource db`**: Tambahkan `directUrl = env("DIRECT_URL")`.
2. **`User`**:
   - Hapus `passwordHash` dan `qrToken`.
   - Tambahkan `deletedAt DateTime? @map("deleted_at") @db.Timestamptz`.
   - Ubah relasi `payments`, `attendances`, `trainerBookings` agar tidak melakukan `Cascade` delete dari `User`.
3. **`UserMembership` & `TrainerBooking`**:
   - Hapus kolom `paymentId @unique` dari kedua tabel ini.
   - Tambahkan `holdExpiresAt DateTime? @map("hold_expires_at") @db.Timestamptz` pada `TrainerBooking`.
   - Tambahkan `snapshotHourlyRate Decimal? @db.Decimal(12, 2)` pada `TrainerBooking` dan `snapshotPrice` atau gunakan `Payment.amount` sebagai catatan harga saat transaksi.
4. **`Payment`**:
   - Ganti pendekatan polimorfik tanpa FK menjadi relasi eksplisit opsional: `userMembershipId String? @db.Uuid` + `trainerBookingId String? @db.Uuid` (dengan constraint check SQL bahwa tepat satu yang terisi), disertai `orderId String @unique`, `idempotencyKey String @unique`, `expiresAt DateTime?`, dan `rawPayload Json?`.
5. **`Attendance`**:
   - Tambahkan `denialReason String? @map("denial_reason")` dan `scannedById String? @map("scanned_by_id") @db.Uuid`.
6. **Model Baru `TrainerTimeOff`**:
   - `id`, `trainerId`, `startAt` (`Timestamptz`), `endAt` (`Timestamptz`), `reason`.
7. **Migrasi SQL Kustom**:
   - Aktifkan ekstensi `btree_gist` dan tambahkan constraint `EXCLUDE USING gist` pada `trainer_bookings` untuk `status IN ('PENDING_PAYMENT', 'CONFIRMED')`.

---

## 7. Alur Pengguna Utama (User Flows)

### A. Alur Pembayaran Membership / Booking Trainer

1. Member memilih paket membership atau slot jadwal trainer -&gt; klik **Bayar**.
2. Server membuat record bisnis (`PENDING` / `PENDING_PAYMENT`) dan record `Payment` (`UNPAID`) + `orderId` unik -&gt; memanggil API Midtrans untuk membuat transaksi/Snap token.
3. Member membayar via QRIS / VA / E-Wallet.
4. Midtrans mengirim webhook ke `/api/webhooks/midtrans`.
5. Server mengambil status asli dari API Midtrans -&gt; dalam transaksi Prisma memverifikasi idempotensi -&gt; mengubah `Payment` ke `PAID` -&gt; mengaktifkan `UserMembership` atau mengonfirmasi `TrainerBooking`.

### B. Alur Absensi QR Dinamis

1. Member membuka menu **Kartu QR** di HP -&gt; backend menghasilkan JWT berlaku 60 detik -&gt; UI merender QR Code & hitung mundur auto-refresh.
2. Member mengarahkan QR ke kamera tablet/laptop di meja resepsionis (`/admin/check-in`).
3. Scanner mengirim token JWT ke `POST /api/attendances/check-in`.
4. Server memverifikasi signature JWT, masa berlaku `exp`, keunikan `jti` (anti-replay), dan membership aktif (`ACTIVE` & `startDate <= now() <= endDate`).
5. Server mencatat `Attendance` (`GRANTED` atau `DENIED` + `denialReason`) dan menampilkan umpan balik visual hijau/merah instan di layar scanner.

---

## 8. Rencana Implementasi Bertahap (Milestones)


| Fase                                    | Fokus Pekerjaan                                                                                                  | Hasil Terukur                                                                 |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| **Fase 1: Fondasi & Skema**             | Setup Next.js, Tailwind + shadcn/ui, Supabase Auth/Storage, Prisma schema (Opsi 2), migrasi awal + `btree_gist`. | Aplikasi jalan lokal, tabel terbuat di Supabase, login/register berfungsi.    |
| **Fase 2: Landing Page & Admin Master** | Halaman publik SSR, CRUD `LandingContent`, `MembershipPlan`, dan `TrainerProfile` + upload gambar.               | Landing page tampil dinamis dari DB; admin bisa ubah konten & paket.          |
| **Fase 3: Pembayaran & Membership**     | Integrasi Midtrans, endpoint checkout, webhook idempoten, logika *stacking* membership, cron kedaluwarsa.        | Transaksi sandbox Midtrans mengubah status `PENDING` -&gt; `ACTIVE` otomatis. |
| **Fase 4: Absensi QR Dinamis**          | Generator QR JWT 60 detik + halaman scanner resepsionis + log `Attendance` (`GRANTED`/`DENIED`).                 | Check-in berhasil untuk member aktif, ditolak untuk expired/token replay.     |
| **Fase 5: Booking Trainer**             | Pengaturan jadwal + `TrainerTimeOff`, kalkulasi slot WIB, hold 15 menit, uji konkurensi anti double-booking.     | Simulasi 2 request paralel di slot sama hanya meloloskan 1 booking.           |
| **Fase 6: Polish & Deploy**             | Pengujian end-to-end, dashboard analitik ringkas, setup Vercel Cron & environment produksi.                      | Aplikasi live di Vercel dengan seluruh alur terverifikasi.                    |


---

## 9. Kriteria Penerimaan (Acceptance Criteria)

- [x] **Autentikasi**: User bisa register/login via Supabase Auth dan otomatis tersinkron ke `public.users` tanpa menyimpan `passwordHash` di Prisma.
- [x] **Landing Page**: Seluruh data paket, trainer, dan banner promo di `/` berasal dari database dan dapat diubah oleh Admin.
- [x] **Pembayaran & Retry**: Status webhook Midtrans diverifikasi ulang ke API Midtrans, aman terhadap pengiriman ganda (*idempotent*), dan user dapat melakukan percobaan bayar ulang jika transaksi sebelumnya gagal/kedaluwarsa.
- [x] **Absensi QR**: Screenshot QR berusia > 60 detik atau QR yang sudah dipakai ulang ditolak; check-in memvalidasi `endDate >= now()` secara *real-time*.
- [x] **Booking Anti-Bentrok**: Dua request paralel pada trainer dan jam yang sama tidak pernah menghasilkan dua booking aktif/pending di database.
- [x] **Audit Keuangan**: Penghapusan (soft-delete) akun user tidak menghapus catatan `Payment` historis.
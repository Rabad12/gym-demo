# Arsitektur Sistem & Skema Database Aplikasi Web Gym

Dokumentasi ini mencakup rekomendasi *tech stack*, rincian struktur tabel relasional, serta implementasi skema **Prisma ORM** untuk aplikasi web manajemen gym dengan fitur **Landing Page**, **Absensi QR**, **Membership**, dan **Booking Trainer**.

---

## 1. Rekomendasi Tech Stack

| Lapisan | Teknologi | Alasan Pemilihan |
| :--- | :--- | :--- |
| **Frontend & Backend** | **Next.js (App Router) + TypeScript** | Mendukung SEO maksimal untuk *landing page* (SSG/SSR) sekaligus menangani API backend dalam satu proyek. |
| **Styling & UI** | **Tailwind CSS + shadcn/ui** | Mempercepat pembangunan komponen antarmuka modern (kalender booking, tabel data, dashboard). |
| **Database & Auth** | **Supabase (PostgreSQL)** | Database relasional yang kuat untuk transaksi dan jadwal, dilengkapi fitur autentikasi bawaan. |
| **ORM** | **Prisma ORM** | Menyediakan *type-safety* penuh antara skema database dan kode TypeScript. |
| **Payment Gateway** | **Midtrans / Xendit** | Mendukung metode pembayaran lokal (QRIS, Virtual Account, E-Wallet) beserta *webhook* otomatis. |
| **Hosting** | **Vercel** | Deployment otomatis dari GitHub dengan dukungan *Edge Network* dan *Cron Jobs*. |

---

## 2. Rancangan Tabel & Relasi Database

### A. Manajemen Pengguna (`users`)
Menyimpan data akun seluruh pengguna dengan pembedaan hak akses (`role`).
* `id`: UUID (Primary Key)
* `full_name`: Nama lengkap pengguna
* `email`: Alamat email (Unique)
* `phone_number`: Nomor telepon / WhatsApp
* `password_hash`: Kata sandi terenkripsi
* `role`: `MEMBER` | `TRAINER` | `ADMIN`
* `qr_token`: Token unik untuk identifikasi QR absensi
* `created_at` & `updated_at`: Timestamp

### B. Paket & Langganan Membership
Memisahkan master katalog paket dengan riwayat langganan masing-masing member.

* **`membership_plans`**: Menyimpan daftar paket (`id`, `name`, `description`, `price`, `duration_days`, `is_active`).
* **`user_memberships`**: Menyimpan riwayat dan status aktif langganan member (`id`, `user_id`, `plan_id`, `payment_id`, `start_date`, `end_date`, `status`).

### C. Absensi / Check-in (`attendances`)
Mencatat setiap aktivitas pemindaian QR di pintu masuk atau meja resepsionis.
* `id`: UUID (Primary Key)
* `user_id`: Foreign Key ke `users`
* `membership_id`: Foreign Key ke `user_memberships` (referensi paket aktif saat check-in)
* `check_in_time` & `check_out_time`: Waktu kedatangan dan kepulangan
* `status`: `GRANTED` (berhasil masuk) | `DENIED` (ditolak karena expired/tidak aktif)

### D. Manajemen & Booking Trainer
* **`trainer_profiles`**: Detail profil tambahan untuk user dengan role `TRAINER` (`id`, `user_id`, `specialization`, `bio`, `hourly_rate`, `photo_url`, `is_available`).
* **`trainer_schedules`**: Slot hari dan jam operasional rutin trainer (`id`, `trainer_id`, `day_of_week`, `start_time`, `end_time`).
* **`trainer_bookings`**: Transaksi pemesanan sesi latihan (`id`, `member_id`, `trainer_id`, `payment_id`, `session_start`, `session_end`, `status`, `notes`).

### E. Transaksi Pembayaran (`payments`)
Mencatat seluruh pembayaran baik untuk perpanjangan membership maupun booking trainer.
* `id`: UUID (Primary Key)
* `user_id`: Foreign Key ke `users`
* `reference_type`: `MEMBERSHIP` | `TRAINER_BOOKING`
* `reference_id`: UUID dari transaksi terkait
* `amount`: Nominal transaksi
* `payment_gateway_id`: Order ID dari Midtrans/Xendit
* `payment_method`: Metode pembayaran (QRIS, VA, dll.)
* `status`: `UNPAID` | `PAID` | `FAILED` | `EXPIRED`
* `paid_at`: Timestamp pelunasan

### F. Konten Landing Page (`landing_contents`)
Memungkinkan admin mengubah konten promo atau informasi fasilitas secara dinamis.
* `id`: UUID (Primary Key)
* `section_key`: Kunci bagian halaman (misal: `hero_banner`, `promo_banner`)
* `title`, `subtitle`, `image_url`, `is_published`, `updated_at`

---

## 3. Implementasi Prisma Schema (`prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ==========================================
// ENUMS
// ==========================================

enum Role {
  MEMBER
  TRAINER
  ADMIN
}

enum MembershipStatus {
  PENDING
  ACTIVE
  EXPIRED
  CANCELLED
}

enum AttendanceStatus {
  GRANTED
  DENIED
}

enum BookingStatus {
  PENDING_PAYMENT
  CONFIRMED
  COMPLETED
  CANCELLED
}

enum PaymentRefType {
  MEMBERSHIP
  TRAINER_BOOKING
}

enum PaymentStatus {
  UNPAID
  PAID
  FAILED
  EXPIRED
}

// ==========================================
// MODELS
// ==========================================

model User {
  id           String   @id @default(uuid()) @db.Uuid
  fullName     String   @map("full_name")
  email        String   @unique
  phoneNumber  String?  @map("phone_number")
  passwordHash String   @map("password_hash")
  role         Role     @default(MEMBER)
  qrToken      String?  @unique @map("qr_token")
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt    DateTime @updatedAt @map("updated_at") @db.Timestamptz

  trainerProfile  TrainerProfile?
  memberships     UserMembership[]
  attendances     Attendance[]
  trainerBookings TrainerBooking[] @relation("MemberBookings")
  payments        Payment[]

  @@map("users")
}

model MembershipPlan {
  id           String   @id @default(uuid()) @db.Uuid
  name         String
  description  String?  @db.Text
  price        Decimal  @db.Decimal(12, 2)
  durationDays Int      @map("duration_days")
  isActive     Boolean  @default(true) @map("is_active")
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt    DateTime @updatedAt @map("updated_at") @db.Timestamptz

  userMemberships UserMembership[]

  @@map("membership_plans")
}

model UserMembership {
  id        String           @id @default(uuid()) @db.Uuid
  userId    String           @map("user_id") @db.Uuid
  planId    String           @map("plan_id") @db.Uuid
  paymentId String?          @unique @map("payment_id") @db.Uuid
  startDate DateTime?        @map("start_date") @db.Timestamptz
  endDate   DateTime?        @map("end_date") @db.Timestamptz
  status    MembershipStatus @default(PENDING)
  createdAt DateTime         @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime         @updatedAt @map("updated_at") @db.Timestamptz

  user        User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  plan        MembershipPlan @relation(fields: [planId], references: [id])
  payment     Payment?       @relation(fields: [paymentId], references: [id])
  attendances Attendance[]

  @@index([userId, status, endDate])
  @@map("user_memberships")
}

model Attendance {
  id           String           @id @default(uuid()) @db.Uuid
  userId       String           @map("user_id") @db.Uuid
  membershipId String?          @map("membership_id") @db.Uuid
  checkInTime  DateTime         @default(now()) @map("check_in_time") @db.Timestamptz
  checkOutTime DateTime?        @map("check_out_time") @db.Timestamptz
  status       AttendanceStatus

  user       User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  membership UserMembership? @relation(fields: [membershipId], references: [id])

  @@index([userId, checkInTime])
  @@map("attendances")
}

model TrainerProfile {
  id             String   @id @default(uuid()) @db.Uuid
  userId         String   @unique @map("user_id") @db.Uuid
  specialization String
  bio            String?  @db.Text
  hourlyRate     Decimal  @map("hourly_rate") @db.Decimal(12, 2)
  photoUrl       String?  @map("photo_url")
  isAvailable    Boolean  @default(true) @map("is_available")
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt      DateTime @updatedAt @map("updated_at") @db.Timestamptz

  user      User              @relation(fields: [userId], references: [id], onDelete: Cascade)
  schedules TrainerSchedule[]
  bookings  TrainerBooking[]

  @@map("trainer_profiles")
}

model TrainerSchedule {
  id        String @id @default(uuid()) @db.Uuid
  trainerId String @map("trainer_id") @db.Uuid
  dayOfWeek Int    @map("day_of_week") // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
  startTime String @map("start_time")  // Format "HH:mm"
  endTime   String @map("end_time")    // Format "HH:mm"

  trainer TrainerProfile @relation(fields: [trainerId], references: [id], onDelete: Cascade)

  @@index([trainerId, dayOfWeek])
  @@map("trainer_schedules")
}

model TrainerBooking {
  id           String        @id @default(uuid()) @db.Uuid
  memberId     String        @map("member_id") @db.Uuid
  trainerId    String        @map("trainer_id") @db.Uuid
  paymentId    String?       @unique @map("payment_id") @db.Uuid
  sessionStart DateTime      @map("session_start") @db.Timestamptz
  sessionEnd   DateTime      @map("session_end") @db.Timestamptz
  status       BookingStatus @default(PENDING_PAYMENT)
  notes        String?       @db.Text
  createdAt    DateTime      @default(now()) @map("created_at") @db.Timestamptz
  updatedAt    DateTime      @updatedAt @map("updated_at") @db.Timestamptz

  member  User           @relation("MemberBookings", fields: [memberId], references: [id], onDelete: Cascade)
  trainer TrainerProfile @relation(fields: [trainerId], references: [id], onDelete: Cascade)
  payment Payment?       @relation(fields: [paymentId], references: [id])

  @@index([trainerId, sessionStart, status])
  @@map("trainer_bookings")
}

model Payment {
  id               String         @id @default(uuid()) @db.Uuid
  userId           String         @map("user_id") @db.Uuid
  referenceType    PaymentRefType @map("reference_type")
  referenceId      String         @map("reference_id") @db.Uuid
  amount           Decimal        @db.Decimal(12, 2)
  paymentGatewayId String?        @unique @map("payment_gateway_id")
  paymentMethod    String?        @map("payment_method")
  status           PaymentStatus  @default(UNPAID)
  paidAt           DateTime?      @map("paid_at") @db.Timestamptz
  createdAt        DateTime       @default(now()) @map("created_at") @db.Timestamptz
  updatedAt        DateTime       @updatedAt @map("updated_at") @db.Timestamptz

  user           User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  userMembership UserMembership?
  trainerBooking TrainerBooking?

  @@index([userId, status])
  @@map("payments")
}

model LandingContent {
  id          String   @id @default(uuid()) @db.Uuid
  sectionKey  String   @unique @map("section_key")
  title       String
  subtitle    String?  @db.Text
  imageUrl    String?  @map("image_url")
  isPublished Boolean  @default(true) @map("is_published")
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz

  @@map("landing_contents")
}
```

---

## 4. Panduan Setup & Migrasi

1. **Instalasi Dependensi Prisma:**
   ```bash
   npm install prisma --save-dev
   npm install @prisma/client
   npx prisma init
   ```
2. **Konfigurasi Environment:**
   Pastikan `DATABASE_URL` pada file `.env` sudah terisi dengan URL koneksi PostgreSQL.
3. **Eksekusi Migrasi & Generate Client:**
   ```bash
   npx prisma migrate dev --name init_gym_schema
   npx prisma generate
   ```

---

## 5. Catatan Best Practices Teknis

* **Anti Double-Booking Trainer:** Gunakan transaksi database (`prisma.$transaction`) saat membuat `TrainerBooking` untuk memverifikasi bahwa tidak ada jadwal dengan status `CONFIRMED` yang tumpang tindih (`sessionStart < requestedEnd && sessionEnd > requestedStart`).
* **Keamanan QR Code Absensi:** Gunakan token dinamis (seperti *short-lived JWT* berdurasi 60 detik) pada halaman profil member agar kode QR tidak bisa di-*screenshot* dan digunakan oleh orang lain.
* **Otomatisasi Status Kedaluwarsa:** Jadwalkan *Cron Job* harian (melalui Vercel Cron atau `pg_cron`) untuk mengubah status `UserMembership` dari `ACTIVE` menjadi `EXPIRED` apabila `endDate < now()`.
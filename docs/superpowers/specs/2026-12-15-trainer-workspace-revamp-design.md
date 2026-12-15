# Rombak workspace trainer + jadwal oleh admin + notifikasi admin

Status: draf 2026-12-15, menunggu persetujuan

## Intent
Halaman trainer sekarang masih seperti panel admin mini: daftar 40 booking campur aduk, form jadwal, dan form cuti. Trainer cuma perlu tahu **siapa yang dia latih hari ini dan kapan**. Jam kerja dan cuti trainer diatur oleh manager (role ADMIN), dan trainer melatih sesuai jam itu. Admin perlu tahu kejadian penting (pembayaran masuk, sesi berbayar dibatalkan) tanpa harus mengecek manual.

## Goals
1. **Halaman trainer (`/trainer`) khusus untuk kerja harian.** Isinya sesi hari ini, sesi mendatang, dan jadwal kerja serta cuti (hanya lihat).
2. **Admin mengatur jam kerja mingguan dan cuti setiap trainer dari Panel Admin.** Trainer tidak bisa mengubah keduanya, baik lewat UI maupun lewat API.
3. **Admin mendapat notifikasi di dalam app.** Ada lonceng di navbar dengan jumlah yang belum dilihat dan daftar kejadiannya.

## Non-goals
- Approval member oleh trainer. Sempat dibahas lalu dibatalkan oleh user.
- Notifikasi untuk trainer atau member.
- Push di HP, email, atau WhatsApp.
- Halaman profil atau riwayat per member.
- Role baru "manager". Manager = ADMIN.
- Mengubah alur booking dan pembayaran member.

## Anti-goals
- Trainer masih bisa mengubah jadwal atau cuti lewat API, walaupun tombolnya sudah hilang dari UI.
- Notifikasi admin dibanjiri hal yang tidak perlu ditindaklanjuti, misalnya booking yang tidak dibayar lalu kedaluwarsa sendiri.
- Trainer membuka halamannya tapi tidak langsung melihat sesi hari ini tanpa scroll.

## Constraints
- Next.js 16 App Router, Prisma + Supabase Postgres, dan zona waktu WIB (`src/lib/timezone.ts`). "Hari ini" dihitung dalam WIB.
- Pakai komponen yang sudah ada: `Card`, `Badge`, `Button`, `Input`, dan helper timezone.
- API jadwal yang sudah ada: `PUT` (jadwal mingguan) dan `POST` (cuti) di `src/app/api/trainers/schedule/route.ts`. Validasi jam tumpang tindih sudah ada.
- Status booking: `PENDING_PAYMENT`, `CONFIRMED`, `COMPLETED`, `CANCELLED`. Pembayaran ada di `payments`, dengan `status`, `paidAt`, dan `referenceType` MEMBERSHIP atau TRAINER_BOOKING.

## Approaches (notifikasi admin)
1. **Disusun dari data yang sudah ada (dipilih user).** Tidak ada tabel notifikasi. Isi daftar diambil langsung dari `payments` dan `trainer_bookings`. Yang disimpan hanya satu kolom waktu "terakhir dilihat" untuk setiap admin. Notifikasi tidak bisa ketinggalan karena tidak perlu menyisipkan kode di webhook atau di tempat lain. Status "sudah dibaca" berlaku untuk semua notifikasi sekaligus.
2. Tabel `notifications` dengan status dibaca per item. Ditolak: kode penulis notifikasi harus disisipkan di setiap tempat yang mengubah data, dan satu yang terlupa berarti notifikasinya tidak pernah muncul.

Bagian lain hanya punya satu cara yang masuk akal: susun ulang halaman yang sudah ada dan pindahkan form jadwal ke Panel Admin.

## Desain

### 1. Halaman trainer `/trainer`
- **Hanya untuk role TRAINER.** Admin yang membuka `/trainer` diarahkan ke `/admin`. Sekarang admin melihat profil trainer pertama yang ketemu di database, yang membingungkan.
- **Setelah login, TRAINER langsung ke `/trainer`** (`src/app/login/page.tsx`, dan juga redirect di `src/proxy.ts` untuk user yang sudah login). MEMBER tetap ke `/dashboard`, ADMIN ke `/admin`.
- **Urutan isi halaman:**
  1. **Hari ini** (tanggal WIB): sesi `CONFIRMED` dan `COMPLETED` hari ini, diurutkan per jam. Untuk setiap sesi tampil nama member, jam mulai–selesai, dan catatan. Sesi yang sedang berjalan atau berikutnya ditonjolkan. Sesi `CONFIRMED` punya tombol **Selesai**. Kalau tidak ada sesi: "Tidak ada sesi hari ini".
  2. **Belum ditandai selesai:** sesi `CONFIRMED` dari hari-hari sebelumnya, dengan tombol Selesai. Bagian ini disembunyikan kalau kosong.
  3. **Mendatang (7 hari):** sesi `CONFIRMED` mulai besok sampai 7 hari ke depan, dikelompokkan per tanggal.
  4. **Jadwal kerja saya:** jam kerja mingguan dan cuti yang akan datang, hanya untuk dilihat, dengan keterangan "Diatur oleh admin".
- **Yang tidak ditampilkan:** sesi `PENDING_PAYMENT` (belum dibayar) dan `CANCELLED`.
- **Status ditulis dalam bahasa manusia.** Contoh: "Terjadwal", "Selesai". Bukan enum mentah.
- **Pembatalan oleh trainer tetap dipertahankan** (aturan izin di `src/app/api/bookings/[id]/route.ts` tidak berubah), tapi tombolnya pindah ke tempat yang tidak mudah tertekan dan meminta konfirmasi. Sesi berbayar yang dibatalkan akan muncul di notifikasi admin sebagai "perlu refund".
- **Pesan error dan sukses** tampil di dekat tombol yang ditekan, tidak di satu banner hijau di atas.

### 2. Jadwal dan cuti trainer di Panel Admin
- **Bagian baru di Panel Admin:** pilih trainer, lalu muncul:
  - **Jam kerja mingguan:** baris hari dan jam, bisa ditambah dan **dihapus**, lalu disimpan. Logika form dipindah dari `TrainerWorkspace` yang sekarang.
  - **Cuti:** daftar cuti trainer yang belum lewat (mulai, selesai, alasan), masing-masing bisa **dihapus**, plus form tambah cuti.
- **API:** `PUT` dan `POST` di `/api/trainers/schedule` jadi **khusus ADMIN**, dengan `trainerId` wajib diisi. Ditambah `DELETE` untuk cuti, juga khusus ADMIN.
- **Cuti yang bertabrakan dengan sesi `CONFIRMED` ditolak**, dengan pesan yang menyebut sesi mana yang bertabrakan. Admin harus menyelesaikan sesi itu dulu (membatalkan dan refund manual).
- **Mengubah jam kerja mingguan tidak memengaruhi booking yang sudah ada**, karena booking itu sudah dibayar. Jam baru hanya berlaku untuk booking berikutnya.

### 3. Notifikasi admin
- **Kolom baru** `users.notifications_seen_at` (timestamptz, boleh null), lewat migrasi `0004`.
- **Isi daftar:** kejadian yang lebih baru dari `notifications_seen_at`. Kalau kolomnya masih null, ambil 7 hari terakhir.
  - **Pembayaran lunas** (`payments.status = PAID`, diurutkan berdasarkan `paidAt`): "Januar membayar Bulanan Reguler · Rp1.000" atau "Sukiman membayar sesi dengan Rizky · 16 Des 10:00".
  - **Sesi berbayar yang dibatalkan** (booking `CANCELLED` yang punya pembayaran `PAID`): "Sesi Sukiman × Rizky 16 Des 10:00 dibatalkan, perlu refund". Waktu kejadiannya diambil dari yang **paling akhir** di antara `booking.updatedAt` dan `payment.paidAt`. Alasannya, pembayaran bisa masuk *setelah* booking sudah batal karena waktu tahannya habis (lihat `src/lib/payment/webhook.ts`, kasus "REFUND NEEDED"). Kalau hanya memakai `updatedAt`, kejadian itu bisa terlewat.
- **Lonceng di navbar (khusus ADMIN):** menampilkan angka notifikasi yang belum dilihat (maksimal "9+"). Mengecek ulang setiap 30 detik, dan tidak mengecek saat tab sedang tidak terlihat.
- **Klik lonceng:** muncul daftar 20 kejadian terbaru. Saat daftar dibuka, `notifications_seen_at` diisi waktu sekarang.
- **Endpoint khusus ADMIN:**
  - `GET /api/admin/notifications` mengembalikan `{ unseen, items }`.
  - `POST /api/admin/notifications/seen` mengisi waktu terakhir dilihat.

## Diputuskan oleh pembuat dokumen (silakan dicek)
- Admin yang membuka `/trainer` diarahkan ke `/admin`, dan trainer langsung ke `/trainer` setelah login.
- Ada bagian "Belum ditandai selesai" supaya sesi kemarin yang lupa ditandai masih bisa diselesaikan.
- Trainer tetap boleh membatalkan sesi, dan pembatalan itu muncul di notifikasi admin sebagai "perlu refund".
- Cuti yang bertabrakan dengan sesi yang sudah dibayar ditolak, tidak diam-diam dibiarkan.
- Perubahan jam kerja mingguan tidak membatalkan booking yang sudah ada.
- Notifikasi admin pertama kali menampilkan 7 hari terakhir.
- Waktu kejadian "perlu refund" diambil dari yang paling akhir antara pembatalan dan pembayaran, supaya pembayaran yang masuk telat tetap muncul.

## Diserahkan ke builder
- Letak bagian jadwal trainer di dalam Panel Admin: section di `/admin` atau sub-halaman `/admin/trainers`.
- Bentuk visual lonceng dan daftar notifikasinya (dropdown atau panel).
- Pembagian komponen. `TrainerWorkspace` boleh dipecah atau diganti.
- Tes: aturan izin API jadwal (trainer ditolak), penolakan cuti yang bertabrakan, query notifikasi (hanya PAID dan pembatalan berbayar, menghormati `notifications_seen_at`), dan pengelompokan sesi hari ini, belum selesai, dan mendatang dalam WIB.

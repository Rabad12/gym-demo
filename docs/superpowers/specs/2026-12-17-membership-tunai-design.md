# Membership bayar tunai di tempat — desain

Tanggal: 2026-12-17
Status: disetujui (keputusan batas waktu dan lokasi dari pemilik, 2026-12-17). Belum dibangun.
Ukuran: sedang (2 endpoint member, 2 endpoint admin, 1 aturan cron, 2 tampilan, tes)

## Tujuan

Calon member yang datang ke meja tanpa uang di ATM tetap bisa jadi member hari itu. Member memilih "Bayar tunai di tempat", admin menerima uangnya di panel admin, lalu membership aktif lewat jalur pembayaran yang sudah ada.

## Di luar lingkup

- Booking trainer dibayar tunai (dibahas terpisah).
- Nominal yang berbeda dari harga paket, kwitansi, laporan kas, refund tunai.

## Anti-tujuan

- Admin tidak bisa mengaktifkan membership tanpa lewat permintaan tunai dari member.
- Permintaan tunai yang sudah lunas lewat Midtrans tidak boleh dikonfirmasi lagi (tidak boleh terbayar dua kali tanpa tercatat).

## Batasan

- Tidak ada migrasi database. Memakai kolom `paymentMethod` (teks bebas) dengan nilai `CASH`, dan `rawPayload` untuk catatan admin.
- Cron yang ada membatalkan membership PENDING yang dibuat lebih dari 15 menit lalu, dan payment UNPAID yang lewat `expiresAt`. Permintaan tunai harus dikecualikan dari aturan ini selama batasnya belum lewat.

## Pendekatan

- **A. Admin langsung mencatat tunai.** Ditolak: member tidak punya langkah sendiri, dan tidak ada jejak permintaan sebelum uang diterima.
- **B. Member minta bayar tunai, admin mengonfirmasi.** Dipilih. Permintaan tercatat, dan admin tahu siapa yang harus ditunggu.

## Desain

### 1. Member minta bayar tunai

- Endpoint baru `POST /api/memberships/cash` dengan `{ userMembershipId }`. Hanya untuk membership PENDING milik member sendiri.
- Dalam satu transaksi, member dikunci dulu (seperti checkout yang ada). Permintaan ditolak dengan 409 kalau masih ada pembayaran Midtrans yang halaman bayarnya masih terbuka.
- Kalau tidak, dibuat payment baru: `status = UNPAID`, `paymentMethod = "CASH"`, `expiresAt = sekarang + 15 menit`.
- Member bisa membatalkan permintaannya: `DELETE /api/memberships/cash/[paymentId]`. Payment menjadi `EXPIRED`, membership tetap PENDING, jadi member bisa bayar lewat Midtrans.
- Checkout Midtrans (`POST /api/memberships/checkout`) menolak dengan 409 kalau ada permintaan tunai yang masih berlaku.

### 2. Cron

- Aturan pembatalan membership PENDING (`abandonedCheckouts`) tidak mengenai membership yang punya payment `CASH` UNPAID dan `expiresAt` belum lewat.
- Setelah 15 menit, payment CASH UNPAID ikut aturan `expiresAt` yang ada: jadi `EXPIRED`. Membership-nya dibatalkan oleh aturan `abandonedCheckouts` di putaran cron berikutnya.
- Pengecualian tetap diperlukan. Membership bisa dibuat lebih awal dari permintaan tunai, jadi aturan `createdAt` bisa membatalkannya di tengah masa tunggu.

### 3. Admin

- Bagian baru di `/admin`: "Menunggu pembayaran tunai (N)". Isinya nama member, paket, nominal, jam permintaan, dan batas waktu.
- Tombol **Terima tunai** memanggil `POST /api/admin/cash-payments/[paymentId]/confirm` (hanya ADMIN).
  - Dalam transaksi, payment harus masih UNPAID dengan `paymentMethod = CASH`, dan membership harus masih PENDING. Kalau tidak, ditolak 409 dengan pesan yang menjelaskan alasannya (sudah lunas lewat Midtrans, atau sudah dibatalkan).
  - Lalu memanggil `processPaymentWebhook` dengan status PAID, nominal sama dengan harga tersimpan, dan metode `CASH`. Membership menjadi ACTIVE dalam transaksi yang sama.
  - Id admin dan waktu konfirmasi disimpan di `rawPayload`.
- Tombol **Tolak** memanggil `POST /api/admin/cash-payments/[paymentId]/cancel`. Payment menjadi `EXPIRED`, membership menjadi `CANCELLED`.

### 4. Member

- Kartu membership PENDING tanpa permintaan tunai: tombol "Bayar tunai di tempat" di samping "Bayar Ulang".
- Kartu dengan permintaan tunai aktif: teks "Menunggu pembayaran tunai di meja. Tunjukkan ke admin. Berlaku sampai {jam}." dan tombol "Batalkan permintaan". Tombol Midtrans disembunyikan.

### 5. Tes

- Permintaan tunai ditolak kalau pembayaran Midtrans masih terbuka.
- Cron tidak membatalkan membership yang punya permintaan tunai yang masih berlaku, dan membatalkannya setelah batas lewat.
- Konfirmasi mengubah membership jadi ACTIVE.
- Konfirmasi ditolak kalau payment sudah bukan UNPAID atau membership sudah bukan PENDING.
- Route admin menolak pengguna yang bukan ADMIN.

## Keputusan

### Keputusan pemilik (sudah diputuskan)

1. **Batas waktu: 15 menit** sejak permintaan tunai dibuat. Permintaan berakhir lebih cepat kalau admin sudah mengonfirmasi atau member membatalkan.
2. **Pembayaran tunai hanya di tempat.** Admin hanya mengonfirmasi setelah uangnya diterima di gym. Permintaan dari luar gym tetap bisa dibuat, tapi hangus setelah 15 menit kalau belum dikonfirmasi. Sistem tidak memeriksa lokasi member.

### Keputusan saya (bisa diubah)

- Permintaan tunai hanya untuk membership, bukan booking trainer.
- Konfirmasi memakai harga paket; tidak ada kolom input nominal.
- Tolak oleh admin: membership `CANCELLED`, payment `EXPIRED`.
- Member bisa membatalkan permintaannya sendiri.
- Tidak ada kolom atau enum baru, jadi tidak perlu migrasi.

## Yang diserahkan ke implementasi

- Tampilan panel admin dan kartu member mengikuti komponen yang sudah ada.
- Pesan error mengikuti gaya pesan yang sudah dipakai di API.

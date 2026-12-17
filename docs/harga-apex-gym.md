# Harga Apex Gym: 1 gym, semua di VPS sendiri

Dibuat: 2026-12-17
Diperbarui: 2026-12-17
Status: perkiraan. Tarif jam kerja, kurs, dan jam per fitur adalah asumsi. Harga VPS dari listing agregator, belum dicek langsung ke situs penyedia.

## Keputusan

- Aplikasi dan database jalan di satu VPS.
- Login pindah dari Supabase Auth ke sistem login sendiri. Supabase tidak dipakai lagi.
- Penulisan ulang login dan migrasi database **belum dikerjakan**. Menunggu persetujuan untuk mulai.

## Asumsi

- Tarif kerja: Rp100.000 per jam.
- Margin: 40% dari harga bulanan (harga = biaya ÷ 0,6).
- Jam kerja per fitur adalah perkiraan saya, belum diukur dari riwayat git.
- Akun Midtrans milik gym, jadi biaya transaksi Midtrans ditanggung gym.

## 1. Biaya bulanan

| Item | Dasar hitung | Rp/bulan |
|---|---|---|
| VPS 2 vCPU, 4 GB RAM, 60 GB SSD (aplikasi dan database) | Pasar Rp105.000–300.000. Dipakai Rp200.000 sebagai angka aman | 200.000 |
| Domain (.com atau .id) | Rp180.000/tahun, dibagi 12 | 15.000 |
| Supabase | Tidak dipakai | 0 |
| **Subtotal hosting** | | **215.000** |
| Dukungan, pemeliharaan, backup, dan update server | 4 jam × Rp100.000 | 400.000 |
| **Total biaya bulanan** | | **615.000** |
| **Harga bulanan (margin 40%)** | 615.000 ÷ 0,6 | **≈ Rp1.000.000** |

Disk 60 GB dipakai oleh database dan backup lokal. Pantau ukurannya. Kalau mulai penuh, naik ke paket VPS yang lebih besar, sekitar Rp300.000 per bulan dari listing yang saya lihat.

## 2. Biaya awal (sekali bayar)

| Pekerjaan | Jam | Rp |
|---|---|---|
| Setup server, database, HTTPS, cron, backup, dan deploy | 16 | 1.600.000 |
| Migrasi database dari Supabase ke VPS | 4 | 400.000 |
| Tulis ulang login (pengganti Supabase Auth) | 16 | 1.600.000 |
| **Total** | **36** | **Rp3.600.000** |

Rincian setup 16 jam: siapkan VPS, Linux, firewall, dan SSH (4 jam). Node.js, service aplikasi, dan Caddy untuk HTTPS (3 jam). Domain dan SSL (1 jam). Env dan URL webhook Midtrans (1 jam). Cron harian pengganti `vercel.json` (1 jam). Backup terjadwal dan uji restore (3 jam). Deploy dan uji alur utama (3 jam).

Rincian login 16 jam (perkiraan): daftar, masuk, keluar, cek sesi di `src/proxy.ts` dan `src/lib/auth.ts`, buat akun trainer oleh admin, hapus akun, dan uji.

## 3. Harga per fitur

Harga fitur = jam × Rp100.000.

| No | Fitur | Isi | Jam | Harga |
|---|---|---|---|---|
| 1 | Login dan profil | profil member dan halaman akun | 8 | Rp800.000 |
| 2 | Membership dan bayar online | paket, Midtrans (QRIS, VA, e-wallet), webhook, bayar ulang, batalkan pembayaran | 24 | Rp2.400.000 |
| 3 | Bayar tunai di tempat | permintaan tunai 15 menit, konfirmasi admin, notifikasi sukses | 12 | Rp1.200.000 |
| 4 | Booking trainer | jadwal trainer, slot, cuti trainer, booking | 24 | Rp2.400.000 |
| 5 | Absensi QR | scanner admin, QR dinamis member, check-in/out, kalender kehadiran | 16 | Rp1.600.000 |
| 6 | Panel admin | anggota, paket, trainer, refund manual, notifikasi | 20 | Rp2.000.000 |
| 7 | Editor landing page | konten halaman depan dari admin | 8 | Rp800.000 |
| 8 | Riwayat booking berhalaman | 10 booking per halaman | 3 | Rp300.000 |
| | **Total** | | **115** | **Rp11.500.000** |

Belum termasuk: popup pembayaran Snap di dashboard (Bagian 2). Itu belum disetujui dan belum dibangun. Perkiraan 10 jam = Rp1.000.000 kalau nanti dibangun.

## 4. Paket yang bisa dijual

| Paket | Isi | Awal (setup + migrasi + login + fitur) | Bulanan |
|---|---|---|---|
| Dasar | fitur 1, 2, 5, 6 (68 jam) | Rp3.600.000 + Rp6.800.000 = **Rp10.400.000** | ≈ Rp1.000.000 |
| Lengkap | fitur 1 sampai 8 (115 jam) | Rp3.600.000 + Rp11.500.000 = **Rp15.100.000** | ≈ Rp1.000.000 |

Pembanding: [Gymdesk](https://gymdesk.com/blog/gym-management-software-cost) menaruh harga software gym di kisaran $75 sampai $200 per bulan, tergantung ukuran gym (≈ Rp1,2 juta sampai Rp3,3 juta). Harga bulanan ≈ Rp1 juta berada di bawah harga terendah Gymdesk. Ada ruang untuk menaikkannya. Pembanding ini belum saya cek untuk pasar Indonesia.

## 5. Yang harus dikerjakan (dari kode)

- `vercel.json` menjalankan cron `0 17 * * *` (UTC), yaitu 00.00 WIB. Di VPS, buat cron sistem yang memanggil `/api/cron/expire` dengan header `Authorization: Bearer <CRON_SECRET>`.
- `CRON_SECRET` wajib diisi. Di `src/app/api/cron/expire/route.ts` (baris 16), pengecekan hanya jalan kalau secret ada. Kalau kosong, endpoint terbuka untuk siapa saja.
- Domain dengan HTTPS. Webhook Midtrans dan popup Snap butuh alamat publik HTTPS.
- Backup database dengan `pg_dump` terjadwal. Salinannya disimpan di luar VPS. Sekarang ini tanggung jawab sendiri, karena backup Supabase tidak lagi menjangkau database ini.
- Migrasi: dump dari Supabase lewat koneksi langsung (`DIRECT_URL`), lalu restore ke Postgres di VPS. Sebaiknya versi mayor Postgres-nya sama dengan Supabase.
- Login baru: hash password, sesi di cookie, dan cek sesi di `src/proxy.ts`. Aplikasi sekarang belum punya fitur reset password, jadi member yang lupa password perlu ditangani admin, atau fitur reset dibuat terpisah.

## 6. Risiko

- Keamanan login jadi tanggung jawab sendiri. Kesalahan kecil di hashing atau sesi bisa jadi celah.
- Tidak ada backup dari penyedia. Kalau `pg_dump` gagal tanpa ketahuan, data bisa hilang.
- Satu VPS untuk aplikasi dan database. Kalau VPS mati, aplikasi dan data ikut mati.
- Database dan aplikasi di server yang sama, jadi latensi ke Tokyo tidak lagi jadi masalah. Tapi pilih lokasi VPS yang dekat dengan gym dan membernya.

## 7. Yang tidak termasuk

- Biaya transaksi Midtrans (ditanggung gym).
- PPN 11%, kalau kamu terdaftar sebagai PKP. Belum dihitung.
- Cabang tambahan atau pemakaian jauh lebih besar.

## Sumber

- VPS: listing ID CloudHost Rocket VPS 1 (Rp105.000/bulan), DomaiNesia Cloud VPS Lite 4GB (Rp270.000/bulan), dan Klik Server Vipie 4.2 (Rp300.000/bulan), dari [whtop.com](https://www.whtop.com/id/plans/idcloudhost.com/148742).
- Gymdesk: [gymdesk.com/blog/gym-management-software-cost](https://gymdesk.com/blog/gym-management-software-cost).

# Checklist uji coba Apex Gym

Kerjakan berurutan, karena data dari satu bagian dipakai di bagian berikutnya. Perkiraan waktu: 60–90 menit.
Item bertanda ⭐ menyangkut uang atau akses masuk. Kalau salah satunya gagal, jangan rilis dulu.

## 0. Persiapan

- [ ] `npm run dev` sudah di-restart, dan `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` sudah terisi di `.env`
- [ ] Midtrans dalam mode sandbox (`MIDTRANS_IS_PRODUCTION="false"`)
- [ ] Siapkan 3 jendela terpisah: browser biasa (admin), incognito (member), browser lain (trainer)
- [ ] Daftar akun dibatasi 5 kali per 10 menit. Kalau muncul "Terlalu banyak percobaan", itu bukan bug
- [ ] Migrasi `0007_threat_fixes` sudah dijalankan, dan "Pengaturan Supabase" di README sudah dikerjakan
- [ ] Siapkan aplikasi authenticator di HP admin, dan email asli yang bisa dibuka untuk tiap akun tes
- [ ] Tombol "Simulasi Lunas" mati kecuali `NEXT_PUBLIC_PAYMENT_SIMULATION=true`. Jangan dipakai untuk item ⭐, karena melewati Midtrans
- [ ] Siapkan HP untuk tes tampilan dan scan QR. Kamera butuh HTTPS atau `localhost`

> **Hati-hati:** database dev dan production masih satu. Semua akun, paket, dan booking tes masuk ke data asli.
> Pakai nama yang gampang dikenali, misalnya "TES Budi".

## 1. Landing page (belum login)

- [ ] Halaman terbuka tanpa error, di laptop dan di HP
- [ ] Menu atas (Cara Kerja, Paket, Fasilitas, Trainer, Jadwal, FAQ) menuju bagian yang benar
- [ ] Menu di HP bisa dibuka dan ditutup
- [ ] Nama dan harga paket sama dengan di panel admin
- [ ] Trainer yang tampil adalah trainer asli, bukan contoh
- [ ] "Pilih Paket" menuju halaman daftar
- [ ] "Booking Sesi" pada trainer menuju halaman login
- [ ] ⭐ Buka `/dashboard`, `/admin`, dan `/trainer` langsung dari alamat: semuanya minta login

## 2. Admin: menyiapkan data

Login sebagai admin.
- [ ] ⭐ Login pertama: diminta scan QR authenticator, lalu isi kode 6 angka, baru masuk ke Panel Admin
- [ ] ⭐ Keluar lalu login lagi: `/admin` tidak terbuka sebelum kode diisi

**Paket**
- [ ] Tambah paket "TES Bulanan", lalu cek muncul di landing page
- [ ] Edit harganya, lalu cek berubah di landing page
- [ ] Nonaktifkan: hilang dari landing page. Aktifkan lagi

**Trainer**
- [ ] Tambah trainer "TES Trainer" lengkap dengan foto
- [ ] Isi jam kerjanya **setiap hari 06:00–22:00**, simpan, lalu refresh: jamnya tetap ada
- [ ] Isi jam mulai lebih akhir dari jam selesai: ditolak dengan pesan yang jelas

**Lainnya**
- [ ] Ubah judul `hero_banner` di CMS Konten Landing Page, cek berubah, lalu kembalikan
- [ ] Cari pengguna lewat nama, dan coba filter role

## 3. Member

### Daftar dan login
- [ ] ⭐ Daftar akun "TES Budi": diminta cek email. Login sebelum link dibuka ditolak
- [ ] Buka link di email: masuk ke dashboard
- [ ] Daftar lagi dengan email yang sama: tidak ada akun baru
- [ ] "Lupa kata sandi?": link masuk ke email, dan kata sandi baru bisa dipakai
- [ ] Keluar, lalu login dengan password salah: muncul pesan error
- [ ] Login dengan password benar: masuk ke dashboard
- [ ] ⭐ Buka `/admin` sebagai member: tidak bisa masuk

### Sebelum punya membership
- [ ] ⭐ Tombol trainer mati dan bertuliskan "Perlu membership aktif"
- [ ] ⭐ Kartu QR tidak menampilkan QR

### Bayar online
- [ ] Bayar Paket → Bayar Online: layar tetap di pilihan metode bayar, tidak loncat ke atas
- [ ] Ulangi di HP
- [ ] Klik "Tutup panel pembayaran", lalu "Bayar Ulang": popup terbuka dengan nomor pesanan yang sama
- [ ] ⭐ Bayar lewat https://simulator.sandbox.midtrans.com: muncul "Pembayaran berhasil" dan membership aktif
- [ ] Tanggal mulai dan berakhir membership benar
- [ ] ⭐ Beli paket sekali lagi: masa aktif **bertambah** dari tanggal berakhir yang lama

### Batal otomatis 15 menit
- [ ] ⭐ Buat pesanan paket dan jangan dibayar. **Tutup panel pembayarannya**, catat jamnya, dan biarkan dashboard terbuka. Sambil menunggu, lanjut ke "Bayar tunai" dengan akun Sari
- [ ] ⭐ Setelah 15 menit statusnya berubah sendiri jadi CANCELLED

### Bayar tunai
Daftar akun kedua: "TES Sari".
- [ ] Sari: Bayar Paket → Ajukan tunai. Muncul tulisan menunggu pembayaran di meja
- [ ] ⭐ Admin: permintaannya muncul di tab "Konfirmasi Tunai", dengan kode yang sama seperti di layar Sari
- [ ] ⭐ Admin klik "Terima tunai": membership Sari aktif

### Booking trainer
Aturannya: paling cepat 3 jam lagi, paling jauh 14 hari ke depan. Jadi mulai tes ini sebelum sore.
Untuk tes bentrok, butuh satu trainer lain yang jam kerjanya sama.
- [ ] ⭐ Budi booking TES Trainer untuk **hari ini** (minimal 3 jam lagi) dan bayar: statusnya "Terjadwal"
- [ ] ⭐ Sari buka trainer dan tanggal yang sama: jam milik Budi tidak tersedia
- [ ] Budi booking trainer **lain** di jam yang sama: ditolak
- [ ] Budi booking untuk **besok lusa**, lalu tutup form bayarnya: ada tombol "Lanjut Bayar"
- [ ] Klik "Lanjut Bayar" dan selesaikan: statusnya jadi "Terjadwal"
- [ ] Booking satu lagi tanpa dibayar, lalu klik "Batalkan": statusnya "Dibatalkan" dan jamnya bisa dipesan lagi

### Batal booking yang sudah dibayar
- [ ] ⭐ Budi batalkan sesi hari ini kalau mulainya kurang dari 12 jam lagi: ada peringatan uang TIDAK kembali. **Klik Cancel**, sesinya dipakai di Bagian 5
- [ ] ⭐ Sari booking dan bayar sesi 3 hari lagi, lalu batalkan: muncul info refund diproses

## 4. Check-in (admin dan member)

Admin buka Scanner QR Check-in.
- [ ] ⭐ Scan QR Budi: "AKSES DITERIMA" dengan nama Budi yang besar, dan kartu di dashboard Budi ikut berubah
- [ ] ⭐ Budi tidak bisa check-in dua kali di hari yang sama
- [ ] ⭐ Sari klik "Tampilkan Token", admin ketik 10 karakternya: diterima
- [ ] ⭐ Ketik kode asal, misalnya `ABCDEFGHJK`: ditolak
- [ ] Klik "Catat Check-out": jam keluar tercatat
- [ ] Kalender kehadiran Budi menandai hari ini

## 5. Trainer

Login sebagai TES Trainer. Harusnya langsung masuk ke halaman Booking Trainer.
- [ ] Sesi Budi hari ini tampil dengan nama dan jam yang benar
- [ ] Sesi berikutnya tampil di "Mendatang"
- [ ] Jam kerja sama dengan yang diatur admin, dan tidak bisa diubah trainer
- [ ] ⭐ Buka `/admin` sebagai trainer: tidak bisa masuk
- [ ] ⭐ Sebelum jam sesi hari ini lewat, tombol "Selesai" belum ada. Setelah lewat, refresh lalu klik: statusnya jadi selesai
- [ ] ⭐ Batalkan sesi Budi yang lusa dengan alasan "Sakit": Budi melihat alasannya di dashboard

## 6. Admin: penutup

- [ ] Lonceng notifikasi menampilkan sesi yang dibatalkan trainer
- [ ] ⭐ "Perlu refund manual" berisi refund Sari dan refund Budi, dengan nominal, nama yang membatalkan, dan alasan yang benar
- [ ] ⭐ Klik "Sudah direfund" dan isi catatan: hilang dari daftar, dan member melihat refund-nya selesai
- [ ] Buat booking berbayar baru, lalu ubah jam kerja trainer supaya sesi itu di luar jam: ditolak dan nama membernya disebut
- [ ] Tambah cuti di jam sesi itu: ditolak
- [ ] Tambah cuti di hari kosong: jam di hari itu hilang dari pilihan booking member
- [ ] Hapus trainer yang masih punya sesi: ditolak
- [ ] Angka di kartu atas (member aktif, check-in, pendapatan, booking) masuk akal

## 7. Bersih-bersih

- [ ] Nonaktifkan paket "TES Bulanan"
- [ ] Batalkan sesi tes yang tersisa, lalu hapus "TES Trainer"
- [ ] Akun TES Budi dan TES Sari tidak bisa dihapus dari panel admin, jadi catat emailnya

## Catatan bug

| No | Halaman / akun | Yang diklik | Harusnya | Yang terjadi | HP / laptop |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |

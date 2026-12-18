# Next Development: temuan audit repo

Dibuat: 2026-12-17
Status: 1–9, 11 dan 12 dikerjakan 2026-12-18 (lihat catatan di bawah). 10 dan 13–17 belum.

Asumsi beban: satu gym, puluhan sampai ratusan member, satu sampai beberapa admin, cron jalan sekali sehari.

Urutan prioritas: kerjakan 1 sampai 4 dulu, karena menyangkut uang dan sesi yang sudah dibayar.

## Must fix

- [x] **1. Batal booking tidak menutup pesanan Midtrans**
  - File: `src/app/api/bookings/[id]/route.ts` (baris 99–114), `src/lib/payment/webhook.ts` (baris 119–145)
  - Masalah: member membatalkan booking yang belum dibayar, tapi pesanan Midtrans tetap terbuka sampai 15 menit. Member bisa tetap bayar, lalu webhook menghidupkan lagi booking itu, karena pembatalan member tidak punya `cancelReason`.
  - Perbaikan: saat member membatalkan booking PENDING_PAYMENT, jalankan juga pembatalan pesanan seperti `cancelOnlinePayment`. Atau jangan hidupkan lagi booking yang dibatalkan member.
  - Kalau dilewati: uang masuk untuk sesi yang sudah dibatalkan, dan member tidak tahu.

- [x] **2. Hapus akun tidak memeriksa apa pun**
  - File: `src/app/api/auth/me/route.ts` (baris 41–54), `src/lib/payment/cash.ts` (`confirmCash`, `listOpenCashRequests`)
  - Masalah: membership ACTIVE, booking yang sudah dibayar, dan permintaan tunai yang masih terbuka tidak dicek. Admin masih bisa menerima tunai dari akun yang sudah dihapus, karena kedua fungsi itu tidak melihat `deletedAt`.
  - Perbaikan: tolak hapus akun kalau masih ada membership ACTIVE, booking ke depan, atau pembayaran UNPAID. Tambahkan `user: { deletedAt: null }` di `listOpenCashRequests` dan cek yang sama di `confirmCash`.
  - Kalau dilewati: uang diterima untuk akun mati, dan sesi berbayar tidak punya pemilik aktif.

- [x] **3. Harga paket desimal membuat pembayaran dianggap salah nominal**
  - File: `src/app/api/memberships/plans/route.ts` (baris 11), `src/app/api/memberships/plans/[id]/route.ts` (baris 11), `src/lib/payment/midtrans.ts` (baris 117), `src/lib/payment/webhook.ts` (baris 77)
  - Masalah: admin bisa mengisi harga 150000,5. Pesanan menyimpan 150000,5, Midtrans menerima hasil pembulatan 150001, lalu webhook memberi status REFUND_NEEDED walaupun pembayarannya benar.
  - Perbaikan: pakai `z.coerce.number().int().positive()` di kedua route paket. Atau bulatkan nominal sebelum disimpan di `openPaymentFor`.
  - Kalau dilewati: setiap pembayaran paket dengan harga desimal masuk daftar refund dan harus dibereskan manual.

- [x] **4. Jadwal trainer bisa diubah walaupun ada sesi berbayar**
  - File: `src/app/api/trainers/schedule/route.ts` (PUT, baris 33–62), `src/app/api/trainers/schedule/bulk/route.ts` (PUT)
  - Masalah: cuti sudah dicek terhadap booking, tapi jadwal tidak. Booking CONFIRMED yang sudah dibayar tetap ada walaupun jamnya sudah dihapus dari jadwal, dan admin tidak diberi tahu.
  - Perbaikan: di PUT dan bulk, cari booking CONFIRMED atau PENDING_PAYMENT yang jatuh di luar jadwal baru. Tolak perubahan dan tampilkan daftar bentrokannya, seperti cuti.
  - Kalau dilewati: member membayar sesi yang tidak ada lagi di jadwal.

## Should fix

- [x] **5. Slot bisa ditahan terus lewat "Bayar Ulang"**
  - File: `src/app/api/payments/retry/route.ts` (baris 62–71)
  - Masalah: setiap "Bayar Ulang" memperpanjang `holdExpiresAt` 15 menit dari sekarang, walaupun pembayarannya dipakai ulang. Member bisa mengulang tiap 14 menit dan terus menahan slot tanpa bayar.
  - Perbaikan: perpanjang hold hanya saat pembayaran baru dibuat, dan batasi total masa hold.
  - Kalau dilewati: satu member bisa mengunci jadwal trainer tanpa batas.

- [x] **6. Member bisa booking dua trainer di jam yang sama**
  - File: `src/app/api/bookings/route.ts` (baris 63–110), constraint di `prisma/migrations/0001_init_hardened_gym/migration.sql` (baris 131–136)
  - Masalah: constraint tumpang tindih di database hanya melihat `trainer_id`, bukan member. Member bisa membayar dua sesi di jam yang sama.
  - Perbaikan: sebelum insert, cek booking PENDING_PAYMENT atau CONFIRMED milik member itu yang waktunya bentrok.
  - Kalau dilewati: member membayar dua sesi yang bentrok.

- [x] **7. Cron membatalkan membership yang pembayarannya masih berjalan**
  - File: `src/app/api/cron/expire/route.ts` (baris 45–53)
  - Masalah: umur membership dihitung dari `createdAt` membership. Cek pembayaran hanya untuk tunai. Contoh: membership dibuat 23:40, "Bayar Ulang" 23:58 dengan batas 00:13, cron jam 00:00 membatalkannya. Dashboard lalu menampilkan "dibatalkan".
  - Perbaikan: tambahkan syarat "tidak ada pembayaran online UNPAID yang belum lewat `expiresAt`", sama seperti untuk tunai.
  - Kalau dilewati: member melihat status yang salah saat sedang membayar.

- [x] **8. Refund hanya tanda, tanpa jejak**
  - File: `src/app/api/admin/refunds/[id]/route.ts`
  - Masalah: admin klik "sudah direfund" dan status jadi REFUNDED. Tidak ada jumlah, tanggal, atau referensi refund.
  - Perbaikan: simpan jumlah, waktu, dan catatan admin saat tombol ditekan. Idealnya juga referensi refund dari Midtrans.
  - Kalau dilewati: saat audit, tidak ada bukti siapa merefund apa.

- [x] **9. Member tidak mendapat notifikasi apa pun**
  - File: `package.json` (tidak ada library email), `src/components/dashboard/PaymentWatcher.tsx` (baris 8–10)
  - Masalah: member hanya melihat perubahan saat dashboard terbuka. Refund, booking yang dibatalkan admin, dan membership yang hampir habis tidak diberi tahu. `PaymentWatcher` berhenti memantau setelah 5 menit.
  - Perbaikan: tambahkan email untuk peristiwa penting. Untuk pantauan pembayaran, perpanjang batas 5 menit atau andalkan webhook.
  - Kalau dilewati: member mengira pembayarannya gagal, lalu bayar dua kali atau komplain.

- [ ] **10. Daftar tanpa verifikasi email**
  - File: `src/app/api/auth/register/route.ts` (baris 25, `email_confirm: true`)
  - Masalah: akun langsung aktif. Siapa pun bisa mendaftar dengan email orang lain, dan pemilik email yang asli tidak bisa mendaftar.
  - Perbaikan: aktifkan konfirmasi email. Di kode, tunda membership dan booking sampai email terverifikasi.
  - Kalau dilewati: identitas member bisa dipakai orang lain.

- [x] **11. Tidak ada rate limit**
  - Lokasi: login, register, check-in, webhook
  - Masalah: login sekarang dijaga Supabase Auth. Repo ini tidak punya batas sendiri. Kalau login pindah ke VPS (opsi 3 di dokumen harga), penjagaan itu hilang.
  - Perbaikan: tambahkan rate limit di server sebelum login dipindah.
  - Kalau dilewati: akun bisa diserang tebak password tanpa hambatan.

- [x] **12. Landing menampilkan paket contoh**
  - File: `src/app/page.tsx` (baris 77–105 dan 268–278)
  - Masalah: kalau tidak ada paket aktif di database, halaman depan menampilkan `FALLBACK_PLANS` dengan harga Rp350.000, Rp890.000, dan Rp3.200.000. Klik paket lalu gagal.
  - Perbaikan: tampilkan pesan "paket belum tersedia" saat database kosong, atau sembunyikan bagiannya.
  - Kalau dilewati: pengunjung menganggap harga itu resmi, lalu kecewa.

## Nice to have

- [ ] **13. Kode dev ikut ke produksi**
  - File: `src/app/api/dev/simulate-payment/route.ts`, tombol "Simulasi Lunas" di `MembershipSection.tsx` dan `TrainerBookingSection.tsx`, `src/lib/env.ts` (baris 20–31)
  - Masalah: route dev sudah diblokir di produksi, jadi aman. Tapi kalau `NODE_ENV` tidak `production`, kunci QR dev dipakai, dan kunci itu bisa ditebak.
  - Perbaikan: hapus route dev sebelum deploy, atau pastikan `NODE_ENV` benar.

- [ ] **14. Dua membership PENDING bisa menumpuk**
  - File: `src/lib/payment/checkout.ts` (`pendingMembershipFor`)
  - Masalah: pilih dua paket berbeda, lalu dua membership PENDING ada. Cron baru membersihkannya besok.
  - Perbaikan: batasi satu PENDING per member.

- [ ] **15. Cuti dan booking bisa lolos bersamaan**
  - File: `src/app/api/trainers/schedule/route.ts` (POST), `src/app/api/bookings/route.ts`
  - Masalah: keduanya cek dulu, lalu insert, tanpa kunci. Dua request bersamaan bisa lolos. Kemungkinannya kecil untuk satu gym.
  - Perbaikan: kunci baris trainer di dalam transaksi.

- [ ] **16. Index hilang untuk notifikasi admin**
  - File: tabel `payments` (tidak ada index di `paid_at` atau `updated_at`)
  - Masalah: `getAdminNotifications` berjalan tiap 60 detik per tab admin.
  - Perbaikan: tambahkan index `(status, paid_at)` dan `(status, updated_at)` kalau data sudah ribuan baris.

- [ ] **17. Aturan jam ditulis dua kali**
  - File: `src/lib/trainer-schedule.ts` (baris 6), `src/app/api/trainers/schedule/bulk/route.ts` (baris 9)
  - Masalah: regex jam sama di dua tempat.
  - Perbaikan: pakai satu.

## Catatan pengerjaan 2026-12-18

- 1: batal booking yang belum dibayar menutup pesanannya di Midtrans (sebisanya, tidak menghalangi batal) dan mengosongkan `holdExpiresAt`. Webhook tidak menghidupkan lagi booking tanpa hold; pembayaran telat masuk refund.
- 2: hapus akun ditolak (409) kalau masih ada membership aktif, sesi mendatang, atau pembayaran terbuka. Tunai dari akun terhapus tidak tampil dan tidak bisa dikonfirmasi.
- 3: harga paket wajib bulat. Nominal pesanan juga dibulatkan saat disimpan.
- 4: ubah jadwal (satu trainer atau massal) ditolak kalau sesi berbayar/ditahan jadi di luar jam kerja.
- 5: "Bayar Ulang" yang memakai halaman bayar lama tidak memperpanjang hold. Pembayaran baru memperpanjang hold, paling lama 30 menit sejak booking dibuat.
- 6: satu member tidak bisa punya dua sesi di jam yang sama (dicek di aplikasi, member dikunci). Jalur "hidupkan lagi" di webhook juga mengecek ini.
- 7: cron tidak membatalkan membership PENDING selama masih ada pembayaran UNPAID yang belum lewat batas, tunai maupun online.
- 8: "Sudah direfund" wajib catatan. Jumlah, waktu, id admin, dan catatan disimpan di `rawPayload.refund` (tanpa migrasi).
- 9: kartu "Pemberitahuan" di dashboard: refund diproses/selesai, sesi dibatalkan gym, membership habis ≤ 7 hari. `PaymentWatcher` memantau 15 menit. Email tidak dibuat.
- 11: rate limit di memori untuk daftar akun (5 kali per 10 menit per IP). Login langsung ke Supabase, check-in hanya admin, webhook dicek tanda tangannya.
- 12: paket contoh dihapus; kalau belum ada paket, tampil pesan "belum tersedia".

## Lean

Sekitar 100 baris bisa dihapus (data contoh di landing dan route dev). Tidak ada dependensi yang bisa dihapus.

## Belum diperiksa

- Tidak menjalankan tes atau aplikasinya.
- Tampilan UI tidak dibaca penuh. `AdminOperations.tsx` dan `schedule-import.ts` hanya dibaca sebagian.
- Midtrans dan database tidak dicek langsung.
- Migrasi 0003 dan 0004 hanya dicari lewat grep.

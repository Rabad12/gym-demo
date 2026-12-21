# Pembayaran Membership: Tunai dan Popup Snap — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bagian 1: member bisa minta bayar tunai di tempat untuk membership, dan admin menerima atau menolaknya dari panel admin, dalam batas 15 menit. Bagian 2 (popup Snap di dashboard) punya rencana tugas sendiri di bagian paling bawah, dan sudah dibangun juga.

**Perubahan saat dibangun (2026-12-17, disetujui pemilik):** kartu pilih pembayaran muncul sebelum order dibuat, jadi tunai bisa dipilih tanpa menunggu order Midtrans habis 15 menit. `POST /api/memberships/cash` karena itu juga menerima `planId`. `/api/payments/sync` menjawab order tunai dari database sendiri, supaya popup "Pembayaran berhasil" muncul. Saat pesanan Midtrans masih berjalan, tombol "Bayar tunai di tempat" diganti "Batalkan pembayaran" (`DELETE /api/memberships/checkout/{paymentId}`). Pembatalan ini mengecek gateway dulu, jadi pembayaran yang sudah masuk tidak dibatalkan, lalu membatalkan pesanan di Midtrans (`POST /v2/{order_id}/cancel`). Tab "Konfirmasi Tunai" (`/admin/tunai`) selalu tampil di menu admin.

**Architecture:** Permintaan tunai disimpan sebagai payment UNPAID dengan `paymentMethod = "CASH"` dan `expiresAt` 15 menit. Konfirmasi admin memakai `processPaymentWebhook` yang sudah ada, jadi aktivasi membership tetap lewat satu jalur. Logika server di `src/lib/payment/cash.ts`; status murni di `cash-status.ts` supaya bisa dipakai komponen klien.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 6 (PostgreSQL), Zod, Vitest 5, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-17-membership-tunai-design.md` (untuk Bagian 1). Desain popup Snap (Bagian 2) sudah digabung ke file ini; file terpisahnya dihapus.

## Global Constraints

- Font Poppins saja (CLAUDE.md rule 1). Jangan tambah font.
- Jangan `git commit` dan jangan `git push` (CLAUDE.md rule 2). Rencana ini tidak punya langkah commit; perubahan dibiarkan di working tree.
- Tidak ada migrasi database. Pakai `paymentMethod` (teks) dengan nilai `CASH`.
- Batas tunai: `CASH_REQUEST_MINUTES = 15`, dihitung dari `expiresAt`.
- Tunai hanya diterima di tempat. Sistem tidak memeriksa lokasi member.
- Di luar lingkup Bagian 1: booking trainer tunai, dan popup Snap (Bagian 2, belum disetujui).
- Pesan error dan UI dalam Bahasa Indonesia.
- Cron berjalan sekali sehari (`vercel.json`: `0 17 * * *`). Batas 15 menit ditegakkan saat konfirmasi dan saat daftar admin, tidak hanya oleh cron.

## Review Focus

1. Member klik "Bayar tunai di tempat" dua kali → hanya satu permintaan. (Task 2, test a)
2. Permintaan sudah lewat 15 menit tapi cron belum jalan → admin tidak bisa menerimanya dan tidak melihatnya di daftar. (Task 4, tests a dan f)
3. Admin klik "Terima tunai" dua kali → membership aktif sekali, klik kedua ditolak 409. (Task 4, test d)
4. Member sudah bayar lewat Midtrans → permintaan tunai tidak bisa dibuat (Task 2, test b), dan kalau tetap diterima setelah membership aktif, ditolak (Task 4, test b).
5. Membership dibuat lebih awal dari permintaan tunai → cron tidak membatalkannya selama permintaan berlaku. (Task 3, test a)

---

### Task 1: Batas 15 menit dan status permintaan tunai

**Files:**
- Modify: `src/lib/env.ts` (tambah konstanta)
- Create: `src/lib/payment/cash-status.ts`
- Test: `src/lib/__tests__/cash-status.test.ts`

**Interfaces:**
- Produces: `CASH_REQUEST_MINUTES: number` (= 15) dari `@/lib/env`; `isCashRequestOpen(p: { paymentMethod: string | null; status: PaymentStatus; expiresAt: Date | string }, now: Date): boolean` dari `@/lib/payment/cash-status`. File ini tidak boleh mengimpor Prisma client, karena komponen klien memakainya.

- [ ] **Step 1: Tulis tes yang gagal**

Tes `isCashRequestOpen` dengan empat kasus:
- `true`: paymentMethod `"CASH"`, status `UNPAID`, expiresAt 1 menit lagi.
- `false`: expiresAt 1 menit yang lalu.
- `false`: paymentMethod `null` (pembayaran Midtrans).
- `false`: status `PAID`.

- [ ] **Step 2: Jalankan dan pastikan gagal**

Run: `npx vitest run src/lib/__tests__/cash-status.test.ts`
Expected: FAIL, modul belum ada.

- [ ] **Step 3: Implementasi**

Tambah `export const CASH_REQUEST_MINUTES = 15;` di `src/lib/env.ts` di samping `PAYMENT_WINDOW_MINUTES`. Buat `cash-status.ts` berisi `isCashRequestOpen`, yang mengembalikan true hanya kalau tiga syarat terpenuhi: CASH, UNPAID, dan `new Date(expiresAt) > now`.

- [ ] **Step 4: Jalankan dan pastikan lulus**

Run: `npx vitest run src/lib/__tests__/cash-status.test.ts`
Expected: PASS, 4 tes.

---

### Task 2: Member minta dan membatalkan permintaan tunai

**Files:**
- Create: `src/lib/payment/cash.ts` (requestCash, cancelCashRequest)
- Modify: `src/lib/payment/checkout.ts` (`openPaymentFor` menolak membership yang punya permintaan tunai terbuka)
- Create: `src/app/api/memberships/cash/route.ts` (POST)
- Create: `src/app/api/memberships/cash/[paymentId]/route.ts` (DELETE)
- Test: `src/lib/__tests__/cash-payment.test.ts` (baru), `src/lib/__tests__/payment-orders.test.ts` (tambah satu tes)

**Interfaces:**
- Consumes: `CASH_REQUEST_MINUTES`; `newOrderId` dan `openPaymentFor` dari `checkout.ts`; `ClientError` dari `@/lib/errors`; `isCashRequestOpen` dari `cash-status.ts`.
- Produces:
  - `requestCash(tx: Prisma.TransactionClient, opts: { userId: string; userMembershipId: string; now: Date }): Promise<Payment>`
  - `cancelCashRequest(tx: Prisma.TransactionClient, opts: { userId: string; paymentId: string; now: Date }): Promise<void>`

Aturan `requestCash`, dalam satu transaksi, dengan `tx.user.update` untuk mengunci member (sama seperti checkout):
- Membership harus milik user dan berstatus PENDING. Kalau tidak: `ClientError("Membership tidak ditemukan.", 404)`.
- Kalau sudah ada payment CASH yang terbuka (UNPAID, `expiresAt > now`): kembalikan payment itu. Ini yang membuat klik ganda aman.
- Kalau ada payment non-CASH yang UNPAID dan `expiresAt > now`: `ClientError("Pembayaran Midtrans masih berjalan. Tunggu sampai kedaluwarsa atau selesaikan dulu.", 409)`.
- Selain itu buat payment: `referenceType: "MEMBERSHIP"`, `userMembershipId`, `amount: membership.snapshotPrice`, `orderId: newOrderId("MEM")`, `idempotencyKey: crypto.randomUUID()`, `status: "UNPAID"`, `paymentMethod: "CASH"`, `expiresAt: now + CASH_REQUEST_MINUTES menit`.

Aturan `cancelCashRequest`: payment harus milik user, `paymentMethod = "CASH"`, dan UNPAID. Kalau tidak: 404. Lalu status menjadi `EXPIRED`. Membership tidak disentuh, jadi tetap PENDING dan member bisa bayar lewat Midtrans.

Aturan `openPaymentFor` (untuk referenceType MEMBERSHIP): kalau ada payment CASH UNPAID dengan `expiresAt > now` untuk membership ini, lempar `ClientError("Ada permintaan bayar tunai yang sedang berjalan. Batalkan dulu atau tunggu admin.", 409)`. Ini juga menutup jalur "Bayar Ulang" di `/api/payments/retry`, karena route itu memakai `openPaymentFor`.
- Pengecekan ini harus diletakkan **sebelum** `tx.payment.findFirst` di `checkout.ts` (sekitar baris 34), yang mencari payment UNPAID tanpa memfilter `paymentMethod`. Tanpa urutan ini, payment CASH yang masih berjalan tanpa `checkoutUrl` akan dianggap "sedang disiapkan" dalam 30 detik pertama, atau setelah itu diabaikan dan payment Midtrans baru dibuat sementara permintaan tunai masih aktif.

Route POST: `requireUser`, zod `{ userMembershipId: z.string().uuid() }`, lalu `prisma.$transaction(tx => requestCash(...))`. Balas 201 `{ payment: { id, expiresAt } }`.
Route DELETE: `requireUser`, lalu `prisma.$transaction(tx => cancelCashRequest(...))`. Balas 200 `{ ok: true }`.

- [ ] **Step 1: Tulis tes yang gagal (cash-payment.test.ts)**

Pakai pola mock di `payment-orders.test.ts`: objek `db` dengan `vi.fn()`, dan `$transaction` memanggil `fn(db)`.
- a. `requestCash returns the same open request on a second call`: `payment.findFirst` mengembalikan payment CASH terbuka; `payment.create` tidak dipanggil.
- b. `requestCash refuses while a Midtrans payment is open`: `findFirst` pertama kosong, kedua mengembalikan payment non-CASH UNPAID; harapkan `ClientError` dengan status 409.
- c. `requestCash creates a CASH payment that expires in 15 minutes`: `create` dipanggil dengan `paymentMethod: "CASH"` dan `expiresAt` = now + 15 menit.
- d. `requestCash rejects another member's membership`: `userMembership.findFirst` kosong, status 404.
- e. `cancelCashRequest expires the payment and leaves the membership pending`: `payment.update` dengan `status: "EXPIRED"`; `userMembership.update` tidak dipanggil.
- f. (di `payment-orders.test.ts`) `openPaymentFor refuses a membership with an open cash request`: CASH UNPAID dengan `createdAt` 60 detik lalu dan tanpa `checkoutUrl`; harapkan 409, dan `payment.create` tidak dipanggil.

- [ ] **Step 2: Jalankan dan pastikan gagal**

Run: `npx vitest run src/lib/__tests__/cash-payment.test.ts src/lib/__tests__/payment-orders.test.ts`
Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasi** sesuai aturan di atas. Badan fungsi dibiarkan ke implementer; signature dan aturan sudah ditentukan.

- [ ] **Step 4: Jalankan dan pastikan lulus**

Run: `npx vitest run src/lib/__tests__/cash-payment.test.ts src/lib/__tests__/payment-orders.test.ts`
Expected: PASS semua.

---

### Task 3: Cron tidak membatalkan permintaan tunai yang masih berlaku

**Files:**
- Modify: `src/app/api/cron/expire/route.ts` (filter `abandonedCheckouts`)
- Test: `src/lib/__tests__/payment-orders.test.ts` (tes cron yang sudah ada)

**Interfaces:**
- Consumes: relasi `payments` di `UserMembership`.

Perubahan: di `abandonedCheckouts`, tambahkan ke `where`:
`payments: { none: { paymentMethod: "CASH", status: "UNPAID", expiresAt: { gt: now } } }`

- [ ] **Step 1: Tulis tes yang gagal**
- a. `cron leaves a pending membership alone while its cash request is open`: argumen `updateMany` untuk `abandonedCheckouts` (yang memakai `status: "PENDING"`) memuat `payments.none` dengan `paymentMethod: "CASH"` dan `expiresAt.gt` sama dengan `now`.
- b. Tes cron yang sudah ada (401 tanpa secret, kedaluwarsa UNPAID) tetap lulus.

- [ ] **Step 2: Jalankan dan pastikan gagal**

Run: `npx vitest run src/lib/__tests__/payment-orders.test.ts`
Expected: FAIL pada tes a.

- [ ] **Step 3: Implementasi** filter di atas.

- [ ] **Step 4: Jalankan dan pastikan lulus**

Run: `npx vitest run src/lib/__tests__/payment-orders.test.ts`
Expected: PASS semua.

---

### Task 4: Admin menerima atau menolak permintaan tunai

**Files:**
- Modify: `src/lib/payment/cash.ts` (confirmCash, rejectCash, listOpenCashRequests)
- Create: `src/app/api/admin/cash-payments/[paymentId]/confirm/route.ts` (POST)
- Create: `src/app/api/admin/cash-payments/[paymentId]/cancel/route.ts` (POST)
- Test: `src/lib/__tests__/cash-payment.test.ts` (tambah)

**Interfaces:**
- Consumes: `processPaymentWebhook` dan `WebhookProcessResult` dari `@/lib/payment/webhook`; `isCashRequestOpen`; `requireRole` dari `@/lib/auth`; `Role` dari `@prisma/client`.
- Produces:
  - `confirmCash(opts: { paymentId: string; adminId: string; now: Date }): Promise<WebhookProcessResult>`. Bukan di dalam transaksi, karena `processPaymentWebhook` membuka transaksinya sendiri.
  - `rejectCash(opts: { paymentId: string; now: Date }): Promise<void>`
  - `listOpenCashRequests(now: Date): Promise<CashRequestRow[]>` dengan `CashRequestRow = { paymentId: string; memberName: string; planName: string; amount: number; requestedAt: Date; expiresAt: Date }`, diurutkan dari yang paling lama.

Aturan `confirmCash`, dalam urutan ini:
1. Cari payment beserta membership dan user. Tidak ada: 404 "Permintaan tidak ditemukan."
2. Kalau bukan CASH atau bukan UNPAID: 409 "Permintaan tunai ini sudah tidak aktif."
3. Kalau `expiresAt <= now`: 409 "Permintaan tunai sudah lewat 15 menit."
4. Kalau membership bukan PENDING: 409 "Membership sudah aktif atau dibatalkan. Cek refund."
5. Panggil `processPaymentWebhook` dengan `{ orderId, gatewayTransactionId: null, paymentMethod: "CASH", mappedStatus: "PAID", grossAmount: Number(payment.amount), paidAt: now, rawPayload: { source: "cash", confirmedBy: adminId, confirmedAt: now.toISOString() } }`.
6. Kalau `result.alreadyProcessed`: 409 "Permintaan ini sudah diproses."
7. Kalau `result.status === "REFUND_NEEDED"`: 409 "Membership sudah aktif lewat pembayaran lain. Cek refund."
8. Selain itu kembalikan result.

Aturan `rejectCash`: dalam transaksi, payment harus CASH dan UNPAID (kalau tidak: 409). Payment menjadi `EXPIRED`, dan membership PENDING menjadi `CANCELLED`.

Aturan `listOpenCashRequests`: payment CASH, UNPAID, `expiresAt > now`, membership PENDING. Nama member dari `user.fullName`, nama paket dari `plan.name`.

Route confirm: `requireRole([Role.ADMIN])`, lalu `confirmCash` dengan `adminId = admin.id`. Balas 200 `{ status }`.
Route cancel: `requireRole([Role.ADMIN])`, lalu `rejectCash`. Balas 200 `{ ok: true }`.

- [ ] **Step 1: Tulis tes yang gagal (cash-payment.test.ts)**
- a. `confirmCash rejects an expired request and never calls processPaymentWebhook`: `expiresAt` 1 menit lalu, harapkan 409 dan `processPaymentWebhook` tidak dipanggil.
- b. `confirmCash rejects when the membership is no longer PENDING`: membership ACTIVE, harapkan 409.
- c. `confirmCash sends a CASH PAID event with the stored amount and the admin id`: argumen `processPaymentWebhook` memuat `paymentMethod: "CASH"`, `mappedStatus: "PAID"`, `grossAmount` sama dengan `amount` tersimpan, dan `rawPayload.confirmedBy` sama dengan id admin.
- d. `a second confirm is refused`: `processPaymentWebhook` mengembalikan `alreadyProcessed: true`, harapkan 409.
- e. `confirmCash turns a refund result into a 409 that mentions the refund`: hasil `REFUND_NEEDED` menghasilkan 409 dengan pesan yang memuat "refund".
- f. `listOpenCashRequests leaves out expired and non-pending requests`: data campuran, hanya yang terbuka dan PENDING yang kembali.
- g. Route admin: role MEMBER mendapat 403 (`requireRole` di-mock seperti di `routes.test.ts`).

- [ ] **Step 2: Jalankan dan pastikan gagal**

Run: `npx vitest run src/lib/__tests__/cash-payment.test.ts`
Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasi** sesuai aturan di atas.

- [ ] **Step 4: Jalankan dan pastikan lulus**

Run: `npx vitest run src/lib/__tests__/cash-payment.test.ts`
Expected: PASS semua.

---

### Task 5: Panel "Menunggu pembayaran tunai" di /admin

**Files:**
- Create: `src/components/admin/CashPaymentsPanel.tsx` (client)
- Modify: `src/app/admin/page.tsx` (tambah `listOpenCashRequests(now)` ke `Promise.all`, render panel di atas bagian "Perlu refund manual")

**Interfaces:**
- Consumes: `CashRequestRow` dari Task 4. Di props, `requestedAt` dan `expiresAt` dikirim sebagai string ISO.
- Produces: `CashPaymentsPanel({ requests }: { requests: { paymentId: string; memberName: string; planName: string; amount: number; requestedAt: string; expiresAt: string }[] })`

Perilaku: tiap baris menampilkan nama, paket, nominal (format rupiah yang sudah ada), jam diminta, dan "Berlaku sampai {jam WIB}" (pakai `formatJakartaDateTime`). Tombol "Terima tunai" memanggil `POST /api/admin/cash-payments/{id}/confirm`, dan "Tolak" memanggil `POST .../cancel`. Saat sukses: `router.refresh()`. Saat gagal: tampilkan `error` dari JSON respons. Bagian hanya tampil kalau daftar tidak kosong, sama seperti bagian refund.

- [ ] **Step 1: Implementasi** komponen dan wiring di `page.tsx`.

- [ ] **Step 2: Cek tipe dan lint**

Run: `npx tsc --noEmit` lalu `npx eslint src/components/admin/CashPaymentsPanel.tsx src/app/admin/page.tsx`
Expected: keduanya keluar dengan kode 0.

- [ ] **Step 3: Cek manual** (butuh login admin di localhost): bagian muncul kalau ada permintaan, dan tombolnya berjalan. Tidak ada tes otomatis untuk komponen ini, karena proyek belum punya jsdom.

---

### Task 6: Tombol dan status tunai di kartu membership member

**Files:**
- Modify: `src/components/dashboard/MembershipSection.tsx` (tipe `latestPayment` ditambah `paymentMethod` dan `expiresAt`; aksi PENDING)
- Modify: `src/app/dashboard/page.tsx` (mapping `latestPayment` ditambah kedua field)

**Interfaces:**
- Consumes: `isCashRequestOpen` (Task 1); `POST /api/memberships/cash` dan `DELETE /api/memberships/cash/{paymentId}` (Task 2); `formatJakartaDateTime`.
- Produces: tidak ada API baru.

Perilaku pada membership PENDING:
- Kalau `isCashRequestOpen(latestPayment, now)`: tampilkan "Menunggu pembayaran tunai di meja. Tunjukkan ke admin. Berlaku sampai {jam}." dan tombol "Batalkan permintaan". Tombol Midtrans disembunyikan.
- Kalau tidak: tombol Midtrans yang sudah ada tetap tampil, dan "Bayar tunai di tempat" muncul di sampingnya.
- Setelah POST atau DELETE sukses: `router.refresh()`. Error ditampilkan lewat pola `feedback` yang sudah dipakai di komponen ini.

- [ ] **Step 1: Implementasi** perubahan di dua file. `isCashRequestOpen` menerima `Date | string`, jadi `expiresAt` ISO bisa langsung dipakai.

- [ ] **Step 2: Cek tipe dan lint**

Run: `npx tsc --noEmit` lalu `npx eslint src/components/dashboard/MembershipSection.tsx src/app/dashboard/page.tsx`
Expected: kode 0.

- [ ] **Step 3: Cek manual** dengan akun member di localhost: klik "Bayar tunai di tempat", kartu berubah jadi menunggu; "Batalkan permintaan" mengembalikan tombol Midtrans. Font tetap Poppins.

---

### Task 7: Verifikasi akhir

- [ ] **Step 1: Semua tes**

Run: `npx vitest run`
Expected: semua lulus. Jumlahnya lebih banyak dari 81 (angka sebelumnya).

- [ ] **Step 2: Tipe dan lint**

Run: `npx tsc --noEmit` dan `npx eslint src/lib/payment src/app/api/memberships src/app/api/admin src/app/api/cron src/components/admin src/components/dashboard src/app/admin/page.tsx src/app/dashboard/page.tsx`
Expected: kode 0.

- [ ] **Step 3: Alur manual di localhost** (butuh akun member dan admin):
1. Member minta tunai, lalu admin melihatnya di `/admin`.
2. Admin terima, lalu membership jadi ACTIVE di dashboard member.
3. Buat permintaan kedua, lalu tunggu lewat 15 menit (atau ubah `expiresAt` di DB dev). Admin tidak bisa menerimanya, dan baris itu hilang dari daftar.
4. Tidak ada commit. Perubahan tetap di working tree.

---

## Self-Review

- **Cakupan spec:** Desain 1 (Task 2), 2 (Task 3), 3 (Task 4 dan 5), 4 (Task 6), 5 (tes di setiap task). Keputusan: 15 menit (Task 1), tunai hanya di tempat (tanpa pemeriksaan lokasi, sesuai keputusan), harga paket (Task 4), tolak (Task 4), member batalkan sendiri (Task 2), tanpa migrasi (Global).
- **Tipe konsisten:** `isCashRequestOpen` (Task 1) dipakai di Task 2 dan 6. `requestCash` dan `cancelCashRequest` (Task 2) dipakai route member. `confirmCash`, `rejectCash`, `listOpenCashRequests`, dan `CashRequestRow` (Task 4) dipakai di Task 5.
- **Selisih dari spec:** spec menulis bahwa batas dijalankan cron. Cron berjalan sekali sehari, jadi batas 15 menit juga ditegakkan saat konfirmasi (Task 4) dan saat daftar admin (Task 4). Ini perubahan kecil dari teks spec, dan perlu disampaikan ke pemilik.
- **Proporsi:** rencana ini berisi aturan dan signature, bukan badan fungsi. Badan fungsi dibiarkan ke implementer.

---

# Bagian 2: Popup Snap di dashboard (desain)

Tanggal: 2026-12-17
Status: kode dibangun dengan pilihan (a) (menurut catatan sebelumnya). Pilihan baru (b) dipilih 2026-12-17, belum dibangun, menunggu persetujuan desain (b). Popup aktif setelah client key diisi; sebelum itu tetap pindah halaman.
Ukuran: sedang (1 komponen klien baru, perubahan di 3 tombol bayar, tes)

## Tujuan

Member membayar lewat Midtrans tanpa meninggalkan dashboard. Jendela pembayaran Midtrans (Snap) terbuka di atas dashboard, dengan metode yang sama seperti sekarang (QRIS, GoPay, VA, dan lainnya). Opsi tunai ada di Bagian 1 dan akan jadi tombol di sebelah "Bayar Online".

## Di luar lingkup

- QR dan nomor VA yang ditampilkan sendiri oleh dashboard (Core API).
- Perubahan cron, skema database, dan alur webhook.
- Produksi. Sekarang hanya sandbox.

## Anti-tujuan

- Status "lunas" tidak boleh ditentukan oleh browser. Callback dari popup hanya dipakai untuk menampilkan pesan. Status tetap dari sync server atau webhook.

## Batasan

- Butuh **client key sandbox** dari dashboard Midtrans (kunci publik, bukan server key). Disimpan sebagai `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` di `.env`.
- Snap.js dimuat dari `https://app.sandbox.midtrans.com/snap/snap.js` untuk sandbox.
- Pembuatan transaksi sudah mengembalikan `token` dari Midtrans. Hanya saja token itu belum dipakai; yang dipakai sekarang `redirectUrl`.
- Untuk "Bayar Ulang" (payment yang masih terbuka), jawaban server hanya berisi `redirectUrl` yang tersimpan. Token diambil dari URL itu (`.../redirection/{token}`), jadi tidak perlu kolom baru.

## Pendekatan

- **A. Popup Snap di dashboard.** Dipilih.
- B. QR dan VA buatan kita sendiri. Ditolak untuk sekarang: lebih banyak kode dan penanganan kedaluwarsa sendiri.
- C. Tetap pindah halaman. Ditolak: member tetap meninggalkan dashboard.

## Desain

### 1. Muat Snap.js

- Komponen klien kecil memuat Snap.js lewat `next/script` dengan atribut `data-client-key`, sekali per halaman dashboard.

### 2. Tombol bayar

- Membership (`MembershipSection`) dan booking trainer (`TrainerBookingSection`) memanggil `window.snap.pay(token, callbacks)`, bukan `window.location.assign(redirectUrl)`.
- Token diambil dari jawaban checkout (`checkout.token`). Jika token kosong (mode mock), pakai redirect seperti sekarang.
- "Bayar Ulang" memakai token dari `checkoutUrl` yang tersimpan (lihat Batasan).

### 3. Callback

- `onSuccess` dan `onPending`: tutup popup, tampilkan "Pembayaran diterima, sedang dicek", lalu `router.refresh()`. Notifikasi lunas tetap dari `PaymentWatcher`, yang sekarang memanggil sync.
- `onClose`: tetap di dashboard. Tampilkan "Pembayaran belum selesai. Bisa dilanjutkan dari kartu ini." Order tetap UNPAID.
- `onError`: tampilkan pesan error dan tetap di dashboard.

### 4. Keamanan

- Callback tidak mengubah status di database. Setelah popup selesai, browser hanya meminta refresh dan sync. Status "lunas" tetap datang dari server.

### 5. Tes

- Tombol bayar memanggil `snap.pay` dengan token dari jawaban checkout.
- Token kosong memakai redirect.
- "Bayar Ulang" mengambil token dari `checkoutUrl`.
- Callback `onClose` tidak mengubah status di server (tidak ada panggilan yang mengubah status).
- Uji manual di sandbox: popup terbuka, QRIS atau GoPay bisa dipilih, dan notifikasi lunas muncul setelah pembayaran.

### 6. Tampilan kartu pilih pembayaran (masukan baru, belum disetujui)

Acuan: screenshot "Pilih Pembayaran" dari Midtrans. Yang diambil susunannya: langkah bernomor dari atas ke bawah (langkah 3 adalah "Pilih Pembayaran"), garis pemisah, dan grup yang bisa dibuka. Warna navy di screenshot tidak dipakai. Warna, font, dan komponen tetap mengikuti yang sudah ada di proyek (`Card`, Poppins, aksi utama lime). Semua label dan nama metode memakai teks; logo belum dipakai.

Langkah di dalam kartu, urut dari atas ke bawah:
1. **Pesanan.** Nama paket (atau trainer dan jadwal sesi) dan harga. Hanya tampilan.
2. **Waktu bayar.** "Selesaikan sebelum {jam}", yaitu 15 menit dari pembuatan pembayaran. Hanya tampilan.
3. **Pilih Pembayaran.** Judul dengan ikon kecil, lalu garis pemisah, lalu baris berikut:
   - "Bayar Online": baris utama, posisinya seperti baris "Scan QRIS" di acuan. Tombol ini membuka popup Snap.
   - "E-Wallet", "Virtual Account", dan "Convenience Store": bisa dibuka. Saat dibuka, menampilkan nama metodenya sebagai teks (contoh E-Wallet: OVO, DANA, LinkAja, ShopeePay, GoPay).
   - "Tunai di tempat": mengikuti Bagian 1, dengan tombol "Ajukan tunai".

Tempat kartu: muncul inline di bawah paket atau sesi yang sedang dibayar, setelah member menekan tombol bayar yang sudah ada ("Bayar Paket" atau pesan sesi trainer). Kartu tidak menggantikan tombol apa pun. Tombol di kartu PENDING ("Bayar Ulang" dan "Bayar tunai di tempat") tetap di tempatnya seperti rencana Bagian 1 Task 6, dan "Bayar Ulang" tetap langsung membuka popup Snap. (Keputusan saya. Usulan sebelumnya, kartu menggantikan tombol, ditolak.)

Pilihan (dipilih: b):
- **(a) Grup hanya info.** Semua metode tetap dipilih di popup Midtrans. Tidak perlu ubah server. Tidak dipilih.
- **(b) Tiap grup membuka popup dengan metode itu saja.** (Dipilih 2026-12-17.) Perlu server mengirim `enabled_payments` saat membuat transaksi. Setiap pilihan kemungkinan butuh order ID baru, karena Midtrans biasanya menolak order ID yang sama dipakai dua kali (perlu dicek di sandbox). Perubahannya ke `createMidtransCheckout` dan alur payment.

## Keputusan

### Milik Anda (perlu sebelum dibangun)

1. **Client key sandbox** dari dashboard Midtrans (Settings → Access Keys). Cukup kirim di chat, tidak perlu dipasang saya. Saya tidak akan menampilkannya di mana pun selain `.env`.
2. **Persetujuan desain** ini.

### Keputusan saya (bisa diubah)

- Pesan di tiap callback seperti tertulis di bagian 3.
- Redirect tetap dipakai sebagai cadangan kalau token kosong.
- Token untuk "Bayar Ulang" diambil dari `checkoutUrl`, bukan dari kolom baru.

## Yang diserahkan ke implementasi

- Gaya popup dan pesan mengikuti komponen yang sudah ada.

## Temuan dari pengecekan kode

- **Mode mock** (tanpa kunci Midtrans): `checkout` berisi `gateway: "mock"`, `token: "mock-snap-{orderId}"`, dan `redirectUrl: null`. Snap tidak boleh dipanggil di mode ini. Sekarang tombol tidak melakukan apa-apa selain menampilkan feedback; itu harus tetap begitu.
- **Jalur reused** (Bayar Ulang dan checkout ulang): `gateway: "midtrans"`, `token: null`, `redirectUrl` = `checkoutUrl` yang tersimpan. Token harus diambil dari URL itu.
- Membership (`/api/memberships/checkout`, `/api/payments/retry`) dan booking (`/api/bookings`) memakai bentuk `checkout` yang sama: `{ gateway, token, redirectUrl, expiresAt }`.
- Tidak ada Content-Security-Policy di repo, jadi script dari domain Midtrans tidak perlu di-whitelist.
- `.env.example` belum punya `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`.
- Komentar di kode "same tab: popups after an await are blocked on mobile" tidak berlaku untuk Snap. Snap membuka overlay di halaman yang sama, bukan `window.open`.
- Kunci client (`NEXT_PUBLIC_`) boleh ada di browser. Server key tidak boleh masuk ke kode klien atau ke `NEXT_PUBLIC_`.

## Rencana tugas (Bagian 2)

**Goal:** Pembayaran Midtrans membuka popup Snap di dashboard, dan member tidak pindah halaman.

**Architecture:** Helper murni di `src/lib/payment/snap.ts` (dites di Node, tanpa jsdom). Script Snap dimuat sekali di dashboard. Tombol bayar memanggil `window.snap.pay` dan kembali ke redirect kalau Snap belum siap. Callback hanya menampilkan pesan dan me-refresh halaman. Status tetap dari sync server.

**Global Constraints (Bagian 2):** semua aturan Bagian 1, plus client key hanya lewat `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`. Snap dimuat hanya di dashboard.

**Review Focus (Bagian 2):**
1. Mode mock (tanpa kunci) → tidak ada popup dan tidak ada redirect ke URL kosong. (B1, test `snapTokenForCheckout` mock)
2. "Bayar Ulang" dengan URL tersimpan dalam format tak terduga → tidak ada token, jadi jatuh ke redirect. (B1, test `snapTokenFromRedirect` format lain)
3. Client key kosong, atau key sandbox dipakai di production (atau sebaliknya) → script yang benar atau tidak dimuat sama sekali. (B1, test `snapScriptUrl`)
4. `window.snap` belum termuat (script lambat atau diblokir) → tombol tidak error, lalu redirect. (B3, test payWithSnap tanpa `window.snap`)
5. Popup ditutup tanpa bayar → tidak ada panggilan ke server yang mengubah status. (B3, test onClose tidak memanggil fetch)

### Task B1: Helper murni Snap

**Files:**
- Create: `src/lib/payment/snap.ts`
- Test: `src/lib/__tests__/snap.test.ts`

**Interfaces:**
- Produces:
  - `export type SnapOutcome = "success" | "pending" | "error" | "close"`
  - `snapScriptUrl(clientKey: string | undefined): string | null`. Kosong atau undefined → `null`. Diawali `SB-` → `https://app.sandbox.midtrans.com/snap/snap.js`. Selain itu → `https://app.midtrans.com/snap/snap.js`.
  - `snapTokenFromRedirect(redirectUrl: string): string | null`. Ambil segmen setelah `redirection` di path URL. Tidak ada, atau URL tidak valid → `null`. (Asumsi format `.../snap/v4/redirection/{token}`; dicek di sandbox pada B4.)
  - `snapTokenForCheckout(checkout: { gateway?: string; token?: string | null; redirectUrl?: string | null }): string | null`. Kalau `gateway !== "midtrans"` → `null`. Kalau `token` ada → token itu. Selain itu → `snapTokenFromRedirect(redirectUrl ?? "")`.
  - `snapOutcomeMessage(outcome: SnapOutcome): string`. `success` dan `pending` → "Pembayaran diterima, sedang dicek." `close` → "Pembayaran belum selesai. Bisa dilanjutkan dari kartu ini." `error` → "Pembayaran gagal dibuka. Coba lagi."

- [ ] **Step 1: Tulis tes yang gagal (snap.test.ts)**
- a. `snapScriptUrl("SB-Mid-client-abc")` → URL sandbox.
- b. `snapScriptUrl("Mid-client-abc")` → URL production.
- c. `snapScriptUrl("")` dan `snapScriptUrl(undefined)` → `null`.
- d. `snapTokenFromRedirect("https://app.sandbox.midtrans.com/snap/v4/redirection/tok-123")` → `"tok-123"`.
- e. `snapTokenFromRedirect("https://example.com/lain")` → `null`. Dan `snapTokenFromRedirect("bukan url")` → `null`.
- f. `snapTokenForCheckout({ gateway: "mock", token: "mock-snap-x", redirectUrl: null })` → `null`.
- g. `snapTokenForCheckout({ gateway: "midtrans", token: null, redirectUrl: "https://app.sandbox.midtrans.com/snap/v4/redirection/tok-9" })` → `"tok-9"`.
- h. `snapOutcomeMessage("close")` sama dengan teks di atas (persis).

- [ ] **Step 2: Jalankan dan pastikan gagal**

Run: `npx vitest run src/lib/__tests__/snap.test.ts`
Expected: FAIL, modul belum ada.

- [ ] **Step 3: Implementasi** di `src/lib/payment/snap.ts`, sesuai signature di atas. Tidak ada import dari Prisma atau `server-only`, karena modul ini dipakai komponen klien.

- [ ] **Step 4: Jalankan dan pastikan lulus**

Run: `npx vitest run src/lib/__tests__/snap.test.ts`
Expected: PASS, 8 kelompok tes.

### Task B2: Muat Snap.js di dashboard

**Files:**
- Create: `src/components/dashboard/MidtransSnapScript.tsx` (client)
- Modify: `src/app/dashboard/page.tsx` (render `<MidtransSnapScript />` di samping `PaymentWatcher`, sekitar baris 270)
- Modify: `.env.example` (tambah `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY=` tanpa nilai, dengan komentar "Client key sandbox dari Midtrans > Settings > Access Keys")

**Interfaces:**
- Consumes: `snapScriptUrl` (B1).
- Produces: `MidtransSnapScript(): JSX.Element | null`. Membaca `process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` secara literal (supaya Next.js menyisipkan nilainya saat build). Kalau `snapScriptUrl` mengembalikan `null`, komponen tidak merender apa-apa. Kalau tidak, render `next/script` dengan `src`, `data-client-key`, dan `strategy="afterInteractive"`.

Tidak ada tes otomatis (komponen, dan proyek belum punya jsdom).

- [ ] **Step 1: Implementasi** komponen, render di dashboard, dan baris di `.env.example`.

- [ ] **Step 2: Cek tipe dan lint**

Run: `npx tsc --noEmit` lalu `npx eslint src/components/dashboard/MidtransSnapScript.tsx src/app/dashboard/page.tsx`
Expected: kode 0.

- [ ] **Step 3: Cek manual** (setelah client key diisi di `.env` dan dev server di-restart, karena `NEXT_PUBLIC_` diambil saat build): buka dashboard, lalu di console browser jalankan `typeof window.snap`. Expected: `"object"`.

### Task B3: Tombol bayar membuka popup

**Files:**
- Modify: `src/lib/payment/snap.ts` (tambah `payWithSnap` dan deklarasi `window.snap`)
- Modify: `src/lib/__tests__/snap.test.ts` (tambah tes `payWithSnap`)
- Modify: `src/components/dashboard/MembershipSection.tsx` (`handleCheckout` sekitar baris 66, `handleRetry` sekitar baris 104)
- Modify: `src/components/dashboard/TrainerBookingSection.tsx` (sekitar baris 127)
- Create: `src/components/dashboard/PaymentMethodCard.tsx` (kartu pilih pembayaran, susunan di Desain 6; dipakai setelah pilihan (a) atau (b) disetujui)

**Interfaces:**
- Consumes: `snapTokenForCheckout`, `snapOutcomeMessage`, `SnapOutcome` (B1). `router` dari `useRouter()` sudah ada di ketiga komponen.
- Produces: `payWithSnap(token: string, onOutcome: (outcome: SnapOutcome) => void): boolean`. Mengembalikan `false` kalau `window.snap` belum ada, dan pemanggil lalu redirect. Memetakan `onSuccess` → `"success"`, `onPending` → `"pending"`, `onError` → `"error"`, `onClose` → `"close"`. Tidak memanggil `fetch`.

Aturan pemanggil (sama untuk membership, retry, dan booking):
- `const token = snapTokenForCheckout(data.checkout)`.
- Kalau `token` ada dan `payWithSnap(token, handleOutcome)` mengembalikan `true`: selesai, tidak ada redirect.
- Kalau tidak: kalau `data.checkout?.redirectUrl` ada, `window.location.assign(redirectUrl)` seperti sekarang. Kalau tidak ada keduanya (mode mock), tidak ada yang dilakukan selain feedback yang sudah ada.
- `handleOutcome(outcome)`: `success` dan `pending` → feedback info dengan `snapOutcomeMessage`, lalu `router.refresh()`. `close` dan `error` → feedback dengan `snapOutcomeMessage`, tanpa `router.refresh()` dan tanpa fetch. Tipe feedback mengikuti yang sudah dipakai di komponen (`info`, dan `error` untuk kasus error).

- [ ] **Step 1: Tulis tes yang gagal (tambah di snap.test.ts)**

Stub `globalThis.window` di setiap tes, lalu hapus setelahnya.
- a. `payWithSnap returns false and never calls pay when window.snap is missing` (review focus 4).
- b. `payWithSnap passes the token to snap.pay and maps each callback to one outcome`: panggil `options.onSuccess()`, `onPending()`, `onError()`, `onClose()` secara terpisah; `onOutcome` dipanggil dengan `"success"`, `"pending"`, `"error"`, `"close"` berurutan.
- c. `closing the popup does not call fetch` (review focus 5): stub `globalThis.fetch` dengan `vi.fn()`, panggil `onClose`, harapkan `fetch` tidak dipanggil.

- [ ] **Step 2: Jalankan dan pastikan gagal**

Run: `npx vitest run src/lib/__tests__/snap.test.ts`
Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasi** `payWithSnap` di `snap.ts` dan deklarasi `Window.snap` lewat `declare global`. Lalu ubah ketiga komponen sesuai aturan pemanggil.

- [ ] **Step 4: Jalankan dan pastikan lulus**

Run: `npx vitest run src/lib/__tests__/snap.test.ts`
Expected: PASS semua.

- [ ] **Step 5: Cek tipe dan lint**

Run: `npx tsc --noEmit` lalu `npx eslint src/lib/payment/snap.ts src/components/dashboard/MembershipSection.tsx src/components/dashboard/TrainerBookingSection.tsx`
Expected: kode 0.

### Task B4: Verifikasi di sandbox

- [ ] **Step 1: Semua tes**

Run: `npx vitest run`
Expected: semua lulus, jumlahnya di atas 81 karena tes Bagian 1 dan Bagian 2 sudah ditambahkan.

- [ ] **Step 2: Cek manual di localhost** (butuh akun member dan client key sandbox di `.env`):
1. Pilih paket. Popup Snap terbuka di dashboard, dan URL tetap `/dashboard`.
2. Tutup popup. Kartu tetap menampilkan "Bayar Ulang", ada pesan "Pembayaran belum selesai...", dan jumlah baris `payments` tidak bertambah.
3. Klik "Bayar Ulang". Popup terbuka lagi dengan token dari `checkoutUrl`, dan tidak ada payment baru.
4. Bayar di simulator sandbox (QRIS atau GoPay). `PaymentWatcher` menampilkan popup "Pembayaran berhasil" setelah sync.
5. Tanpa client key (atau mode mock): tombol bekerja seperti sebelumnya, tanpa popup.
6. Konfirmasi format redirect `.../redirection/{token}` di sandbox. Kalau berbeda, perbaiki `snapTokenFromRedirect` dan tesnya.

- [ ] **Step 3: Catatan deploy.** Sebelum deploy ke Vercel, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` harus ditambah di environment Vercel. Deploy atau push hanya setelah diminta.

- [ ] **Step 4: Tidak ada commit.** Perubahan tetap di working tree.

## Self-Review (Bagian 2)

- **Cakupan desain:** Muat Snap.js (B2), tombol bayar dan jalur reused (B1, B3), callback (B3), keamanan (B3 test c), tes (B1, B3, B4).
- **Tipe konsisten:** `SnapOutcome`, `snapScriptUrl`, `snapTokenFromRedirect`, `snapTokenForCheckout`, `snapOutcomeMessage`, `payWithSnap` dipakai dengan signature yang sama di B1, B2, dan B3.
- **Asumsi yang belum dibuktikan:** format redirect Midtrans `.../redirection/{token}` (dicek di B4 step 6). Pesan error (`"Pembayaran gagal dibuka. Coba lagi."`) adalah keputusan saya.

---

# Bagian 3: Pagination daftar booking trainer (desain dan rencana)

Tanggal: 2026-12-17
Status: disetujui dan dibangun 2026-12-17.
Ukuran: kecil (1 helper baru, 1 filter query, 1 kontrol halaman)

## Tujuan

Member bisa melihat semua booking trainer, tidak hanya 20 terbaru.

## Kondisi sekarang

- `src/app/dashboard/page.tsx` mengambil booking dengan `where: { memberId }`, `orderBy: { sessionStart: "desc" }`, dan `take: 20`. Booking yang lebih lama tidak bisa dilihat dari dashboard.
- Tidak ada kontrol halaman di `TrainerBookingSection`.
- Daftar booking yang sama juga dipakai untuk memantau pembayaran terbuka (`openOrderIds` dan `recentPaidOrderIds`). Kalau daftar ini dipaginasi begitu saja, booking di halaman lain tidak dipantau `PaymentWatcher`.
- Admin sudah punya pola pagination: parameter `page` di search params, lalu `skip` dan `take`. Pola yang sama dipakai di sini, dengan nama parameter `bookingPage`.

## Desain

### 1. Ukuran halaman dan URL

- 10 booking per halaman. (Keputusan saya.)
- Parameter `?bookingPage=N` di `/dashboard`. Tanpa parameter sama dengan halaman 1.
- Input tidak valid dipetakan ke halaman yang ada: bukan angka atau kurang dari 1 jadi halaman 1; lebih dari jumlah halaman jadi halaman terakhir.

### 2. Tampilan

- Di bawah daftar: "Sebelumnya", "Halaman X dari Y", dan "Berikutnya". Tombol yang tidak bisa dipakai disembunyikan, tidak dibuat disabled. (Keputusan saya.)
- Kontrol hanya tampil kalau jumlah halaman lebih dari 1.
- Pindah halaman memakai link biasa ke `?bookingPage=N`, jadi tidak perlu state di klien.

### 3. Pembayaran terbuka tidak dipaginasi

- Daftar untuk `PaymentWatcher` diambil dengan query terpisah tanpa `skip` dan `take`. Isinya booking milik member yang statusnya `PENDING_PAYMENT`, atau yang punya pembayaran `PAID` dengan `paidAt` dalam 15 menit terakhir. Filter ini ada di `watchedBookingWhere` (Task P2).
- Membership tidak berubah.

### 4. Urutan

- Urutan `createdAt` menurun: booking yang baru dibuat selalu di halaman 1. Ini menggantikan urutan `sessionStart` menurun yang dipakai sekarang. (Keputusan kamu.)

## Review Focus (Bagian 3)

1. Booking `PENDING_PAYMENT` di halaman 2 tetap dipantau setelah dibayar. (P2 test `watchedBookingWhere`, dan P4 manual.)
2. `?bookingPage` berisi teks, nol, negatif, atau angka terlalu besar. Halaman yang dipakai harus yang valid. (P1 test `clampPage`.)
3. Jumlah booking kelipatan 10, misalnya 20, menghasilkan 2 halaman, bukan 3. (P1 test `pageCountFor`.)
4. Tidak ada booking sama sekali: tidak ada kontrol halaman dan tidak ada error. (P1 test `pageCountFor(0, 10)`, dan P4 manual.)

### Task P1: Helper halaman

**Files:**
- Create: `src/lib/pagination.ts`
- Test: `src/lib/__tests__/pagination.test.ts`

**Interfaces:**
- Produces:
  - `export const BOOKING_PAGE_SIZE = 10`
  - `pageCountFor(total: number, pageSize: number): number`. Minimal 1.
  - `clampPage(raw: string | undefined, pageCount: number): number`. Kembali 1 kalau `raw` kosong, bukan angka, atau kurang dari 1. Kembali `pageCount` kalau lebih besar.

- [ ] **Step 1: Tulis tes yang gagal (pagination.test.ts)**
- a. `pageCountFor(0, 10)` = 1, `pageCountFor(10, 10)` = 1, `pageCountFor(11, 10)` = 2, `pageCountFor(20, 10)` = 2.
- b. `clampPage(undefined, 3)` = 1, `clampPage("abc", 3)` = 1, `clampPage("0", 3)` = 1, `clampPage("-2", 3)` = 1, `clampPage("2", 3)` = 2, `clampPage("9", 3)` = 3.

- [ ] **Step 2: Jalankan dan pastikan gagal.** Run: `npx vitest run src/lib/__tests__/pagination.test.ts`. Expected: FAIL, modul belum ada.

- [ ] **Step 3: Implementasi** `src/lib/pagination.ts` sesuai signature di atas.

- [ ] **Step 4: Jalankan dan pastikan lulus.** Run: `npx vitest run src/lib/__tests__/pagination.test.ts`. Expected: PASS semua.

### Task P2: Filter pembayaran yang dipantau

**Files:**
- Modify: `src/lib/payment-watch.ts` (tambah `watchedBookingWhere`)
- Test: `src/lib/__tests__/payment-watch.test.ts` (tambah satu tes)

**Interfaces:**
- Produces: `watchedBookingWhere(memberId: string, now: Date): Prisma.TrainerBookingWhereInput`. Mengembalikan `{ memberId, OR: [{ status: "PENDING_PAYMENT" }, { payments: { some: { status: "PAID", paidAt: { gte: new Date(now.getTime() - RECENT_PAID_MS) } } } }] }`. Tidak ada `skip` atau `take`.
- Pakai `import type { Prisma } from "@prisma/client"`, supaya file ini tetap aman dipakai di klien.

- [ ] **Step 1: Tulis tes yang gagal.** Di `payment-watch.test.ts`, `watchedBookingWhere("m1", now)` harus sama dengan objek di atas (`toEqual`), dan objeknya tidak punya kunci `skip` atau `take`.

- [ ] **Step 2: Jalankan dan pastikan gagal.** Run: `npx vitest run src/lib/__tests__/payment-watch.test.ts`. Expected: FAIL pada tes baru.

- [ ] **Step 3: Implementasi** `watchedBookingWhere` di `payment-watch.ts`.

- [ ] **Step 4: Jalankan dan pastikan lulus.** Run: `npx vitest run src/lib/__tests__/payment-watch.test.ts`. Expected: PASS semua.

### Task P3: Query dan kontrol halaman di dashboard

**Files:**
- Modify: `src/app/dashboard/page.tsx`
- Modify: `src/components/dashboard/TrainerBookingSection.tsx`

**Interfaces:**
- Consumes: `pageCountFor`, `clampPage`, `BOOKING_PAGE_SIZE` (P1); `watchedBookingWhere` (P2).
- Produces: props `TrainerBookingSection` bertambah `page: number` dan `pageCount: number`.

Aturan `page.tsx`:
- `searchParams` bertipe `Promise<{ bookingPage?: string }>`, sama seperti halaman admin.
- `total = prisma.trainerBooking.count({ where: { memberId: user.id } })`, `pageCount = pageCountFor(total, BOOKING_PAGE_SIZE)`, `page = clampPage(sp.bookingPage, pageCount)`.
- Daftar booking untuk tampilan: `skip: (page - 1) * BOOKING_PAGE_SIZE`, `take: BOOKING_PAGE_SIZE`, `include` tetap, dan `orderBy: { createdAt: "desc" }` (menggantikan `sessionStart`).
- Daftar untuk `PaymentWatcher`: query terpisah `findMany({ where: watchedBookingWhere(user.id, now), include: { payments: { orderBy: { createdAt: "desc" }, take: 1 } } })`. `openOrderIds` dan `recentPaidOrderIds` dihitung dari query ini, bukan dari daftar tampilan.

Aturan `TrainerBookingSection.tsx`:
- Kontrol di bawah daftar sesuai Desain 2, hanya kalau `pageCount > 1`.
- Link `href={`/dashboard?bookingPage=${n}`}` dari `next/link`.

- [ ] **Step 1: Implementasi** perubahan di dua file.

- [ ] **Step 2: Cek tipe dan lint.** Run: `npx tsc --noEmit` lalu `npx eslint src/lib/pagination.ts src/lib/payment-watch.ts src/app/dashboard/page.tsx src/components/dashboard/TrainerBookingSection.tsx`. Expected: kode 0.

### Task P4: Verifikasi

- [ ] **Step 1: Semua tes.** Run: `npx vitest run`. Expected: semua lulus.

- [ ] **Step 2: Cek manual di localhost** (akun member dengan lebih dari 10 booking):
1. Ada 11 booking atau lebih. Kontrol menampilkan "Halaman 1 dari 2", dan `?bookingPage=2` menampilkan sisanya.
2. `?bookingPage=99` menampilkan halaman terakhir, dan `?bookingPage=abc` menampilkan halaman 1.
3. Booking `PENDING_PAYMENT` ada di halaman 2. Tekan "Simulasi Lunas" di booking itu, lalu popup "Pembayaran berhasil" muncul.
4. Akun tanpa booking: tidak ada kontrol halaman dan tidak ada error.
5. Buat booking baru: booking itu muncul paling atas di halaman 1.

- [ ] **Step 3: Tidak ada commit.** Perubahan tetap di working tree.

## Self-Review (Bagian 3)

- **Cakupan:** Desain 1 (P1, P3), Desain 2 (P3), Desain 3 (P2, P3), Desain 4 (urutan `createdAt`, sesuai permintaan kamu).
- **Tipe konsisten:** `pageCountFor`, `clampPage`, `BOOKING_PAGE_SIZE`, dan `watchedBookingWhere` dipakai dengan nama dan signature yang sama di P1 sampai P3.
- **Asumsi:** `searchParams` async sudah dipakai di halaman admin, jadi pola ini aman di Next 16.

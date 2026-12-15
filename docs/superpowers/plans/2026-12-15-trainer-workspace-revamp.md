# Rombak Workspace Trainer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Halaman `/trainer` khusus kerja harian trainer. Jadwal mingguan dan cuti diatur admin dari Panel Admin. Admin mendapat notifikasi di dalam app untuk pembayaran lunas dan sesi berbayar yang dibatalkan.

**Architecture:**
- Aturan izin pindah ke API jadwal yang sudah ada: semua aksi khusus ADMIN, ditambah DELETE untuk cuti.
- Logika pengelompokan sesi (hari ini, belum selesai, mendatang) berupa fungsi murni di `src/lib/trainer-sessions.ts`, yang dipakai oleh server component `/trainer`.
- Notifikasi admin disusun saat diminta dari tabel `payments` dan `trainer_bookings`, ditambah satu kolom `users.notifications_seen_at`.

**Tech Stack:** Next.js 16 App Router (`src/proxy.ts`, bukan middleware), Prisma 6 + Supabase Postgres, Vitest, Tailwind, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-15-trainer-workspace-revamp-design.md`

## Global Constraints

- Semua "hari ini", tanggal, dan jam dihitung dalam WIB lewat `src/lib/timezone.ts`: `getTodayJakartaDateStr`, `parseJakartaDateTime`, `startOfJakartaDay`, `formatJakartaDateTime`, dan `formatJakartaTime`.
- Pakai komponen UI yang sudah ada dari `@/components/ui/primitives` (`Card`, `Badge`, `Button`, `Input`, `Label`). Jangan menambah dependency.
- Semua teks UI dalam bahasa Indonesia. Status booking tidak boleh tampil sebagai enum mentah: `CONFIRMED` → "Terjadwal", `COMPLETED` → "Selesai".
- Manager = role `ADMIN`. Jangan membuat role baru.
- Alur booking dan pembayaran member tidak berubah.
- Sebelum menulis kode, baca panduan yang relevan di `node_modules/next/dist/docs/` (AGENTS.md).
- `npx prisma generate` gagal dengan EPERM selama `npm run dev` milik user masih jalan. Jangan menghentikan proses user. File tipe biasanya tetap ter-generate. Kalau tipenya tidak ter-generate, minta user menghentikan dev server.
- Jangan commit kecuali user meminta. Langkah "Commit" di bawah hanya dijalankan kalau user mengizinkan commit.

## Review Focus

1. **Pembayaran yang masuk setelah booking batal karena waktu tahannya habis:** harus muncul di notifikasi admin sebagai "perlu refund", walaupun `booking.updatedAt` lebih lama dari `notifications_seen_at`. Dites di Task 5.
2. **Cuti yang menimpa slot yang sedang ditahan menunggu pembayaran** (`PENDING_PAYMENT` dengan `holdExpiresAt` > sekarang): harus ditolak juga. Kalau dibiarkan, member bisa membayar dan sesinya jadi CONFIRMED di tengah cuti. Dites di Task 1.
3. **Sesi yang dimulai pukul 23:30 WIB:** harus masuk kelompok tanggal WIB yang benar, bukan tanggal UTC. Dites di Task 2.
4. **Trainer yang memanggil `PUT`, `POST`, atau `DELETE` jadwal secara langsung:** harus ditolak 403. Dites di Task 1.
5. **Admin yang belum pernah membuka notifikasi** (`notifications_seen_at` null): hanya 7 hari terakhir yang dihitung belum dilihat, bukan seluruh riwayat. Dites di Task 5.

---

### Task 1: API jadwal dan cuti khusus admin

**Files:**
- Modify: `src/app/api/trainers/schedule/route.ts`
- Test: `src/lib/__tests__/routes.test.ts`

**Interfaces:**
- Produces: `PUT /api/trainers/schedule` body `{ trainerId: uuid, schedules: ScheduleWindow[] }` → `{ ok: true }`.
- Produces: `POST /api/trainers/schedule` body `{ trainerId: uuid, startAt: ISO, endAt: ISO, reason?: string }` → 201 `{ timeOff }`.
- Produces: `DELETE /api/trainers/schedule?timeOffId=<uuid>` → `{ ok: true }`. Kalau cutinya tidak ada → 404 `{ error: "Cuti tidak ditemukan." }`.
- Semua handler di atas: kalau yang memanggil bukan ADMIN → 403.

- [ ] **Step 1: Perbaiki mock auth di `routes.test.ts` supaya izin role benar-benar dites**
  - Mock `AuthError` perlu menyimpan `status`: `class AuthError extends Error { constructor(m: string, public status = 401) { super(m); } }`.
  - `requireRole` dibuat menghormati role: `async (roles: string[]) => { if (!roles.includes(actor.role)) throw new AuthError("forbidden", 403); return actor; }`.
  - Tambahkan `beforeEach(() => { actor.role = "ADMIN"; })` di describe `check-in rules`, karena check-in memang khusus ADMIN.
  - Di `db`, tambahkan `trainerTimeOff: { create, findUnique, delete }` dan `trainerBooking.findMany`.

- [ ] **Step 2: Tulis tes yang gagal di describe `trainer schedule`** (ganti `beforeEach` dengan `actor.role = "ADMIN"`, dan tambahkan `trainerId: TRAINER` di semua body)

```ts
const TRAINER = "11111111-1111-4111-8111-111111111111";
const OFF = "22222222-2222-4222-8222-222222222222";
const deleteTimeOff = (await import("@/app/api/trainers/schedule/route")).DELETE;
const postTimeOff = (await import("@/app/api/trainers/schedule/route")).POST;

it("refuses a trainer editing schedules or time off", async () => {
  actor.role = "TRAINER";
  expect((await putSchedule(json({ trainerId: TRAINER, schedules: [] }))).status).toBe(403);
  expect((await postTimeOff(json({ trainerId: TRAINER, startAt: "2026-12-20T01:00:00.000Z", endAt: "2026-12-20T10:00:00.000Z" }))).status).toBe(403);
  expect((await deleteTimeOff(new Request(`http://test?timeOffId=${OFF}`, { method: "DELETE" }))).status).toBe(403);
});

it("requires trainerId", async () => {
  expect((await putSchedule(json({ schedules: [] }))).status).toBe(400);
});

it("rejects time off that overlaps a paid or held session", async () => {
  db.trainerBooking.findMany.mockResolvedValue([
    { sessionStart: new Date("2026-12-20T03:00:00Z"), member: { fullName: "Sukiman" } },
  ]);
  const res = await postTimeOff(json({ trainerId: TRAINER, startAt: "2026-12-20T01:00:00.000Z", endAt: "2026-12-20T10:00:00.000Z" }));
  expect(res.status).toBe(409);
  expect((await res.json()).error).toContain("Sukiman");
  expect(db.trainerTimeOff.create).not.toHaveBeenCalled();
  const where = db.trainerBooking.findMany.mock.calls[0][0].where;
  expect(JSON.stringify(where)).toContain("PENDING_PAYMENT");
});

it("deletes a time off, 404 when missing", async () => {
  db.trainerTimeOff.findUnique.mockResolvedValueOnce({ id: OFF }).mockResolvedValueOnce(null);
  expect((await deleteTimeOff(new Request(`http://test?timeOffId=${OFF}`, { method: "DELETE" }))).status).toBe(200);
  expect((await deleteTimeOff(new Request(`http://test?timeOffId=${OFF}`, { method: "DELETE" }))).status).toBe(404);
});
```

- [ ] **Step 3: Jalankan tes, pastikan gagal**
  - Run: `npx vitest run src/lib/__tests__/routes.test.ts`
  - Expected: 4 tes baru FAIL, dan semua tes lama tetap PASS.

- [ ] **Step 4: Implementasi di `src/app/api/trainers/schedule/route.ts`**
  - `trainerId` jadi wajib (`z.string().uuid()`) di kedua schema.
  - `requireRole([Role.ADMIN])` di semua handler.
  - Hapus `resolveTrainerProfileId`, lalu pastikan profil trainernya ada. Kalau tidak ada → 404 "Profil trainer tidak ditemukan.".
  - Di `POST`, sebelum `create`, cari booking milik trainer itu yang `sessionStart < endAt` dan `sessionEnd > startAt`, dengan `OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }]`. Sertakan `member.fullName`, ambil maksimal 5. Kalau ada → 409 `{ error: "Cuti bertabrakan dengan sesi: <Nama> <formatJakartaDateTime(start)>, .... Selesaikan sesi itu dulu." }`.
  - `DELETE` membaca `timeOffId` dari query dan memvalidasinya sebagai uuid lewat zod.

- [ ] **Step 5: Jalankan tes, pastikan lolos**
  - Run: `npx vitest run`
  - Expected: semua PASS.

- [ ] **Step 6: Commit** `feat(api): trainer schedule and time off are admin-only, add time off delete and conflict check`

---

### Task 2: Pengelompokan sesi trainer (fungsi murni)

**Files:**
- Create: `src/lib/trainer-sessions.ts`
- Test: `src/lib/__tests__/trainer-sessions.test.ts`

**Interfaces:**
- Produces:

```ts
export const DAY_NAMES: readonly string[]; // ["Minggu","Senin",...,"Sabtu"], index = dayOfWeek
export const SESSION_STATUS_LABEL: Record<"CONFIRMED" | "COMPLETED", string>; // Terjadwal / Selesai
export interface TrainerSession {
  id: string; memberName: string; sessionStart: string; sessionEnd: string; // ISO
  status: "CONFIRMED" | "COMPLETED"; notes: string | null;
}
export interface GroupedSessions {
  today: TrainerSession[];        // tanggal WIB = hari ini, CONFIRMED + COMPLETED, urut naik
  overdue: TrainerSession[];      // CONFIRMED, tanggal WIB < hari ini, urut naik
  upcoming: { date: string; sessions: TrainerSession[] }[]; // CONFIRMED, besok s/d +7 hari, date "YYYY-MM-DD" WIB, urut naik
  highlightId: string | null;     // sesi "today" pertama yang sessionEnd > now
}
export function groupTrainerSessions(sessions: TrainerSession[], now: Date): GroupedSessions;
```

- [ ] **Step 1: Tulis tes yang gagal.** `now = new Date("2026-12-15T03:00:00Z")` (10:00 WIB, Selasa 15 Des). Isi tes:
  - Hari ini: sesi 08:00–09:00 WIB COMPLETED dan 11:00–12:00 WIB CONFIRMED. `today` punya 2 sesi, urut naik, dan `highlightId` = id sesi 11:00.
  - Sesi CONFIRMED 14 Des 23:30 WIB (`2026-12-14T16:30:00Z`) masuk `overdue`, bukan `today` (Review Focus #3).
  - Sesi 15 Des 23:30 WIB (`2026-12-15T16:30:00Z`) masuk `today`.
  - Sesi 22 Des 09:00 WIB masuk `upcoming` dengan `date: "2026-12-22"`. Sesi 23 Des tidak masuk ke kelompok mana pun.
  - Sesi COMPLETED kemarin tidak masuk ke kelompok mana pun.
- [ ] **Step 2:** `npx vitest run src/lib/__tests__/trainer-sessions.test.ts`. Expected: FAIL (modul tidak ada).
- [ ] **Step 3:** Implementasi dengan `getTodayJakartaDateStr(new Date(iso))` sebagai kunci tanggal. Batas "+7 hari" dibandingkan sebagai string tanggal WIB.
- [ ] **Step 4:** Jalankan lagi. Expected: PASS.
- [ ] **Step 5: Commit** `feat(trainer): group sessions into today, overdue and upcoming (WIB)`

---

### Task 3: Halaman `/trainer` baru dan pengarahan per role

**Files:**
- Modify: `src/app/trainer/page.tsx` (query dan redirect)
- Modify: `src/components/dashboard/TrainerWorkspace.tsx` (ditulis ulang total: tampilan sesi dan jadwal hanya lihat, form dihapus)
- Modify: `src/app/dashboard/page.tsx` (TRAINER → `redirect("/trainer")`, dan hapus tombol "Workspace Trainer" yang khusus TRAINER)
- Modify: `src/app/login/page.tsx:43` (ADMIN → `/admin`, TRAINER → `/trainer`, lainnya → `/dashboard`)
- Modify: `src/components/Navbar.tsx` (link "Dashboard" disembunyikan untuk TRAINER)

**Interfaces:**
- Consumes: `groupTrainerSessions`, `TrainerSession`, `DAY_NAMES`, `SESSION_STATUS_LABEL` (Task 2); `ScheduleWindow` dari `src/lib/booking.ts`.
- Produces: `TrainerWorkspace({ grouped, nowIso, schedules, timeOffs })`, dengan `timeOffs: { id: string; startAt: string; endAt: string; reason: string | null }[]`.

**Ruling di rencana:** `src/proxy.ts` tidak tahu role user, karena role tersimpan di DB. Jadi aturan "TRAINER langsung ke `/trainer`" dipasang di `/dashboard` (TRAINER → `/trainer`). Proxy tetap mengarahkan user yang sudah login ke `/dashboard`, lalu `/dashboard` meneruskan TRAINER ke `/trainer`. Akibatnya, TRAINER tidak lagi bisa membuka dashboard member.

- [ ] **Step 1: `page.tsx`**
  - Hanya `Role.TRAINER` yang boleh masuk. ADMIN → `redirect("/admin")`, lainnya → `redirect("/dashboard")`.
  - Ambil profil trainer milik user, beserta `schedules` dan `timeOffs` (`endAt > now`, urut naik).
  - Ambil booking trainer itu dengan `OR: [{ status: CONFIRMED, sessionStart < startOfJakartaDay(now) + 8 hari }, { status: COMPLETED, sessionStart >= startOfJakartaDay(now), sessionStart < startOfJakartaDay(now) + 1 hari }]`, beserta `member.fullName`.
  - Ubah datanya ke `TrainerSession[]`, lalu ke `groupTrainerSessions(..., now)`.
  - Kalau profil trainer belum ada, tetap tampilkan kartu pesan yang sekarang.
- [ ] **Step 2: `TrainerWorkspace` (client)**, urutan bagian:
  1. "Hari ini · <hari, tanggal>". Sesi `highlightId` diberi tanda menonjol. Tombol **Selesai** di setiap sesi CONFIRMED.
  2. "Belum ditandai selesai", disembunyikan kalau kosong.
  3. "Mendatang (7 hari)", per tanggal.
  4. "Jadwal kerja saya": jam kerja per hari (`DAY_NAMES`) dan daftar cuti, dengan teks "Diatur oleh admin".
  - Kalau tidak ada sesi hari ini, tampilkan "Tidak ada sesi hari ini".
  - Tombol **Batalkan sesi** ada di menu atau link kecil, memakai `window.confirm("Batalkan sesi <nama> <jam>? Member sudah membayar, admin akan diberi tahu untuk refund.")`.
  - Aksi Selesai/Batalkan tetap memakai `PATCH /api/bookings/[id]` seperti sekarang, lalu `router.refresh()`.
  - Pesan error tampil di baris sesi yang bersangkutan (`role="alert"`), tidak di banner atas.
- [ ] **Step 3: Redirect dan link per role**: `dashboard/page.tsx`, `login/page.tsx`, dan `Navbar.tsx` seperti di daftar Files.
- [ ] **Step 4: Verifikasi**
  - Run: `npx tsc --noEmit && npx eslint src && npx vitest run`
  - Expected: 0 error, semua PASS.
  - Lalu cek manual di browser dengan akun trainer: login langsung ke `/trainer`, dan sesi hari ini ada di bagian paling atas tanpa perlu scroll di HP.
- [ ] **Step 5: Commit** `feat(trainer): daily workspace with today, overdue and upcoming sessions`

---

### Task 4: Jadwal dan cuti trainer di Panel Admin

**Files:**
- Create: `src/components/admin/AdminTrainerSchedule.tsx`
- Modify: `src/app/admin/page.tsx` (query dan section baru di bawah `AdminOperations`)

**Interfaces:**
- Consumes: API dari Task 1, `DAY_NAMES` (Task 2), dan `ScheduleWindow`.
- Produces: `AdminTrainerSchedule({ trainers }: { trainers: { id: string; fullName: string; schedules: ScheduleWindow[]; timeOffs: { id: string; startAt: string; endAt: string; reason: string | null }[] }[] })`.

- [ ] **Step 1: Query di `admin/page.tsx`**
  - Ambil `trainerProfile.findMany`, beserta `user.fullName`, `schedules` (urut berdasarkan `dayOfWeek`, lalu `startTime`), dan `timeOffs` dengan `endAt > now`.
  - Urutkan trainer berdasarkan nama.
  - Ubah ke bentuk props di atas (tanggal → ISO).
- [ ] **Step 2: Komponen**
  - Ada `<select>` untuk memilih trainer (dengan label "Trainer"). Kalau belum ada trainer sama sekali, tampilkan teks kosong.
  - **Jam kerja:** baris hari dan jam (logikanya dipindah dari `TrainerWorkspace` yang lama), plus tombol **Hapus** di setiap baris. Simpan → `PUT` dengan `trainerId`.
  - **Cuti:** daftar cuti dengan tombol **Hapus** (`DELETE`, dengan `confirm`), plus form tambah cuti (`datetime-local` WIB → ISO dengan `+07:00`, seperti kode lama).
  - Pesan error dari API (termasuk 409 bentrok) tampil di bawah form yang bersangkutan.
  - Setelah sukses, panggil `router.refresh()`.
  - Ganti trainer → state form diisi ulang dari props.
- [ ] **Step 3: Verifikasi**
  - Run: `npx tsc --noEmit && npx eslint src && npx vitest run`
  - Expected: 0 error, semua PASS.
  - Lalu cek manual sebagai admin: ubah jam Rizky, tambah cuti, lalu hapus cuti. Halaman `/trainer` milik Rizky ikut berubah.
- [ ] **Step 4: Commit** `feat(admin): manage trainer weekly hours and time off`

---

### Task 5: Data notifikasi admin dan API-nya

**Files:**
- Modify: `prisma/schema.prisma` (model `User`: `notificationsSeenAt DateTime? @map("notifications_seen_at") @db.Timestamptz`)
- Create: `prisma/migrations/0004_admin_notifications_seen_at/migration.sql` → `ALTER TABLE "users" ADD COLUMN "notifications_seen_at" TIMESTAMPTZ;`
- Create: `src/lib/admin-notifications.ts`
- Create: `src/app/api/admin/notifications/route.ts` (GET)
- Create: `src/app/api/admin/notifications/seen/route.ts` (POST)
- Test: `src/lib/__tests__/admin-notifications.test.ts`

**Interfaces:**
- Produces:

```ts
export interface AdminNotification {
  id: string;                        // "pay:<paymentId>" | "refund:<bookingId>"
  kind: "PAYMENT" | "REFUND_NEEDED";
  at: string;                        // ISO
  text: string;
  unseen: boolean;
}
export async function getAdminNotifications(
  seenAt: Date | null, now?: Date
): Promise<{ unseen: number; items: AdminNotification[] }>;
```

- `GET /api/admin/notifications` (ADMIN) → hasil fungsi di atas, dengan `seenAt` diambil dari user yang login.
- `POST /api/admin/notifications/seen` (ADMIN) → mengisi `notificationsSeenAt = now`, lalu mengembalikan `{ ok: true }`.

**Ruling di rencana:** spec berkata isi daftar adalah "kejadian yang lebih baru dari `notifications_seen_at`". Kalau diterapkan apa adanya, daftar langsung kosong setelah dibuka sekali. Jadi daftarnya selalu berisi kejadian 7 hari terakhir (maksimal 20). Yang dibatasi oleh `seenAt` adalah angka di lonceng dan tanda `unseen` per item.

- [ ] **Step 1: Tulis tes yang gagal** (mock `@/lib/prisma` dengan `payment.findMany` dan `trainerBooking.findMany`). `now = 2026-12-15T03:00:00Z`.
  - **Pembayaran membership PAID** pukul `2026-12-15T02:23:37Z`, dengan `seenAt = 2026-12-15T02:00:00Z`:
    - item `kind: "PAYMENT"`, `unseen: true`
    - `text` = `` `Januar membayar Bulanan Reguler · ${formatRupiah(1000)}` `` (pakai `formatRupiah` di tes, karena hasilnya bisa memakai spasi khusus yang tidak terlihat)
    - `unseen` = 1
  - **Booking CANCELLED** dengan `updatedAt` 10 Des dan pembayaran PAID pada `2026-12-15T02:30:00Z`, `seenAt` 14 Des:
    - item `REFUND_NEEDED`, dengan `at` = `2026-12-15T02:30:00.000Z`
    - `unseen: true`
    - `text` berisi `"perlu refund"` (Review Focus #1)
  - **`seenAt = null`:** filter `where` dari kedua query memakai batas `now - 7 hari` (Review Focus #5).
  - **Urutan dan batas:** item diurutkan berdasarkan `at` dari yang terbaru, maksimal 20.
- [ ] **Step 2:** `npx vitest run src/lib/__tests__/admin-notifications.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi**
  - **Query pembayaran:** `payment.findMany({ where: { status: "PAID", paidAt: { gte: since } }, orderBy: { paidAt: "desc" }, take: 50 })`. Sertakan `user.fullName`, `userMembership.plan.name`, dan `trainerBooking` (`sessionStart`, `trainer.user.fullName`).
  - **Teks pembayaran booking:** `"<member> membayar sesi dengan <trainer> · <formatJakartaDateTime(sessionStart)>"`.
  - **Query refund:** `trainerBooking.findMany({ where: { status: "CANCELLED", payments: { some: { status: "PAID" } }, OR: [{ updatedAt: { gte: since } }, { payments: { some: { status: "PAID", paidAt: { gte: since } } } }] }, take: 50 })`. Sertakan `member.fullName`, `trainer.user.fullName`, dan `payments` (PAID, `paidAt`).
  - **Waktu kejadian refund:** `at` = yang paling akhir antara `updatedAt` dan `paidAt`.
  - **Teks refund:** `"Sesi <member> × <trainer> <formatJakartaDateTime(sessionStart)> dibatalkan, perlu refund"`.
  - `since = now - 7 hari`.
  - `unseen` per item = `at > (seenAt ?? since)`.
  - Lalu tambahkan dua route di atas (`requireRole([Role.ADMIN])` dan `handleApiError`), field di schema, dan migrasinya.
- [ ] **Step 4: Verifikasi**
  - Run: `npx vitest run && npx tsc --noEmit`
  - Expected: PASS, 0 error.
  - Lalu jalankan `npx prisma migrate deploy` (Expected: "0004_admin_notifications_seen_at" applied) dan `npx prisma generate` (lihat catatan EPERM di Global Constraints).
- [ ] **Step 5: Commit** `feat(admin): in-app notifications derived from payments and paid cancellations`

---

### Task 6: Lonceng notifikasi di navbar

**Files:**
- Create: `src/components/AdminNotificationBell.tsx`
- Modify: `src/components/Navbar.tsx` (render lonceng hanya untuk `user.role === "ADMIN"`)

**Interfaces:**
- Consumes: `GET /api/admin/notifications` dan `POST /api/admin/notifications/seen` (Task 5), serta tipe `AdminNotification`.
- Produces: `AdminNotificationBell()`, tanpa props.

- [ ] **Step 1: Komponen**
  - Ikon `Bell` dari lucide, dengan badge angka (lebih dari 9 → "9+", 0 → badge tidak tampil).
  - `aria-label`: `"Notifikasi, N belum dilihat"`.
  - Mengambil data sekali saat dimuat, lalu setiap 30 detik. Lewati pengambilan kalau `document.hidden`, mengikuti pola di `DynamicQrCard.tsx`.
  - **Klik lonceng:** buka panel berisi `items`. Item `unseen` dibuat tebal. Kalau kosong, tampilkan "Belum ada kejadian 7 hari terakhir".
  - Saat panel dibuka: kirim `POST .../seen`, lalu set angka ke 0.
  - Panel bisa ditutup dengan Escape atau klik di luar panel. Panel memakai `role="dialog"` dan `aria-label="Notifikasi admin"`.
- [ ] **Step 2: Verifikasi**
  - Run: `npx tsc --noEmit && npx eslint src && npx vitest run`
  - Expected: 0 error, semua PASS.
  - Lalu cek manual sebagai admin: lonceng menampilkan pembayaran Januar. Buka panelnya, angka jadi 0. Reload, angka tetap 0, dan item masih ada di daftar.
- [ ] **Step 3: Commit** `feat(admin): notification bell in navbar`

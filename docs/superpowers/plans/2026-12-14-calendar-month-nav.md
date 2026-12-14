# Kalender Kehadiran: Pindah Bulan — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tombol ‹ › di kalender kehadiran dashboard untuk melihat bulan lain lewat `?bulan=YYYY-MM`.

**Architecture:** Server component tetap merender kalender; bulan dipilih dari search param, divalidasi dan di-clamp di `page.tsx`, query absensi dibatasi `[awal bulan, awal bulan berikutnya)` WIB. Tanpa endpoint atau state client baru.

**Tech Stack:** Next.js 16 App Router, Prisma, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-calendar-month-nav-design.md`

## Global Constraints

- Zona waktu: WIB (Asia/Jakarta) lewat helper di `src/lib/timezone.ts`.
- Rentang bulan: bulan `user.createdAt` (WIB) s/d bulan berjalan (WIB).
- Param tidak valid atau di luar rentang → bulan berjalan.
- Link pakai `scroll={false}`.
- Label: "bulan ini" untuk bulan berjalan, selain itu "di <Bulan Tahun>" (id-ID).

## Review Focus

1. `?bulan=` tidak valid (`2026-13`, `abc`, kosong, dipakai dua kali → array) → bulan berjalan, tanpa error.
2. `?bulan=` sebelum bulan daftar akun atau setelah bulan berjalan → bulan berjalan.
3. Pergantian tahun: ‹ dari `2026-01` → `2025-12`, › dari `2026-12` → `2027-01`.
4. Check-in 23:30 WIB di hari terakhir bulan masuk bulan itu, bukan bulan berikutnya (batas `lt` awal bulan berikutnya WIB).
5. Lingkaran "hari ini" tidak muncul di bulan selain bulan berjalan.

---

### Task 1: Helper `shiftMonth` + `pickMonth`

**Files:**
- Modify: `src/lib/timezone.ts` (append)
- Test: `src/lib/__tests__/attendance-calendar.test.ts`

**Interfaces:**
- Produces: `shiftMonth(month: string, delta: number): string` — "YYYY-MM" ± delta bulan.
- Produces: `pickMonth(param: string | string[] | undefined, min: string, max: string): string` — `param` jika string cocok `/^\d{4}-(0[1-9]|1[0-2])$/` dan `min <= param <= max` (bandingan string), selain itu `max`.

- [ ] **Step 1: Tambah tes**

```ts
it("shifts months across year boundaries", () => {
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  expect(shiftMonth("2026-03", -1)).toBe("2026-02");
});

it("falls back to the current month for bad or out-of-range ?bulan", () => {
  expect(pickMonth("2026-11", "2026-05", "2026-12")).toBe("2026-11");
  for (const bad of [undefined, "", "abc", "2026-13", "2026-04", "2027-01", ["2026-11", "2026-10"]]) {
    expect(pickMonth(bad, "2026-05", "2026-12")).toBe("2026-12");
  }
});
```

- [ ] **Step 2:** `npx vitest run src/lib/__tests__/attendance-calendar.test.ts` → FAIL (helper belum ada).
- [ ] **Step 3:** Implement `shiftMonth` pakai `Date.UTC(year, mon - 1 + delta, 1)` lalu format ulang "YYYY-MM"; `pickMonth` sesuai Interfaces.
- [ ] **Step 4:** Jalankan lagi → PASS.

### Task 2: Navigasi bulan di dashboard + kalender

**Files:**
- Modify: `src/app/dashboard/page.tsx`
- Modify: `src/components/dashboard/AttendanceCalendar.tsx`

**Interfaces:**
- Consumes: `shiftMonth`, `pickMonth`, `parseJakartaDateTime`, `getTodayJakartaDateStr`.
- Produces: `AttendanceCalendar` props `{ month: string; today: number | null; visitedDays: number[]; prevMonth: string | null; nextMonth: string | null }`.

- [ ] **Step 1 (page):** `searchParams` tipe tambah `bulan?: string | string[]`. `currentMonth = todayStr.slice(0,7)`, `minMonth = getTodayJakartaDateStr(user.createdAt).slice(0,7)`. `monthStr = pickMonth(bulan, minMonth, currentMonth)`.
- [ ] **Step 2 (page):** Query absensi: `checkInTime: { gte: parseJakartaDateTime(`${monthStr}-01`,"00:00"), lt: parseJakartaDateTime(`${shiftMonth(monthStr,1)}-01`,"00:00") }`. Props: `today` = hari ini hanya jika `monthStr === currentMonth`, `prevMonth` = null jika `monthStr === minMonth`, `nextMonth` = null jika `monthStr === currentMonth`.
- [ ] **Step 3 (kalender):** Ganti caption dengan baris ‹ Bulan Tahun ›: `Link href={`/dashboard?bulan=${prevMonth}`} scroll={false}` dengan `aria-label="Bulan sebelumnya"` / `"Bulan berikutnya"`; jika null render tombol nonaktif (`aria-disabled`, tanpa href). Label hitungan: "bulan ini" jika `today !== null`, selain itu `di ${monthLabel}`.
- [ ] **Step 4:** `npx tsc --noEmit` bersih, `npx vitest run` PASS, `npx eslint src/app/dashboard src/components/dashboard` tanpa error baru.

# Kalender kehadiran: pindah bulan

Status: disetujui 2026-12-14

## Intent
Member bisa melihat kehadiran bulan-bulan sebelumnya di kalender dashboard, bukan hanya bulan ini.

## Goals / non-goals
- Goal: tombol ‹ › untuk pindah bulan; jumlah "Hadir X kali" ikut bulan yang tampil.
- Non-goal: streak, ringkasan tahunan, navigasi tanpa reload.
- Anti-goal: bisa menelusuri bulan sebelum akun dibuat atau bulan depan.

## Approaches
1. **Link + `?bulan=YYYY-MM` di URL, dirender server (dipilih).** Tanpa JS tambahan, pakai query yang sudah ada.
2. Fetch per bulan via API baru dari client. Ditolak: endpoint + state client baru untuk hasil yang sama.

## Design
- `?bulan=YYYY-MM` dibaca di `src/app/dashboard/page.tsx`; tidak valid atau di luar rentang (bulan daftar akun s/d bulan ini, WIB) → bulan ini.
- Query absensi GRANTED: `gte` 1 bulan terpilih 00:00 WIB, `lt` 1 bulan berikutnya 00:00 WIB.
- `AttendanceCalendar` dapat `prevMonth` / `nextMonth` (null = tombol nonaktif) dan `today` (null kalau bukan bulan berjalan). Link pakai `scroll={false}`.
- Label: "bulan ini" untuk bulan berjalan, selain itu "di <Bulan Tahun>".

## Left to the builder
Helper geser bulan ("YYYY-MM" ± 1) di `src/lib/timezone.ts` dengan tes kecil.

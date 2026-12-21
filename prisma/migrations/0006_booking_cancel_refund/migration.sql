-- Refund manual yang sudah dikerjakan admin.
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUNDED';
-- Hanya terisi kalau trainer/admin yang membatalkan sesi; ditampilkan ke member.
ALTER TABLE "trainer_bookings" ADD COLUMN "cancel_reason" TEXT;

-- Pembayaran yang sudah masuk tapi tidak bisa dipakai (slot terisi / membership sudah aktif).
-- Admin melakukan refund manual lewat dashboard Midtrans.
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUND_NEEDED';

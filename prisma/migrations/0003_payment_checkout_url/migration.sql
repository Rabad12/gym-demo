-- Midtrans payment page of an order, so "bayar ulang" reopens it instead of opening a second order.
ALTER TABLE "payments" ADD COLUMN "checkout_url" TEXT;

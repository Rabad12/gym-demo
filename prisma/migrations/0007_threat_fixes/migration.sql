-- Durasi paket dikunci saat memesan, sama seperti harganya.
ALTER TABLE "user_memberships" ADD COLUMN "snapshot_duration_days" INTEGER;
UPDATE "user_memberships" m SET "snapshot_duration_days" = p."duration_days"
  FROM "membership_plans" p WHERE p."id" = m."plan_id" AND m."status" = 'PENDING';

-- Siapa yang membatalkan sesi; ditampilkan di daftar refund admin.
ALTER TABLE "trainer_bookings" ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "trainer_bookings" ADD CONSTRAINT "trainer_bookings_cancelled_by_id_fkey"
  FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Catatan perubahan harga dan akun trainer oleh admin.
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "admin_audit_logs" ENABLE ROW LEVEL SECURITY;

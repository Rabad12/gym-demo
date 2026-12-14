-- Supabase exposes the public schema through its REST API with the browser's anon key.
-- RLS with no policies blocks that API; Prisma connects as the table owner, which bypasses RLS.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trainer_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trainer_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trainer_time_offs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trainer_bookings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "landing_contents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- One-time QR id, unique across all server instances (replaces the per-instance memory cache).
ALTER TABLE "attendances" ADD COLUMN "qr_jti" TEXT;
CREATE UNIQUE INDEX "attendances_qr_jti_key" ON "attendances"("qr_jti");

-- Hardened Gym Schema Initial Migration (PostgreSQL / Supabase)
-- Includes btree_gist exclusion constraint for anti-double-booking and payment parent XOR constraint.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('MEMBER', 'TRAINER', 'ADMIN');
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'EXPIRED', 'CANCELLED');
CREATE TYPE "AttendanceStatus" AS ENUM ('GRANTED', 'DENIED');
CREATE TYPE "BookingStatus" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "PaymentRefType" AS ENUM ('MEMBERSHIP', 'TRAINER_BOOKING');
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'FAILED', 'EXPIRED');

-- CreateTable: users
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone_number" TEXT,
    "role" "Role" NOT NULL DEFAULT 'MEMBER',
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_role_deleted_at_idx" ON "users"("role", "deleted_at");

-- CreateTable: membership_plans
CREATE TABLE "membership_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "membership_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable: user_memberships
CREATE TABLE "user_memberships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "snapshot_price" DECIMAL(12,2) NOT NULL,
    "start_date" TIMESTAMPTZ,
    "end_date" TIMESTAMPTZ,
    "status" "MembershipStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "user_memberships_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "user_memberships_user_id_status_end_date_idx" ON "user_memberships"("user_id", "status", "end_date");

-- CreateTable: attendances
CREATE TABLE "attendances" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "membership_id" UUID,
    "scanned_by_id" UUID,
    "check_in_time" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "check_out_time" TIMESTAMPTZ,
    "status" "AttendanceStatus" NOT NULL,
    "denial_reason" TEXT,
    CONSTRAINT "attendances_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "attendances_user_id_check_in_time_idx" ON "attendances"("user_id", "check_in_time");

-- CreateTable: trainer_profiles
CREATE TABLE "trainer_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "specialization" TEXT NOT NULL,
    "bio" TEXT,
    "hourly_rate" DECIMAL(12,2) NOT NULL,
    "photo_url" TEXT,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "trainer_profiles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "trainer_profiles_user_id_key" ON "trainer_profiles"("user_id");

-- CreateTable: trainer_schedules
CREATE TABLE "trainer_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "trainer_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    CONSTRAINT "trainer_schedules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "trainer_schedules_trainer_id_day_of_week_idx" ON "trainer_schedules"("trainer_id", "day_of_week");

-- CreateTable: trainer_time_offs
CREATE TABLE "trainer_time_offs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "trainer_id" UUID NOT NULL,
    "start_at" TIMESTAMPTZ NOT NULL,
    "end_at" TIMESTAMPTZ NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trainer_time_offs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "trainer_time_offs_trainer_id_start_at_end_at_idx" ON "trainer_time_offs"("trainer_id", "start_at", "end_at");

-- CreateTable: trainer_bookings
CREATE TABLE "trainer_bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "member_id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "session_start" TIMESTAMPTZ NOT NULL,
    "session_end" TIMESTAMPTZ NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "hold_expires_at" TIMESTAMPTZ,
    "snapshot_hourly_rate" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "trainer_bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trainer_bookings_valid_range_chk" CHECK ("session_end" > "session_start")
);
CREATE INDEX "trainer_bookings_trainer_id_session_start_status_idx" ON "trainer_bookings"("trainer_id", "session_start", "status");
CREATE INDEX "trainer_bookings_member_id_session_start_idx" ON "trainer_bookings"("member_id", "session_start");

-- Anti Double-Booking DB Constraint (PRD Epic 6 FR-6.4)
ALTER TABLE "trainer_bookings"
ADD CONSTRAINT "trainer_bookings_no_overlap_excl"
EXCLUDE USING gist (
    "trainer_id" WITH =,
    tstzrange("session_start", "session_end") WITH &&
)
WHERE ("status" IN ('PENDING_PAYMENT', 'CONFIRMED'));

-- CreateTable: payments
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "reference_type" "PaymentRefType" NOT NULL,
    "user_membership_id" UUID,
    "trainer_booking_id" UUID,
    "amount" DECIMAL(12,2) NOT NULL,
    "order_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "payment_gateway_id" TEXT,
    "payment_method" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "expires_at" TIMESTAMPTZ,
    "paid_at" TIMESTAMPTZ,
    "raw_payload" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payments_single_reference_chk" CHECK (
        ("reference_type" = 'MEMBERSHIP' AND "user_membership_id" IS NOT NULL AND "trainer_booking_id" IS NULL) OR
        ("reference_type" = 'TRAINER_BOOKING' AND "trainer_booking_id" IS NOT NULL AND "user_membership_id" IS NULL)
    )
);
CREATE UNIQUE INDEX "payments_order_id_key" ON "payments"("order_id");
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");
CREATE UNIQUE INDEX "payments_payment_gateway_id_key" ON "payments"("payment_gateway_id");
CREATE INDEX "payments_user_id_status_idx" ON "payments"("user_id", "status");
CREATE INDEX "payments_user_membership_id_idx" ON "payments"("user_membership_id");
CREATE INDEX "payments_trainer_booking_id_idx" ON "payments"("trainer_booking_id");

-- CreateTable: landing_contents
CREATE TABLE "landing_contents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "section_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "image_url" TEXT,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "landing_contents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "landing_contents_section_key_key" ON "landing_contents"("section_key");

-- AddForeignKeys (Restrict on financial/audit relations, SetNull on optional refs)
ALTER TABLE "user_memberships" ADD CONSTRAINT "user_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_memberships" ADD CONSTRAINT "user_memberships_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attendances" ADD CONSTRAINT "attendances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_scanned_by_id_fkey" FOREIGN KEY ("scanned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "user_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "trainer_profiles" ADD CONSTRAINT "trainer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_schedules" ADD CONSTRAINT "trainer_schedules_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "trainer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trainer_time_offs" ADD CONSTRAINT "trainer_time_offs_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "trainer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "trainer_bookings" ADD CONSTRAINT "trainer_bookings_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_bookings" ADD CONSTRAINT "trainer_bookings_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "trainer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_membership_id_fkey" FOREIGN KEY ("user_membership_id") REFERENCES "user_memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_trainer_booking_id_fkey" FOREIGN KEY ("trainer_booking_id") REFERENCES "trainer_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

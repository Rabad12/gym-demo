-- Paket yang ditandai populer di landing page (diatur admin).
ALTER TABLE "membership_plans" ADD COLUMN "is_popular" BOOLEAN NOT NULL DEFAULT false;
-- Database menjamin paling banyak satu paket populer.
CREATE UNIQUE INDEX "membership_plans_one_popular_key" ON "membership_plans" ("is_popular") WHERE "is_popular";

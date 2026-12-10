-- One master can never have two active bookings that overlap in time.
-- Enforced by PostgreSQL itself, so two clients booking the same slot at the same
-- moment cannot both succeed. Cancelled bookings free the slot.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "master_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  ) WHERE ("status" <> 'cancelled');
--> statement-breakpoint
-- A user is either the salon owner or linked to exactly one master record.
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_master_role_chk"
  CHECK (("role" = 'master') = ("master_id" IS NOT NULL));

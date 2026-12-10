-- Production schema changes for the security/stability hardening pass.
-- The API runs with TypeORM `synchronize: false` in production, so apply
-- this once before deploying the new build against an existing database.
-- All statements are idempotent (safe to re-run).

-- Optimistic-lock version (NOT NULL: existing rows must be backfilled first)
ALTER TABLE festival_configs
  ADD COLUMN IF NOT EXISTS version int NOT NULL DEFAULT 1;

-- Idempotency keys for event create/duplicate
ALTER TABLE festival_configs
  ADD COLUMN IF NOT EXISTS "idempotencyKey" varchar(64);

CREATE UNIQUE INDEX IF NOT EXISTS "IDX_festival_configs_idempotencyKey"
  ON festival_configs ("idempotencyKey");

-- Listing index (isPublished, displayOrder, createdAt)
CREATE INDEX IF NOT EXISTS "IDX_festival_configs_published_order"
  ON festival_configs ("isPublished", "displayOrder", "createdAt");

-- Payload fingerprint bound to booking idempotency keys
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS "idempotencyPayloadHash" varchar(64);

-- Door-list query indexes
CREATE INDEX IF NOT EXISTS "IDX_bookings_status_created"
  ON bookings (status, "createdAt");
CREATE INDEX IF NOT EXISTS "IDX_bookings_event_created"
  ON bookings ("eventId", "createdAt");
CREATE INDEX IF NOT EXISTS "IDX_bookings_checkedIn_created"
  ON bookings ("checkedIn", "createdAt");

-- Session revocation on password change + indexed reset-token lookup
ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS "passwordChangedAt" timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS "IDX_staff_users_resetTokenHash"
  ON staff_users ("resetTokenHash");

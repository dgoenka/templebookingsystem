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

-- ===========================================================================
-- Generic-product refactor (clean break, no compatibility fields):
-- `dandiyaPairs` -> canonical `productSelections`, default product id
-- `product-dandiya` -> `product-primary`, drop `dandiyaStickPrice`/`addonLabel`.
-- ===========================================================================

-- 1) Rename the default product id everywhere it is stored in jsonb.
UPDATE festival_configs
  SET products = replace(products::text, 'product-dandiya', 'product-primary')::jsonb
  WHERE products::text LIKE '%product-dandiya%';

UPDATE festival_configs
  SET translations = replace(translations::text, 'product-dandiya', 'product-primary')::jsonb
  WHERE translations::text LIKE '%product-dandiya%';

UPDATE bookings
  SET selection = replace(selection::text, 'product-dandiya', 'product-primary')::jsonb
  WHERE selection::text LIKE '%product-dandiya%';

UPDATE bookings
  SET "deliveredProductQuantities" = replace("deliveredProductQuantities"::text, 'product-dandiya', 'product-primary')::jsonb
  WHERE "deliveredProductQuantities"::text LIKE '%product-dandiya%';

UPDATE bookings
  SET "distributedProductIds" = replace("distributedProductIds"::text, 'product-dandiya', 'product-primary')::jsonb
  WHERE "distributedProductIds"::text LIKE '%product-dandiya%';

-- 2) Synthesize productSelections from legacy dandiyaPairs where missing
--    (attributed to the event's primary product).
UPDATE bookings b
  SET selection = jsonb_set(
    b.selection,
    '{productSelections}',
    jsonb_build_array(jsonb_build_object(
      'productId', COALESCE(
        (SELECT c.products->0->>'id' FROM festival_configs c WHERE c.id::text = b."eventId" LIMIT 1),
        'product-primary'
      ),
      'quantity', (b.selection->>'dandiyaPairs')::int
    ))
  )
  WHERE COALESCE(b.selection->>'dandiyaPairs', '0') ~ '^[0-9]+$'
    AND (b.selection->>'dandiyaPairs')::int > 0
    AND COALESCE(jsonb_array_length(b.selection->'productSelections'), 0) = 0;

-- 3) Strip the legacy field from every stored selection.
UPDATE bookings SET selection = selection - 'dandiyaPairs';

-- 4) Drop the legacy pricing columns (product prices live on products[]).
ALTER TABLE festival_configs DROP COLUMN IF EXISTS "dandiyaStickPrice";
ALTER TABLE festival_configs DROP COLUMN IF EXISTS "addonLabel";

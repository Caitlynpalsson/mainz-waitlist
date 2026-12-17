-- Farm-confirmed pickup times. Empty until a farm saves them.
-- Deploy this migration before the Worker that reads these columns.
ALTER TABLE farms ADD COLUMN pickup_times_json TEXT NOT NULL DEFAULT '';
ALTER TABLE listing_drafts ADD COLUMN pickup_times_json TEXT NOT NULL DEFAULT '';
ALTER TABLE order_farms ADD COLUMN needs_pickup_time INTEGER NOT NULL DEFAULT 0;

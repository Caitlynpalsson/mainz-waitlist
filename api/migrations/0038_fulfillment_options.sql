-- How a farm hands off food. Empty JSON keeps the old pickup and delivery flags.
ALTER TABLE farms ADD COLUMN fulfillment_options TEXT NOT NULL DEFAULT '';
ALTER TABLE farms ADD COLUMN order_cutoff TEXT NOT NULL DEFAULT '';

-- Restricted foods, such as raw milk, stay on the farm.
ALTER TABLE products ADD COLUMN farm_pickup_only INTEGER NOT NULL DEFAULT 0;

-- The method the shopper picked, plus the note we showed them.
ALTER TABLE order_farms ADD COLUMN method TEXT NOT NULL DEFAULT '';
ALTER TABLE order_farms ADD COLUMN method_note TEXT NOT NULL DEFAULT '';

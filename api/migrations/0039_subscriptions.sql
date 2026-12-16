-- Farm subscriptions. Not applied to the shared D1.
-- A separate preview worker applies this on its own database.
-- Phone numbers are not stored.

CREATE TABLE IF NOT EXISTS subscription_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  farm_id INTEGER NOT NULL REFERENCES farms(id),
  product_id INTEGER REFERENCES products(id),
  item_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  cadence TEXT NOT NULL,
  handoff_id TEXT NOT NULL DEFAULT 'farm_stand',
  pickup_day TEXT NOT NULL DEFAULT '',
  pickup_label TEXT NOT NULL DEFAULT '',
  spot_cap INTEGER NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0,
  stripe_product_id TEXT NOT NULL DEFAULT '',
  stripe_price_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  offer_id INTEGER NOT NULL REFERENCES subscription_offers(id),
  farm_id INTEGER NOT NULL REFERENCES farms(id),
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'incomplete',
  skip_cycle TEXT NOT NULL DEFAULT '',
  paid_cycle TEXT NOT NULL DEFAULT '',
  cancel_at_end INTEGER NOT NULL DEFAULT 0,
  stripe_customer_id TEXT NOT NULL DEFAULT '',
  stripe_subscription_id TEXT NOT NULL DEFAULT '',
  stripe_checkout_session_id TEXT NOT NULL DEFAULT '',
  payout_mode TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subscription_waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id INTEGER NOT NULL REFERENCES subscription_offers(id),
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  offered_at TEXT NOT NULL DEFAULT '',
  UNIQUE (offer_id, email)
);

CREATE TABLE IF NOT EXISTS subscription_invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  stripe_invoice_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL,
  cycle_key TEXT NOT NULL DEFAULT '',
  transfer_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_subscription_offers_farm ON subscription_offers (farm_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_offer ON subscriptions (offer_id, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_email ON subscriptions (email);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe ON subscriptions (stripe_subscription_id);

-- Sample egg shares for farms already in this database. Skipped when the farm is absent.
INSERT INTO subscription_offers (
  farm_id, item_name, description, unit, price_cents, cadence, handoff_id, pickup_day, pickup_label, spot_cap, paused
)
SELECT f.id, 'eggs', 'eggs from the farm. subscribers are first come first served.', 'dozen', 700, 'weekly', 'farm_stand', 'sat',
  CASE WHEN lower(f.slug) LIKE '%east-bench%' OR lower(f.name) LIKE '%east bench%' THEN 'sat · the shed' ELSE 'sat · the farm' END,
  CASE WHEN lower(f.slug) LIKE '%east-bench%' OR lower(f.name) LIKE '%east bench%' THEN 10 ELSE 20 END,
  0
FROM farms f
WHERE (
  lower(f.slug) LIKE '%87%' OR lower(f.name) LIKE '%87 farm%' OR lower(f.name) LIKE '%east bench%' OR f.slug = 'east-bench-orchard'
)
AND NOT EXISTS (
  SELECT 1 FROM subscription_offers o WHERE o.farm_id = f.id AND lower(o.item_name) = 'eggs'
);

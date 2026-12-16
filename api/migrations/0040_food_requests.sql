-- Food requests and the email hook log. Not applied to the shared D1.
-- Phone numbers are not stored.

CREATE TABLE IF NOT EXISTS food_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  food TEXT NOT NULL,
  amount TEXT NOT NULL DEFAULT '',
  cadence TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  zip TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  would_subscribe INTEGER NOT NULL DEFAULT 0,
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'open',
  offered_by_farm_id INTEGER,
  offer_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_food_requests_zip ON food_requests (zip, status);
CREATE INDEX IF NOT EXISTS idx_food_requests_food ON food_requests (food, status);

CREATE TABLE IF NOT EXISTS subscription_mail_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

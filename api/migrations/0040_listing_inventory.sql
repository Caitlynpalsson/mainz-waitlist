-- Optional farm answer for where stock is tracked, plus public-store inventory links.
-- Existing farms stay available. Empty inventory_where does not change stock.
-- A failed store check never marks an item sold out.

ALTER TABLE listing_drafts ADD COLUMN inventory_where TEXT NOT NULL DEFAULT '';

CREATE TABLE listing_inventory_sources (
  id INTEGER PRIMARY KEY,
  listing_id INTEGER NOT NULL REFERENCES listing_drafts(id),
  source TEXT NOT NULL,
  feed_url TEXT NOT NULL,
  last_checked_at TEXT NOT NULL DEFAULT '',
  last_status TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  UNIQUE (listing_id, source, feed_url)
);

CREATE TABLE listing_product_sync_links (
  id INTEGER PRIMARY KEY,
  listing_product_id INTEGER NOT NULL UNIQUE REFERENCES listing_products(id),
  listing_id INTEGER NOT NULL REFERENCES listing_drafts(id),
  source TEXT NOT NULL,
  store_product_id TEXT NOT NULL DEFAULT '',
  store_variant_id TEXT NOT NULL DEFAULT '',
  store_handle TEXT NOT NULL DEFAULT '',
  last_checked_at TEXT NOT NULL DEFAULT '',
  last_status TEXT NOT NULL DEFAULT '',
  stock_qty INTEGER
);

CREATE INDEX idx_inventory_sources_listing ON listing_inventory_sources (listing_id);
CREATE INDEX idx_sync_links_listing ON listing_product_sync_links (listing_id);

-- Known public stores. Farmers do not paste a feed. Matching happens on the next sync.
INSERT INTO listing_inventory_sources (listing_id, source, feed_url)
SELECT id, 'shopify', 'https://www.mosidamarket.com/products.json'
FROM listing_drafts
WHERE profile_photo = 'profile-mosida-market' OR lower(farm_name) LIKE '%mosida%'
AND NOT EXISTS (
  SELECT 1 FROM listing_inventory_sources s
  WHERE s.listing_id = listing_drafts.id AND s.feed_url = 'https://www.mosidamarket.com/products.json'
);

INSERT INTO listing_inventory_sources (listing_id, source, feed_url)
SELECT id, 'shopify', 'https://barwbeef.com/products.json'
FROM listing_drafts
WHERE profile_photo = 'profile-bar-w-beef' OR lower(farm_name) LIKE '%bar-w%' OR lower(farm_name) LIKE '%bar w%'
AND NOT EXISTS (
  SELECT 1 FROM listing_inventory_sources s
  WHERE s.listing_id = listing_drafts.id AND s.feed_url = 'https://barwbeef.com/products.json'
);

INSERT INTO listing_inventory_sources (listing_id, source, feed_url)
SELECT id, 'squarespace', 'https://www.utahnaturalmeat.com/bulk-orders?format=json'
FROM listing_drafts
WHERE profile_photo = 'profile-utah-natural-meat' OR lower(farm_name) LIKE '%utah natural%'
AND NOT EXISTS (
  SELECT 1 FROM listing_inventory_sources s
  WHERE s.listing_id = listing_drafts.id AND s.feed_url = 'https://www.utahnaturalmeat.com/bulk-orders?format=json'
);

INSERT INTO listing_inventory_sources (listing_id, source, feed_url)
SELECT id, '87farms', 'https://87farms.com/v1/public/store'
FROM listing_drafts
WHERE token = 'lk_b3f152461550767e5f9c0f5dbf2f6d97'
   OR profile_photo = 'profile-87-farms'
   OR lower(farm_name) LIKE '%87 farm%'
   OR lower(farm_name) LIKE '%anderson family%'
AND NOT EXISTS (
  SELECT 1 FROM listing_inventory_sources s
  WHERE s.listing_id = listing_drafts.id AND s.feed_url = 'https://87farms.com/v1/public/store'
);

-- Mosida Market real farm photos from mosidamarket.com.
-- Idempotent: safe to run more than once. Does not publish the draft.

UPDATE listing_products
SET photo_key = 'mosida-ground-beef'
WHERE lower(name) = 'ground beef'
  AND listing_id IN (
    SELECT id FROM listing_drafts
    WHERE token = 'lk_4702a320f9ef26b666ef3826d4440fb1'
  );

UPDATE listing_products
SET photo_key = 'mosida-beef-roast'
WHERE lower(name) = 'beef roast'
  AND listing_id IN (
    SELECT id FROM listing_drafts
    WHERE token = 'lk_4702a320f9ef26b666ef3826d4440fb1'
  );

UPDATE listing_products
SET photo_key = 'mosida-bacon'
WHERE lower(name) = 'bacon'
  AND listing_id IN (
    SELECT id FROM listing_drafts
    WHERE token = 'lk_4702a320f9ef26b666ef3826d4440fb1'
  );

UPDATE listing_drafts
SET hero_photo = 'mosida-hero-butchers'
WHERE token = 'lk_4702a320f9ef26b666ef3826d4440fb1';

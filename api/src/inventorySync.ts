import {
  matchStoreItem,
  nextAvailability,
  parseFeedJson,
  shouldSyncInventory,
  type InventorySourceKind,
  type StoreItem,
} from './inventoryParse';

type Env = { DB: D1Database };

type SourceRow = {
  id: number;
  listing_id: number;
  source: string;
  feed_url: string;
  inventory_where: string;
};

type ProductRow = {
  id: number;
  listing_id: number;
  name: string;
  source_url: string;
  availability: string;
};

const FETCH_MS = 8000;
const PAGE_LIMIT = 250;

export type FeedFetch = (url: string) => Promise<{ ok: boolean; status: number; body: string }>;

/** Check every linked public store. A failed farm keeps its last known stock. */
export async function syncAllInventories(env: Env, fetchFeed: FeedFetch = defaultFetch): Promise<void> {
  const sources = await env.DB.prepare(
    `SELECT s.id, s.listing_id, s.source, s.feed_url, d.inventory_where
     FROM listing_inventory_sources s
     JOIN listing_drafts d ON d.id = s.listing_id
     WHERE d.status != 'farm_denied'`,
  ).all<SourceRow>();
  for (const source of sources.results) {
    try {
      await syncOneSource(env, source, fetchFeed);
    } catch (error) {
      await markSource(env, source.id, 'error', error instanceof Error ? error.message : 'store check failed.');
    }
  }
}

export async function syncOneSource(env: Env, source: SourceRow, fetchFeed: FeedFetch = defaultFetch): Promise<void> {
  if (!shouldSyncInventory(source.inventory_where || '', true)) {
    await markSource(env, source.id, 'skipped', '');
    return;
  }
  const pulled = await pullFeed(source.source, source.feed_url, fetchFeed);
  if (!pulled.ok) {
    await markSource(env, source.id, 'error', pulled.error);
    return;
  }
  const products = await env.DB.prepare(
    `SELECT id, listing_id, name, source_url, availability FROM listing_products WHERE listing_id = ?`,
  ).bind(source.listing_id).all<ProductRow>();
  const now = new Date().toISOString();
  for (const product of products.results) {
    const match = matchStoreItem({ name: product.name, sourceUrl: product.source_url }, pulled.items);
    if (!match) continue;
    await upsertLink(env, product, source.source, match, now);
    const next = nextAvailability(product.availability || '', match.soldOut, true);
    if (next !== (product.availability || '')) {
      await env.DB.prepare(`UPDATE listing_products SET availability = ? WHERE id = ?`).bind(next, product.id).run();
    }
  }
  await markSource(env, source.id, 'ok', '');
}

async function pullFeed(
  source: string,
  feedUrl: string,
  fetchFeed: FeedFetch,
): Promise<{ ok: true; items: StoreItem[] } | { ok: false; error: string }> {
  if (source === 'shopify') return pullShopify(feedUrl, fetchFeed);
  if (source === '87farms') return pullEightySeven(feedUrl, fetchFeed);
  if (source === 'squarespace') return pullSquarespace(feedUrl, fetchFeed);
  return { ok: false, error: 'unknown store source.' };
}

async function pullShopify(feedUrl: string, fetchFeed: FeedFetch) {
  const items: StoreItem[] = [];
  for (let page = 1; page <= 8; page += 1) {
    const url = withQuery(feedUrl, { limit: String(PAGE_LIMIT), page: String(page) });
    const parsed = await readParsed('shopify', url, fetchFeed);
    if (!parsed.ok) return parsed;
    items.push(...parsed.items);
    if (parsed.items.length < PAGE_LIMIT) break;
  }
  if (!items.length) return { ok: false as const, error: 'shopify feed had no products.' };
  return { ok: true as const, items };
}

async function pullEightySeven(feedUrl: string, fetchFeed: FeedFetch) {
  const items: StoreItem[] = [];
  let offset = 0;
  for (let i = 0; i < 8; i += 1) {
    const url = withQuery(feedUrl, offset ? { offset: String(offset) } : {});
    const fetched = await fetchFeed(url);
    if (!fetched.ok) return { ok: false as const, error: `store returned ${fetched.status}.` };
    let raw: unknown;
    try {
      raw = JSON.parse(fetched.body) as unknown;
    } catch {
      return { ok: false as const, error: 'store feed was not json.' };
    }
    const parsed = parseFeedJson('87farms', fetched.body);
    if (!parsed.ok) return parsed;
    items.push(...parsed.items);
    const next = nextOffset(raw);
    if (next == null) break;
    offset = next;
  }
  if (!items.length) return { ok: false as const, error: '87 farms feed had no products.' };
  return { ok: true as const, items };
}

async function pullSquarespace(feedUrl: string, fetchFeed: FeedFetch) {
  const url = feedUrl.includes('format=json') ? feedUrl : withQuery(feedUrl, { format: 'json' });
  const parsed = await readParsed('squarespace', url, fetchFeed);
  if (!parsed.ok) return parsed;
  if (!parsed.items.length) return { ok: false as const, error: 'squarespace feed had no products.' };
  return parsed;
}

async function readParsed(source: InventorySourceKind, url: string, fetchFeed: FeedFetch) {
  const fetched = await fetchFeed(url);
  if (!fetched.ok) return { ok: false as const, error: `store returned ${fetched.status}.` };
  return parseFeedJson(source, fetched.body);
}

async function defaultFetch(url: string): Promise<{ ok: boolean; status: number; body: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'user-agent': 'Mozilla/5.0 (compatible; TheMainCourseInventory/1.0)',
      },
    });
    const body = await response.text();
    return { ok: response.ok, status: response.status, body };
  } catch {
    return { ok: false, status: 0, body: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function upsertLink(env: Env, product: ProductRow, source: string, match: StoreItem, now: string): Promise<void> {
  const status = match.soldOut === true ? 'sold_out' : match.soldOut === false ? 'in_stock' : 'unknown';
  await env.DB.prepare(
    `INSERT INTO listing_product_sync_links (
       listing_product_id, listing_id, source, store_product_id, store_variant_id, store_handle, last_checked_at, last_status, stock_qty
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(listing_product_id) DO UPDATE SET
       listing_id = excluded.listing_id,
       source = excluded.source,
       store_product_id = excluded.store_product_id,
       store_variant_id = excluded.store_variant_id,
       store_handle = excluded.store_handle,
       last_checked_at = excluded.last_checked_at,
       last_status = excluded.last_status,
       stock_qty = excluded.stock_qty`,
  ).bind(
    product.id,
    product.listing_id,
    source,
    match.productId,
    match.variantId,
    match.handle,
    now,
    status,
    match.stockQty,
  ).run();
}

async function markSource(env: Env, id: number, status: string, error: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE listing_inventory_sources SET last_checked_at = ?, last_status = ?, last_error = ? WHERE id = ?`,
  ).bind(new Date().toISOString(), status, error.slice(0, 240), id).run();
}

function withQuery(url: string, extra: Record<string, string>): string {
  const next = new URL(url);
  for (const [key, value] of Object.entries(extra)) next.searchParams.set(key, value);
  return next.toString();
}

function nextOffset(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = (raw as { nextOffset?: unknown }).nextOffset;
  const offset = Number(value);
  return Number.isInteger(offset) && offset > 0 ? offset : null;
}

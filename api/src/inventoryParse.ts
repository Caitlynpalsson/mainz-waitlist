/** Public store feeds. A bad payload is an error, never a sold-out signal. */

export type InventorySourceKind = 'shopify' | 'squarespace' | '87farms';

export type StoreItem = {
  productId: string;
  variantId: string;
  title: string;
  handle: string;
  /** true sold out, false in stock, null unknown. Unknown never flips a listing. */
  soldOut: boolean | null;
  stockQty: number | null;
};

export type ParseOk = { ok: true; items: StoreItem[] };
export type ParseFail = { ok: false; error: string };
export type ParseResult = ParseOk | ParseFail;

export const PACK_TO_ORDER = "we don't track stock (pack to order)";

/** Sync only when a store feed is linked and the farm did not say they pack to order. */
export function shouldSyncInventory(inventoryWhere: string, hasSource: boolean): boolean {
  if (!hasSource) return false;
  const value = String(inventoryWhere ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return value !== PACK_TO_ORDER && value !== 'pack to order' && value !== "we don't track stock" && value !== 'we dont track stock (pack to order)';
}

export function parseShopifyFeed(raw: unknown): ParseResult {
  const data = asRecord(raw);
  if (!data || !Array.isArray(data.products)) return fail('shopify feed is missing products.');
  const items: StoreItem[] = [];
  for (const row of data.products) {
    const product = asRecord(row);
    if (!product) continue;
    const productId = idText(product.id);
    const title = text(product.title);
    if (!productId || !title) continue;
    const handle = text(product.handle);
    const variants = Array.isArray(product.variants) ? product.variants : [];
    items.push(collapseVariants(productId, title, handle, variants.map(shopifyVariant)));
  }
  return { ok: true, items };
}

export function parseSquarespaceFeed(raw: unknown): ParseResult {
  const data = asRecord(raw);
  if (!data || !Array.isArray(data.items)) return fail('squarespace feed is missing items.');
  const items: StoreItem[] = [];
  for (const row of data.items) {
    const product = asRecord(row);
    if (!product) continue;
    const productId = idText(product.id);
    const title = text(product.title);
    if (!productId || !title) continue;
    const handle = text(product.urlId) || handleFromUrl(text(product.fullUrl));
    const structured = asRecord(product.structuredContent);
    const variants = Array.isArray(product.variants)
      ? product.variants
      : (structured && Array.isArray(structured.variants) ? structured.variants : []);
    items.push(collapseVariants(productId, title, handle, variants.map(squarespaceVariant)));
  }
  return { ok: true, items };
}

export function parseEightySevenFarmsFeed(raw: unknown): ParseResult {
  const data = asRecord(raw);
  if (!data || !Array.isArray(data.products)) return fail('87 farms feed is missing products.');
  const items: StoreItem[] = [];
  for (const row of data.products) {
    const product = asRecord(row);
    if (!product) continue;
    const productId = idText(product.id);
    const title = text(product.name) || text(product.title);
    if (!productId || !title) continue;
    const handle = text(product.slug);
    const variants = Array.isArray(product.variants) ? product.variants : [];
    if (!variants.length) {
      items.push({
        productId,
        variantId: '',
        title,
        handle,
        soldOut: soldOutFromEightySeven(product),
        stockQty: qtyFromUnknown(product.stockCount),
      });
      continue;
    }
    items.push(collapseVariants(productId, title, handle, variants.map(eightySevenVariant)));
  }
  return { ok: true, items };
}

export function parseStoreFeed(source: string, raw: unknown): ParseResult {
  if (source === 'shopify') return parseShopifyFeed(raw);
  if (source === 'squarespace') return parseSquarespaceFeed(raw);
  if (source === '87farms') return parseEightySevenFarmsFeed(raw);
  return fail('unknown store source.');
}

export function parseFeedJson(source: string, textBody: string): ParseResult {
  const trimmed = textBody.trim();
  if (!trimmed) return fail('store feed was empty.');
  try {
    return parseStoreFeed(source, JSON.parse(trimmed) as unknown);
  } catch {
    return fail('store feed was not json.');
  }
}

/**
 * Keep the last listing availability unless the feed explicitly says sold out or in stock.
 * A failed check never marks an item sold out.
 */
export function nextAvailability(current: string, soldOut: boolean | null, fetchOk: boolean): string {
  if (!fetchOk) return current;
  if (soldOut === true) return 'next batch coming';
  if (soldOut === false) return '';
  return current;
}

export function matchStoreItem(
  product: { name: string; sourceUrl?: string },
  items: StoreItem[],
): StoreItem | null {
  const name = normalizeName(product.name);
  if (!name || !items.length) return null;
  const source = (product.sourceUrl || '').toLowerCase();
  const handleHit = items.find((item) => item.handle && source.includes(item.handle.toLowerCase()));
  if (handleHit) return handleHit;
  const exact = items.filter((item) => normalizeName(item.title) === name || normalizeName(item.handle) === name);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return closestTitle(name, exact);
  const contained = items.filter((item) => {
    const title = normalizeName(item.title);
    const handle = normalizeName(item.handle);
    return title.includes(name) || name.includes(title) || (handle && (handle.includes(name) || name.includes(handle)));
  });
  if (!contained.length) return null;
  return closestTitle(name, contained);
}

function shopifyVariant(raw: unknown): VariantStock {
  const variant = asRecord(raw);
  if (!variant) return { variantId: '', soldOut: null, stockQty: null };
  const qty = qtyFromUnknown(variant.inventory_quantity);
  if (variant.available === true) return { variantId: idText(variant.id), soldOut: false, stockQty: qty };
  if (variant.available === false) return { variantId: idText(variant.id), soldOut: true, stockQty: qty ?? 0 };
  if (qty != null) return { variantId: idText(variant.id), soldOut: qty <= 0, stockQty: qty };
  return { variantId: idText(variant.id), soldOut: null, stockQty: qty };
}

function squarespaceVariant(raw: unknown): VariantStock {
  const variant = asRecord(raw);
  if (!variant) return { variantId: '', soldOut: null, stockQty: null };
  const qty = qtyFromUnknown(variant.qtyInStock);
  if (variant.unlimited === true) return { variantId: idText(variant.id), soldOut: false, stockQty: qty };
  if (qty != null) return { variantId: idText(variant.id), soldOut: qty <= 0, stockQty: qty };
  if (variant.unlimited === false) return { variantId: idText(variant.id), soldOut: true, stockQty: 0 };
  return { variantId: idText(variant.id), soldOut: null, stockQty: qty };
}

function eightySevenVariant(raw: unknown): VariantStock {
  const variant = asRecord(raw);
  if (!variant) return { variantId: '', soldOut: null, stockQty: null };
  return {
    variantId: idText(variant.id),
    soldOut: soldOutFromEightySeven(variant),
    stockQty: qtyFromUnknown(variant.stockCount),
  };
}

function soldOutFromEightySeven(row: Record<string, unknown>): boolean | null {
  const status = text(row.availabilityStatus).toLowerCase();
  if (status === 'out_of_stock' || status === 'sold_out') return true;
  if (status === 'in_stock' || status === 'preorder' || row.preorder === true) return false;
  const label = text(row.availabilityLabel).toLowerCase();
  if (!label) return null;
  if (label.includes('out of stock') || label.includes('sold out')) return true;
  if (label.includes('in stock') || label.includes('left') || label.includes('pre-order') || label.includes('preorder')) return false;
  return null;
}

type VariantStock = { variantId: string; soldOut: boolean | null; stockQty: number | null };

function collapseVariants(productId: string, title: string, handle: string, variants: VariantStock[]): StoreItem {
  if (!variants.length) {
    return { productId, variantId: '', title, handle, soldOut: null, stockQty: null };
  }
  const known = variants.filter((variant) => variant.soldOut != null);
  let soldOut: boolean | null = null;
  if (known.length) soldOut = known.every((variant) => variant.soldOut === true);
  const qtys = variants.map((variant) => variant.stockQty).filter((qty): qty is number => qty != null);
  const stockQty = qtys.length ? qtys.reduce((sum, qty) => sum + qty, 0) : null;
  const open = variants.find((variant) => variant.soldOut === false) || variants[0];
  return { productId, variantId: open.variantId, title, handle, soldOut, stockQty };
}

function closestTitle(name: string, items: StoreItem[]): StoreItem {
  return [...items].sort((a, b) => scoreTitle(name, a) - scoreTitle(name, b) || a.title.length - b.title.length)[0];
}

function scoreTitle(name: string, item: StoreItem): number {
  const title = normalizeName(item.title);
  if (title === name) return 0;
  if (title.startsWith(name) || name.startsWith(title)) return 1;
  return 2 + Math.abs(title.length - name.length);
}

export function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function handleFromUrl(url: string): string {
  const parts = url.split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function idText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  return text(value);
}

function qtyFromUnknown(value: unknown): number | null {
  if (value == null || value === '') return null;
  const qty = Number(value);
  if (!Number.isFinite(qty)) return null;
  return Math.max(0, Math.floor(qty));
}

function fail(error: string): ParseFail {
  return { ok: false, error };
}

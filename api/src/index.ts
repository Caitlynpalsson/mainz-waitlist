import { handleAdmin, isAdminRequest } from './admin';
import { NEAR_MILES, haversineMiles, roundMiles, type LatLng } from './geo';
import { HttpError, json } from './http';
import { approvePublicListing, changePublicListing, denyPublicListing, fixPublicPrice, getPublicListing, getStaffShopperPreview, previewListingQuote, redeemStaffPreviewCode, saveOnboarding, savePublicListing, setListingAvailability, signOutStaffSession, staffSessionAllows } from './listingStore';
import { syncAllInventories } from './inventorySync';
import { groupLines, isShopVisible, priceGroups, type Fulfillment, type IncomingItem, type Rates } from './orderMath';
import { shopperCanSeeProduct, udafType } from './review';
import { FARM_CUT_LINE, shopFlagsForUdafCheck, shopperHero } from './listing';
import { deliveryFeeOnPlace, parseAddress } from './delivery';
import { digitsZip, orderNeedsPickupTime, orderPickupOptions, parseFulfillment, pickupChoiceLabel, pickupDayLabel, pickupStopView, pickupTownLine, readPickupTimes, shortTown } from './fulfillment';
import {
  anyOn,
  chooseMethod,
  coolerNote,
  cutoffLine,
  emptyHandoff,
  enabledMethods,
  flagsFor,
  handoffKind,
  handoffPill,
  isHandoffId,
  legacyHandoff,
  methodInstructions,
  methodWhen,
  parseHandoff,
  shopperLine,
  type HandoffId,
} from './handoff';
import { groupPackDays, packItemLine, type PackBag } from './pack';
import { chooseOrderRoute, closeDueRuns, ensureRun, lookupRoute, orderRouteSummary, weekdayForFarmStops } from './deliveryStore';
import { PHOTO_RULES, assessPhoto, decodeJpegDataUrl, jpegSize } from './photoQuality';
import { checkoutClosed, CHECKOUT_CLOSED_LINE } from './checkoutGate';
import { allowedOrigin } from './cors';
import { joinRep, joinShopper, repDesk, repIdForCode, saveRepSettings } from './repStore';
import { connectPlatformFeeCents, publishableTestKey, readConnectFee, safeOrigin } from './stripe';
import { confirmPaidIntent, handleStripeWebhook, listingConnectStatus, openCheckout, openPayment, startListingConnect } from './stripeStore';
import { emailFromEnv, observe, photoStore, readMedia, verifyTurnstile } from './integrations';

export interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  PLATFORM_FEE_BPS?: string;
  DELIVERY_FEE_CENTS?: string;
  // Stripe transfer split only. The shopper-facing fee stays on PLATFORM_FEE_BPS.
  PLATFORM_FEE_PERCENT?: string;
  PLATFORM_FEE_FLAT_CENTS?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_CONNECT_WEBHOOK_SECRET?: string;
  STRIPE_PAYMENT_METHOD_CONFIGURATION?: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  CHECKOUT_CLOSED_HOSTS?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  CF_ANALYTICS_TOKEN?: string;
  SENTRY_DSN?: string;
  POSTHOG_KEY?: string;
  POSTHOG_HOST?: string;
  R2?: import('./integrations').R2BucketLike;
}

const PLACE = 'spanish fork, ut';
const CATEGORIES = new Set(['produce', 'eggs', 'honey', 'dairy', 'meat', 'bakery', 'pantry']);
const PHOTO_ROLES = new Set(['hero', 'hands', 'farm', 'packaging']);

type FarmRow = {
  id: number;
  slug: string;
  name: string;
  farmer_names: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  zip: string;
  since_year: number | null;
  stat_value: string;
  stat_label: string;
  bio: string;
  about: string;
  miles_away: number | null;
  lat: number | null;
  lng: number | null;
  hero_photo: string;
  profile_photo?: string;
  fulfillment_json?: string;
  pickup_line?: string;
  meet_line?: string;
  card_foods: string;
  offers_pickup: number;
  offers_delivery: number;
  pickup_summary: string;
  delivery_summary: string;
  pickup_days: string;
  delivery_days: string;
  pickup_address: string;
  pickup_spot: string;
  windows_json: string;
  status: string;
  active: number;
  is_demo: number;
  access_token: string | null;
  what_you_sell: string;
  sell_now: string;
  fulfillment_pref: string;
  link: string;
  stripe_account_id: string | null;
  fulfillment_options?: string;
  order_cutoff?: string;
  created_at: string;
  reviewed_at: string | null;
};

type ProductJoin = {
  id: number;
  farm_id: number;
  price_cents: number;
  unit: string;
  stock_qty: number;
  product_active: number;
  needs_udaf: number;
  udaf_on: number;
  note: string;
  dek: string;
  headline: string;
  food_name: string;
  photo_key: string;
  photo: string | null;
  farm_name: string;
  farm_slug: string;
  city: string;
  status: string;
  farm_active: number;
  offers_pickup: number;
  offers_delivery: number;
  pickup_summary: string;
  delivery_summary: string;
  windows_json: string;
  stripe_account_id: string | null;
  farm_pickup_only?: number;
  fulfillment_options?: string;
  order_cutoff?: string;
  pickup_address?: string;
  pickup_line?: string;
  pickup_spot?: string;
  category?: string;
  in_season?: number;
  farm_city?: string;
  is_demo?: number;
};

const corsBase: Record<string, string> = {
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, x-farm-token, x-staff-session',
  'access-control-max-age': '86400',
  vary: 'origin',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsFor(request) });
    try {
      return withCors(await route(request, env), request);
    } catch (error) {
      if (error instanceof HttpError) return withCors(json({ error: error.message }, error.status), request);
      console.error(error);
      void observe(env, error);
      return withCors(json({ error: 'something went wrong.' }, 500), request);
    }
  },
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(closeDueRuns(env));
    ctx.waitUntil(syncAllInventories(env));
  },
};

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/api/health') return json({ ok: true });
  if (method === 'GET' && path === '/api/config') {
    return json({
      checkoutOpen: !shopCheckoutClosed(env, request),
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
      analyticsToken: env.CF_ANALYTICS_TOKEN || '',
      stripePublishableKey: publishableTestKey(env.STRIPE_PUBLISHABLE_KEY),
    });
  }
  const media = path.match(/^\/api\/media\/(.+)$/);
  if (method === 'GET' && media) {
    const file = await readMedia(env, decodeURIComponent(media[1]));
    if (file) return file;
    throw new HttpError('that photo is not here.', 404);
  }
  if (method === 'GET' && path === '/api/browse') return browse(env, url);
  if (method === 'GET' && path === '/api/farms') return listFarms(env, url);
  if (method === 'GET' && path === '/api/catalog') return catalog(env, url);

  const farmPage = path.match(/^\/api\/farms\/([a-z0-9-]+)$/);
  if (method === 'GET' && farmPage) return farmDetail(env, farmPage[1], url);

  const productPage = path.match(/^\/api\/products\/(\d+)$/);
  if (method === 'GET' && productPage) return productDetail(env, Number(productPage[1]));

  const orderChoice = path.match(/^\/api\/orders\/([a-z0-9_]+)\/choice$/);
  if (method === 'POST' && orderChoice) {
    const body = await readJson<{ choice?: string }>(request);
    return chooseOrderRoute(env, orderChoice[1], String(body.choice || ''));
  }
  const orderPage = path.match(/^\/api\/orders\/([a-z0-9_]+)$/);
  if (method === 'GET' && orderPage) return orderDetail(env, orderPage[1], url.searchParams.get('payment_intent') || '');

  if (method === 'POST' && path === '/api/quote') return quote(env, await readJson(request));
  if (method === 'POST' && path === '/api/orders') return placeOrder(env, await readJson(request));
  if (method === 'POST' && path === '/api/checkout') {
    const body = await readJson<CartBody & { turnstile?: string }>(request);
    await assertHuman(env, body.turnstile);
    return checkout(env, request, body);
  }
  if (method === 'POST' && path === '/api/checkout/hosted') {
    return hostedCheckout(env, request, await readJson(request));
  }
  if (method === 'POST' && path === '/api/stripe/webhook') {
    const payload = await request.text();
    return handleStripeWebhook(env, payload, request.headers.get('stripe-signature') || '');
  }
  if (method === 'POST' && path === '/api/reps') {
    const body = await readJson<Record<string, unknown>>(request);
    await assertHuman(env, body.turnstile);
    return joinRep(env, body);
  }
  if (method === 'POST' && path === '/api/shoppers') {
    const body = await readJson<Record<string, unknown>>(request);
    await assertHuman(env, body.turnstile);
    return joinShopper(env, body);
  }
  const repDeskPage = path.match(/^\/api\/reps\/desk\/([0-9a-f]{64})$/);
  if (method === 'POST' && repDeskPage) return saveRepSettings(env, repDeskPage[1], await readJson(request));
  if (method === 'GET' && repDeskPage) return repDesk(env, repDeskPage[1]);
  if (method === 'POST' && path === '/api/applications') {
    const body = await readJson<Record<string, unknown>>(request);
    await assertHuman(env, body.turnstile);
    return apply(env, body);
  }

  const listingConnect = path.match(/^\/api\/listings\/([a-z0-9_]+)\/connect$/);
  if (method === 'POST' && listingConnect) return startListingConnect(env, listingConnect[1], await readJson(request));
  const listingConnectStatusPage = path.match(/^\/api\/listings\/([a-z0-9_]+)\/connect-status$/);
  if (method === 'GET' && listingConnectStatusPage) return listingConnectStatus(env, listingConnectStatusPage[1]);
  const listingPickupTimes = path.match(/^\/api\/listings\/([a-z0-9_]+)\/pickup-times$/);
  if (method === 'POST' && listingPickupTimes) return saveListingPickupTimes(env, listingPickupTimes[1], await readJson(request));
  const listingOnboarding = path.match(/^\/api\/listings\/([a-z0-9_]+)\/onboarding$/);
  if (method === 'POST' && listingOnboarding) return saveOnboarding(env, listingOnboarding[1], await readJson(request));
  const listingAvailability = path.match(/^\/api\/listings\/([a-z0-9_]+)\/products\/(\d+)\/availability$/);
  if (method === 'POST' && listingAvailability) return setListingAvailability(env, listingAvailability[1], Number(listingAvailability[2]), await readJson(request));
  const listingApprove = path.match(/^\/api\/listings\/([a-z0-9_]+)\/approve$/);
  if (method === 'POST' && listingApprove) return approvePublicListing(env, listingApprove[1]);
  const listingDeny = path.match(/^\/api\/listings\/([a-z0-9_]+)\/deny$/);
  if (method === 'POST' && listingDeny) return denyPublicListing(env, listingDeny[1], await readJson(request));
  const listingPrice = path.match(/^\/api\/listings\/([a-z0-9_]+)\/price$/);
  if (method === 'POST' && listingPrice) return fixPublicPrice(env, listingPrice[1], await readJson(request));
  const listingPreview = path.match(/^\/api\/listings\/([a-z0-9_]+)\/preview-quote$/);
  if (method === 'POST' && listingPreview) return previewListingQuote(env, listingPreview[1], await readJson(request));
  const listingChanges = path.match(/^\/api\/listings\/([a-z0-9_]+)\/changes$/);
  if (method === 'POST' && listingChanges) return changePublicListing(env, listingChanges[1], await readJson(request));
  const listingShopper = path.match(/^\/api\/listings\/([a-z0-9_]+)\/shopper$/);
  if (method === 'GET' && listingShopper) {
    const allowed = isAdminRequest(request, env) || await staffSessionAllows(env, request, listingShopper[1]);
    if (!allowed) throw new HttpError('that farm is not on the main course.', 404);
    return getStaffShopperPreview(env, listingShopper[1]);
  }
  if (method === 'POST' && path === '/api/staff-preview/redeem') {
    const body = await readJson<{ code?: string }>(request);
    return redeemStaffPreviewCode(env, String(body.code || ''));
  }
  if (method === 'POST' && path === '/api/staff-preview/sign-out') return signOutStaffSession(env, request);
  const listingPage = path.match(/^\/api\/listings\/([a-z0-9_]+)$/);
  if (method === 'GET' && listingPage) return getPublicListing(env, listingPage[1]);
  if (method === 'PATCH' && listingPage) return savePublicListing(env, listingPage[1], await readJson(request));

  if (path.startsWith('/api/admin/')) return handleAdmin(request, env, method, path);
  if (path.startsWith('/api/farm/')) return farmDesk(request, env, method, path);

  throw new HttpError('not found.', 404);
}

async function browse(env: Env, url: URL): Promise<Response> {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
  const category = (url.searchParams.get('category') || 'all').toLowerCase();
  const fulfillment = (url.searchParams.get('fulfillment') || '').toLowerCase();
  const pickupToday = url.searchParams.get('pickup') === 'today';
  const season = url.searchParams.get('season') === 'all' ? 'all' : 'week';
  const cat = CATEGORIES.has(category) ? category : 'all';
  const day = utahWeekday();

  const farmWhere = ['f.status = \'approved\'', 'f.active = 1'];
  const farmBinds: unknown[] = [];
  if (fulfillment === 'pickup' || pickupToday) farmWhere.push('f.offers_pickup = 1');
  if (fulfillment === 'delivery') farmWhere.push('f.offers_delivery = 1');
  if (pickupToday) {
    farmWhere.push(`(',' || f.pickup_days || ',') LIKE ? ESCAPE '\\'`);
    farmBinds.push(`%,${day},%`);
  }
  if (cat !== 'all') {
    farmWhere.push(`f.id IN (
      SELECT p.farm_id FROM products p JOIN catalog_foods c ON c.id = p.food_id
      WHERE p.active = 1 AND (p.needs_udaf = 0 OR p.udaf_on = 1) AND c.category = ?
    )`);
    farmBinds.push(cat);
  }
  if (q) {
    const like = likeTerm(q);
    farmWhere.push(`(
      lower(f.name) LIKE ? ESCAPE '\\' OR lower(f.farmer_names) LIKE ? ESCAPE '\\'
      OR lower(f.city) LIKE ? ESCAPE '\\' OR lower(f.card_foods) LIKE ? ESCAPE '\\'
      OR lower(f.bio) LIKE ? ESCAPE '\\'
      OR f.id IN (
        SELECT p.farm_id FROM products p
        JOIN catalog_foods c ON c.id = p.food_id
        LEFT JOIN product_options o ON o.product_id = p.id
        WHERE p.active = 1 AND (p.needs_udaf = 0 OR p.udaf_on = 1) AND (
          lower(c.name) LIKE ? ESCAPE '\\' OR lower(c.synonyms) LIKE ? ESCAPE '\\'
          OR lower(p.headline) LIKE ? ESCAPE '\\' OR lower(o.name) LIKE ? ESCAPE '\\'
        )
      )
    )`);
    for (let i = 0; i < 9; i += 1) farmBinds.push(like);
  }

  const origin = readOrigin(url);
  const farms = await env.DB.prepare(
    `SELECT f.* FROM farms f WHERE ${farmWhere.join(' AND ')}`,
  ).bind(...farmBinds).all<FarmRow>();
  const farmCards = sortByDistance(farms.results.map((row) => farmCard(row, origin)));
  const nearIds = new Set(
    farmCards.filter((farm) => farm.milesAway != null && farm.milesAway <= NEAR_MILES).map((farm) => farm.id),
  );

  const productWhere = [`f.status = 'approved'`, `f.active = 1`, `p.active = 1 AND (p.needs_udaf = 0 OR p.udaf_on = 1)`];
  const productBinds: unknown[] = [];
  if (season === 'week' && !q) productWhere.push('p.in_season = 1');
  if (cat !== 'all') {
    productWhere.push('c.category = ?');
    productBinds.push(cat);
  }
  if (fulfillment === 'pickup' || pickupToday) productWhere.push('f.offers_pickup = 1');
  if (fulfillment === 'delivery') productWhere.push('f.offers_delivery = 1');
  if (pickupToday) {
    productWhere.push(`(',' || f.pickup_days || ',') LIKE ? ESCAPE '\\'`);
    productBinds.push(`%,${day},%`);
  }
  if (q) {
    const like = likeTerm(q);
    productWhere.push(`(
      lower(c.name) LIKE ? ESCAPE '\\' OR lower(c.synonyms) LIKE ? ESCAPE '\\'
      OR lower(p.headline) LIKE ? ESCAPE '\\' OR lower(p.note) LIKE ? ESCAPE '\\'
      OR lower(f.name) LIKE ? ESCAPE '\\' OR lower(f.farmer_names) LIKE ? ESCAPE '\\'
      OR lower(f.city) LIKE ? ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM product_options o WHERE o.product_id = p.id AND lower(o.name) LIKE ? ESCAPE '\\')
    )`);
    for (let i = 0; i < 8; i += 1) productBinds.push(like);
  }

  const products = await env.DB.prepare(
    `SELECT ${PRODUCT_CARD}
     FROM products p
     JOIN farms f ON f.id = p.farm_id
     JOIN catalog_foods c ON c.id = p.food_id
     WHERE ${productWhere.join(' AND ')}
     ORDER BY p.sort_order, p.id
     LIMIT 60`,
  ).bind(...productBinds).all<ProductJoin>();

  const visibleProducts = origin && !q
    ? products.results.filter((row) => nearIds.has(row.farm_id))
    : products.results;

  return json({
    place: PLACE,
    nearMiles: NEAR_MILES,
    farmCount: origin ? nearIds.size : farmCards.length,
    weekday: day,
    products: visibleProducts.map(productCard),
    farms: origin && !q ? farmCards.filter((farm) => nearIds.has(farm.id)) : farmCards,
  });
}

async function listFarms(env: Env, url: URL): Promise<Response> {
  const fulfillment = (url.searchParams.get('fulfillment') || '').toLowerCase();
  const where = [`status = 'approved'`, `active = 1`];
  if (fulfillment === 'pickup') where.push('offers_pickup = 1');
  if (fulfillment === 'delivery') where.push('offers_delivery = 1');
  const origin = readOrigin(url);
  const farms = await env.DB.prepare(
    `SELECT * FROM farms WHERE ${where.join(' AND ')}`,
  ).all<FarmRow>();
  return json({
    place: PLACE,
    nearMiles: NEAR_MILES,
    farms: sortByDistance(farms.results.map((row) => farmCard(row, origin))),
  });
}

async function farmDetail(env: Env, slug: string, url: URL): Promise<Response> {
  const farm = await env.DB.prepare(
    `SELECT * FROM farms WHERE slug = ? AND status = 'approved' AND active = 1`,
  ).bind(slug).first<FarmRow>();
  if (!farm) throw new HttpError('that farm is not on the main course.', 404);
  const origin = readOrigin(url);
  const products = await env.DB.prepare(
    `SELECT ${PRODUCT_CARD}
     FROM products p
     JOIN farms f ON f.id = p.farm_id
     JOIN catalog_foods c ON c.id = p.food_id
     WHERE p.farm_id = ? AND p.active = 1 AND (p.needs_udaf = 0 OR p.udaf_on = 1)
     ORDER BY p.shop_order, p.id`,
  ).bind(farm.id).all<ProductJoin>();
  const view = farmDetailCard(farm, products.results.length, origin);
  view.heroPhoto = shopperHero({
    heroPhoto: view.heroPhoto,
    products: products.results.map((row) => ({ name: row.food_name, photoKey: row.photo || row.photo_key })),
  });
  const stops = parseFulfillment(farm.fulfillment_json || '').options.map((option) => ({
    zip: option.zip,
    town: shortTown(option.address),
  }));
  return json({
    farm: { ...view, deliveryDay: await weekdayForFarmStops(env, stops) },
    products: products.results.map(productCard),
  });
}

async function productDetail(env: Env, id: number): Promise<Response> {
  const product = await env.DB.prepare(
    `SELECT p.*, c.name AS food_name, c.category, c.photo_key, c.slug AS food_slug,
            f.id AS farm_id, f.slug AS farm_slug, f.name AS farm_name, f.city AS farm_city,
            f.offers_pickup, f.offers_delivery, f.pickup_summary, f.delivery_summary, f.windows_json,
            f.status, f.active AS farm_active, f.is_demo
     FROM products p
     JOIN catalog_foods c ON c.id = p.food_id
     JOIN farms f ON f.id = p.farm_id
     WHERE p.id = ? AND p.active = 1 AND (p.needs_udaf = 0 OR p.udaf_on = 1)`,
  ).bind(id).first<Record<string, unknown>>();
  if (!product || !isShopVisible(String(product.status), Number(product.farm_active))) {
    throw new HttpError('that food is not for sale.', 404);
  }
  const photos = await env.DB.prepare(
    `SELECT role, photo_key, is_stock, sort_order FROM product_photos WHERE product_id = ? ORDER BY sort_order, id`,
  ).bind(id).all<{ role: string; photo_key: string; is_stock: number }>();
  const options = await env.DB.prepare(
    `SELECT id, kind, name, price_cents, unit FROM product_options WHERE product_id = ? ORDER BY sort_order, id`,
  ).bind(id).all<{ id: number; kind: string; name: string; price_cents: number; unit: string }>();
  const more = await env.DB.prepare(
    `SELECT ${PRODUCT_CARD}
     FROM products p
     JOIN farms f ON f.id = p.farm_id
     JOIN catalog_foods c ON c.id = p.food_id
     WHERE p.farm_id = ? AND p.id != ? AND p.active = 1 AND (p.needs_udaf = 0 OR p.udaf_on = 1)
     ORDER BY p.shop_order, p.id
     LIMIT 8`,
  ).bind(product.farm_id, id).all<ProductJoin>();

  const windows = parseWindows(String(product.windows_json || ''));
  return json({
    product: {
      id: product.id,
      name: product.food_name,
      headline: product.headline,
      note: product.note,
      dek: product.dek,
      priceCents: product.price_cents,
      unit: product.unit,
      priceSetter: product.price_setter,
      grownNote: product.grown_note,
      pickedLabel: product.picked_label,
      stockQty: product.stock_qty,
      category: product.category,
      photos: photos.results.length
        ? photos.results.map((photo) => ({ role: photo.role, photo: photo.photo_key, isStock: !!photo.is_stock }))
        : [{ role: 'hero', photo: product.photo_key, isStock: true }],
      options: options.results.map((option) => ({
        id: option.id,
        kind: option.kind,
        name: option.name,
        priceCents: option.price_cents,
        unit: option.unit,
      })),
      farm: {
        id: product.farm_id,
        slug: product.farm_slug,
        name: product.farm_name,
        city: product.farm_city,
        offersPickup: !!product.offers_pickup,
        offersDelivery: !!product.offers_delivery,
        pickupSummary: product.pickup_summary,
        deliverySummary: product.delivery_summary,
        windows,
        isDemo: !!product.is_demo,
        farmPickupOnly: Number(product.farm_pickup_only) === 1,
      },
    },
    more: more.results.map(productCard),
  });
}

async function catalog(env: Env, url: URL): Promise<Response> {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
  const binds: unknown[] = [];
  let where = '';
  if (q) {
    const like = likeTerm(q);
    where = `WHERE lower(c.name) LIKE ? ESCAPE '\\' OR lower(c.synonyms) LIKE ? ESCAPE '\\'
      OR c.id IN (SELECT food_id FROM catalog_varieties WHERE lower(name) LIKE ? ESCAPE '\\')`;
    binds.push(like, like, like);
  }
  const foods = await env.DB.prepare(
    `SELECT c.* FROM catalog_foods c ${where} ORDER BY c.needs_licensed_photo, c.name LIMIT 80`,
  ).bind(...binds).all<{
    id: number;
    slug: string;
    name: string;
    category: string;
    unit: string;
    photo_key: string;
    needs_licensed_photo: number;
  }>();
  const ids = foods.results.map((food) => food.id);
  let varieties: { food_id: number; name: string }[] = [];
  if (ids.length) {
    const got = await env.DB.prepare(
      `SELECT food_id, name FROM catalog_varieties WHERE food_id IN (${placeholders(ids.length)}) ORDER BY sort_order`,
    ).bind(...ids).all<{ food_id: number; name: string }>();
    varieties = got.results;
  }
  return json({
    foods: foods.results.map((food) => ({
      id: food.id,
      slug: food.slug,
      name: food.name,
      category: food.category,
      unit: food.unit,
      photo: food.photo_key,
      needsLicensedPhoto: !!food.needs_licensed_photo,
      varieties: varieties.filter((variety) => variety.food_id === food.id).map((variety) => variety.name),
    })),
  });
}

type CartBody = {
  items?: { productId?: number; optionId?: number | null; qty?: number }[];
  groups?: { farmId?: number; fulfillment?: string; windowLabel?: string; method?: string }[];
  customer?: { name?: string; email?: string; phone?: string };
  address?: { line1?: string; cityZip?: string };
  returnOrigin?: string;
};

async function quote(env: Env, body: CartBody): Promise<Response> {
  const resolved = await resolveCart(env, body);
  return json({ ...presentQuote(resolved), route: resolved.route });
}

async function placeOrder(env: Env, body: CartBody): Promise<Response> {
  const resolved = await resolveCart(env, body);
  const name = (body.customer?.name || '').trim();
  const email = (body.customer?.email || '').trim();
  const phone = (body.customer?.phone || '').trim().slice(0, 40);
  if (name.length < 2) throw new HttpError('add your name so the farm knows it is you.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError('add an email the farm can use.');
  const needsAddress = resolved.priced.groups.some((group) => group.fulfillment === 'delivery');
  const line1 = (body.address?.line1 || '').trim();
  const cityZip = (body.address?.cityZip || '').trim();
  if (needsAddress && (line1.length < 4 || cityZip.length < 4)) throw new HttpError('add a delivery address.');
  const deliveryAddress = needsAddress ? `${line1}, ${cityZip}`.slice(0, 200) : '';
  const route = resolved.route;
  if (needsAddress && !route?.matched) throw new HttpError(route?.line || "we don't deliver there yet. pickup is ready when you are.");
  const publicId = makePublicId();
  const priced = resolved.priced;
  const feeState = needsAddress ? deliveryFeeOnPlace(false) : '';
  const inserted = await env.DB.prepare(
    `INSERT INTO orders (
      public_id, status, payment_status, customer_name, customer_email, customer_phone, delivery_address,
      merchandise_cents, delivery_fee_cents, platform_fee_cents, total_cents, currency, stripe_transfer_group,
      route_id, run_date, route_status, delivery_fee_state, delivery_fee_quoted_cents
    ) VALUES (?, 'placed_test', 'unpaid_test', ?, ?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?)`,
  ).bind(
    publicId, name.slice(0, 80), email.slice(0, 120), phone, deliveryAddress,
    priced.merchandiseCents, priced.deliveryFeeCents, priced.platformFeeCents, priced.totalCents, publicId,
    route?.routeId || null, route?.runDate || '', needsAddress ? 'pending_route' : '', feeState, priced.deliveryFeeCents,
  ).run();
  if (route?.matched && route.routeId && route.runDate) await ensureRun(env, route.routeId, route.runDate);
  const orderId = inserted.meta.last_row_id;
  for (const group of priced.groups) {
    const farm = resolved.farms.get(group.farmId);
    const sub = await env.DB.prepare(
      `INSERT INTO order_farms (
        order_id, farm_id, fulfillment, window_label, merchandise_cents, delivery_fee_cents,
        platform_fee_cents, farm_transfer_cents, stripe_account_id, method, method_note, needs_pickup_time
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      orderId, group.farmId, group.fulfillment, group.windowLabel,
      group.merchandiseCents, group.deliveryFeeCents, group.platformFeeCents, group.farmTransferCents,
      farm?.stripe_account_id || null,
      resolved.handoffMeta.get(group.farmId)?.method || '',
      [resolved.handoffMeta.get(group.farmId)?.note, resolved.handoffMeta.get(group.farmId)?.cooler].filter(Boolean).join(' '),
      orderNeedsPickupTime(
        resolved.pickupByFarm.get(group.farmId) || [],
        (body.groups || []).find((item) => Number(item.farmId) === group.farmId)?.windowLabel || group.windowLabel,
        resolved.pickupTimesByFarm.get(group.farmId) || [],
      ) ? 1 : 0,
    ).run();
    for (const line of group.lines) {
      await env.DB.prepare(
        `INSERT INTO order_items (
          order_farm_id, product_id, option_id, food_name, option_label, unit, quantity, unit_price_cents, line_cents
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        sub.meta.last_row_id, line.productId, line.optionId, line.name, line.optionLabel, line.unit,
        line.qty, line.unitPriceCents, line.lineCents,
      ).run();
    }
  }
  return json({
    order: {
      publicId,
      status: 'placed_test',
      paymentStatus: 'unpaid_test',
      ...presentQuote(resolved),
      customerName: name,
      deliveryAddress,
    },
  }, 201);
}

function shopCheckoutClosed(env: Env, request: Request, returnOrigin?: string): boolean {
  return checkoutClosed({
    hosts: env.CHECKOUT_CLOSED_HOSTS,
    origin: request.headers.get('origin'),
    referer: request.headers.get('referer'),
    host: request.headers.get('host'),
    returnOrigin,
  });
}

async function checkout(env: Env, request: Request, body: CartBody): Promise<Response> {
  if (shopCheckoutClosed(env, request, body.returnOrigin)) throw new HttpError(CHECKOUT_CLOSED_LINE);
  try {
    safeOrigin(body.returnOrigin);
  } catch {
    throw new HttpError('add a return address.');
  }
  const placed = await placeOrder(env, body);
  const data = await placed.json() as { order: { publicId: string } };
  const payment = await openPayment(env, data.order.publicId);
  const shopperEmail = String(body.customer?.email || '');
  if (shopperEmail.includes('@')) {
    await emailFromEnv(env).sendOrderConfirmation({
      to: shopperEmail,
      orderId: data.order.publicId,
      summary: `your order is in. questions? text the team.`,
    });
  }
  return json({ ...data, orderId: data.order.publicId, clientSecret: payment.clientSecret }, 201);
}

async function hostedCheckout(env: Env, request: Request, body: { orderId?: string; returnOrigin?: string }): Promise<Response> {
  if (shopCheckoutClosed(env, request, body.returnOrigin)) throw new HttpError(CHECKOUT_CLOSED_LINE);
  let origin = '';
  try {
    origin = safeOrigin(body.returnOrigin);
  } catch {
    throw new HttpError('add a return address.');
  }
  const orderId = String(body.orderId || '');
  const session = await openCheckout(env, {
    orderPublicId: orderId,
    successUrl: `${origin}/order/${encodeURIComponent(orderId)}?paid=1`,
    cancelUrl: `${origin}/bag`,
    embedded: false,
  });
  if (!session.url) throw new HttpError('stripe did not open the test checkout.');
  return json({ checkoutUrl: session.url });
}

async function assertHuman(env: Env, token: unknown): Promise<void> {
  const ok = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, typeof token === 'string' ? token : '');
  if (!ok) throw new HttpError('please confirm you are a person.');
}

async function orderDetail(env: Env, publicId: string, paymentIntentId = ''): Promise<Response> {
  if (paymentIntentId) {
    try { await confirmPaidIntent(env, publicId, paymentIntentId); } catch { /* the order page still loads */ }
  }
  const order = await env.DB.prepare(`SELECT * FROM orders WHERE public_id = ?`).bind(publicId).first<Record<string, unknown>>();
  if (!order) throw new HttpError('no order with that id.', 404);
  const groups = await env.DB.prepare(
    `SELECT ofm.*, f.name AS farm_name, f.slug AS farm_slug, f.city AS farm_city
     FROM order_farms ofm JOIN farms f ON f.id = ofm.farm_id
     WHERE ofm.order_id = ? ORDER BY ofm.id`,
  ).bind(order.id).all<Record<string, unknown>>();
  const presented = [];
  for (const group of groups.results) {
    const items = await env.DB.prepare(
      `SELECT * FROM order_items WHERE order_farm_id = ? ORDER BY id`,
    ).bind(group.id).all<Record<string, unknown>>();
    presented.push({
      farmId: group.farm_id,
      farmName: group.farm_name,
      farmSlug: group.farm_slug,
      farmCity: group.farm_city,
      fulfillment: group.fulfillment,
      windowLabel: group.window_label,
      method: group.method || '',
      methodNote: group.method_note || '',
      merchandiseCents: group.merchandise_cents,
      deliveryFeeCents: group.delivery_fee_cents,
      platformFeeCents: group.platform_fee_cents,
      farmTransferCents: group.farm_transfer_cents,
      lines: items.results.map((item) => ({
        name: item.food_name,
        optionLabel: item.option_label,
        unit: item.unit,
        qty: item.quantity,
        unitPriceCents: item.unit_price_cents,
        lineCents: item.line_cents,
      })),
    });
  }
  const route = await orderRouteSummary(env, {
    id: Number(order.id),
    route_id: (order.route_id as number | null) || null,
    run_date: String(order.run_date || ''),
    route_status: String(order.route_status || ''),
    delivery_fee_state: String(order.delivery_fee_state || ''),
  });
  return json({
    order: {
      publicId: order.public_id,
      status: order.status,
      paymentStatus: order.payment_status,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      deliveryAddress: order.delivery_address,
      merchandiseCents: order.merchandise_cents,
      deliveryFeeCents: order.delivery_fee_cents,
      platformFeeCents: order.platform_fee_cents,
      totalCents: order.total_cents,
      currency: order.currency,
      createdAt: order.created_at,
      groups: presented,
      route,
    },
  });
}

async function apply(env: Env, body: Record<string, unknown>): Promise<Response> {
  if (typeof body.company === 'string' && body.company.trim()) return json({ ok: true, status: 'pending' });
  const name = clean(body.farmName, 80);
  const contact = clean(body.contactName, 80);
  const email = clean(body.email, 120);
  const city = clean(body.city, 60);
  const what = clean(body.whatYouSell, 400);
  if (!name || !contact || !city || !what) throw new HttpError('farm name, your name, city, and what you sell are required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError('add a real email.');
  const fulfillment = ['pickup', 'delivery', 'both', 'not sure yet'].includes(String(body.fulfillment))
    ? String(body.fulfillment)
    : 'not sure yet';
  const sellNow = Array.isArray(body.sellNow) ? body.sellNow.map((item) => clean(item, 40)).filter(Boolean).join(', ').slice(0, 200) : '';
  const offersPickup = fulfillment === 'pickup' || fulfillment === 'both' ? 1 : 0;
  const offersDelivery = fulfillment === 'delivery' || fulfillment === 'both' ? 1 : 0;
  const farmSlug = await uniqueSlug(env, name);
  const repCode = clean(body.rep, 12).toLowerCase();
  const repId = repCode ? await repIdForCode(env, repCode) : null;
  if (repCode && !repId) throw new HttpError('that referral code is not one of ours.');
  await env.DB.prepare(
    `INSERT INTO farms (
      slug, name, farmer_names, email, phone, city, state, what_you_sell, sell_now, fulfillment_pref, link,
      offers_pickup, offers_delivery, bio, status, active, is_demo, card_foods, rep_id
    ) VALUES (?, ?, ?, ?, ?, ?, 'UT', ?, ?, ?, ?, ?, ?, ?, 'pending', 0, 0, ?, ?)`,
  ).bind(
    farmSlug, name, contact, email, clean(body.phone, 40), city, what, sellNow, fulfillment, clean(body.link, 200),
    offersPickup, offersDelivery, `${contact}. ${what}`.slice(0, 240), what, repId,
  ).run();
  return json({ ok: true, status: 'pending', slug: farmSlug }, 201);
}

function nextMonday(from = new Date()): string {
  const day = from.getUTCDay();
  const add = (8 - day) % 7;
  const date = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + add));
  return date.toISOString().slice(0, 10);
}

async function farmOrders(env: Env, farm: FarmRow): Promise<Response> {
  const rows = await env.DB.prepare(
    `SELECT ofm.merchandise_cents, o.created_at AS order_created,
            (SELECT group_concat(food_name, ', ') FROM order_items WHERE order_farm_id = ofm.id) AS foods,
            (SELECT status FROM farm_transfers WHERE order_farm_id = ofm.id LIMIT 1) AS transfer_status
     FROM order_farms ofm JOIN orders o ON o.id = ofm.order_id
     WHERE ofm.farm_id = ? ORDER BY ofm.id DESC LIMIT 30`,
  ).bind(farm.id).all<{ merchandise_cents: number; order_created: string; foods: string | null; transfer_status: string | null }>();
  return json({
    orders: rows.results.map((row) => {
      const itemCents = Number(row.merchandise_cents) || 0;
      const feeCents = connectPlatformFeeCents(itemCents, readConnectFee(env));
      const when = row.order_created ? new Date(`${row.order_created.replace(' ', 'T')}Z`) : new Date();
      const payoutDate = nextMonday(Number.isNaN(when.getTime()) ? new Date() : when);
      const keepCents = Math.max(0, itemCents - feeCents);
      const monday = new Date(`${payoutDate}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
      const created = Number.isNaN(when.getTime()) ? '' : when.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
      return {
        foods: (row.foods || 'an order').toLowerCase(),
        keepCents,
        when: created,
        status: row.transfer_status === 'transferred' ? 'paid' : 'pending',
        line: `you'll get $${(keepCents / 100).toFixed(2)} on monday, ${monday}`,
      };
    }),
    note: FARM_CUT_LINE,
  });
}

async function farmPack(env: Env, farm: FarmRow): Promise<Response> {
  const rows = await env.DB.prepare(
    `SELECT ofm.id, ofm.fulfillment, ofm.window_label, ofm.method, ofm.packed, o.customer_name, o.created_at
     FROM order_farms ofm JOIN orders o ON o.id = ofm.order_id
     WHERE ofm.farm_id = ? AND o.payment_status = 'paid_test'
     ORDER BY ofm.id DESC LIMIT 80`,
  ).bind(farm.id).all<{ id: number; fulfillment: string; window_label: string; method: string; packed: number; customer_name: string; created_at: string }>();
  const ids = rows.results.map((row) => Number(row.id));
  const itemMap = new Map<number, { qty: number; name: string }[]>();
  if (ids.length) {
    const items = await env.DB.prepare(
      `SELECT order_farm_id, quantity, food_name FROM order_items
       WHERE order_farm_id IN (${placeholders(ids.length)}) ORDER BY id`,
    ).bind(...ids).all<{ order_farm_id: number; quantity: number; food_name: string }>();
    for (const item of items.results) {
      const list = itemMap.get(Number(item.order_farm_id)) || [];
      list.push({ qty: Number(item.quantity) || 0, name: item.food_name || '' });
      itemMap.set(Number(item.order_farm_id), list);
    }
  }
  const bags: PackBag[] = rows.results.map((row) => ({
    id: Number(row.id),
    shopper: (row.customer_name || 'shopper').trim().toLowerCase() || 'shopper',
    fulfillment: row.method && isHandoffId(row.method) ? handoffPill(row.method) : (row.fulfillment === 'delivery' ? 'delivery' : 'farm stand'),
    windowLabel: (row.window_label || '').trim().toLowerCase(),
    packed: Number(row.packed) === 1,
    items: packItemLine(itemMap.get(Number(row.id)) || []),
    createdAt: row.created_at || '',
  }));
  return json({ days: groupPackDays(bags) });
}

async function setFarmPack(env: Env, farm: FarmRow, body: { orderFarmId?: unknown; packed?: unknown }): Promise<Response> {
  const id = Number(body.orderFarmId);
  if (!Number.isInteger(id) || id < 1) throw new HttpError('that bag is not on your stand.', 404);
  const row = await env.DB.prepare(`SELECT id FROM order_farms WHERE id = ? AND farm_id = ?`).bind(id, farm.id).first();
  if (!row) throw new HttpError('that bag is not on your stand.', 404);
  const packed = body.packed === true || body.packed === 1 || body.packed === '1' ? 1 : 0;
  await env.DB.prepare(`UPDATE order_farms SET packed = ? WHERE id = ? AND farm_id = ?`).bind(packed, id, farm.id).run();
  return farmPack(env, farm);
}

async function saveListingPickupTimes(env: Env, token: string, body: { times?: unknown }): Promise<Response> {
  const row = await env.DB.prepare(`SELECT id FROM listing_drafts WHERE token = ?`).bind(token).first<{ id: number }>();
  if (!row) throw new HttpError('that listing was not found.', 404);
  const times = readPickupTimes(body.times);
  await env.DB.prepare(`UPDATE listing_drafts SET pickup_times_json = ? WHERE id = ?`).bind(JSON.stringify(times), row.id).run();
  return json({ saved: true, times });
}

async function saveFarmPickupTimes(env: Env, farm: { id: number }, body: { times?: unknown }): Promise<Response> {
  const times = readPickupTimes(body.times);
  await env.DB.prepare(`UPDATE farms SET pickup_times_json = ? WHERE id = ?`).bind(JSON.stringify(times), farm.id).run();
  return json({ saved: true, times });
}

async function farmDesk(request: Request, env: Env, method: string, path: string): Promise<Response> {
  const farm = await requireFarm(request, env);
  if (method === 'GET' && path === '/api/farm/orders') return farmOrders(env, farm);
  if (method === 'GET' && path === '/api/farm/pack') return farmPack(env, farm);
  if (method === 'POST' && path === '/api/farm/pack') return setFarmPack(env, farm, await readJson(request));
  if (method === 'POST' && path === '/api/farm/pickup-times') return saveFarmPickupTimes(env, farm, await readJson(request));
  if (method === 'GET' && path === '/api/farm/me') {
    const products = await farmProducts(env, farm.id);
    return json({ farm: privateFarm(farm), products });
  }
  if (method === 'PATCH' && path === '/api/farm/me') {
    const body = await readJson<Record<string, unknown>>(request);
    let offersPickup = body.offersPickup === undefined ? farm.offers_pickup : (body.offersPickup ? 1 : 0);
    let offersDelivery = body.offersDelivery === undefined ? farm.offers_delivery : (body.offersDelivery ? 1 : 0);
    let pickupSummary = body.pickupSummary === undefined ? farm.pickup_summary : clean(body.pickupSummary, 40);
    let deliverySummary = body.deliverySummary === undefined ? farm.delivery_summary : clean(body.deliverySummary, 40);
    let pickupAddress = body.pickupAddress === undefined ? farm.pickup_address : clean(body.pickupAddress, 160);
    let fulfillmentOptions = farm.fulfillment_options || '';
    let orderCutoff = body.orderCutoff === undefined ? (farm.order_cutoff || '') : clean(body.orderCutoff, 80);
    if (body.handoffs && typeof body.handoffs === 'object') {
      const handoff = parseHandoff(body.handoffs, emptyHandoff());
      if (!anyOn(handoff)) throw new HttpError('turn on at least one way for shoppers to get the food.');
      const flags = flagsFor(handoff);
      offersPickup = flags.offersPickup;
      offersDelivery = flags.offersDelivery;
      pickupSummary = handoff.farm_stand.hours || handoff.self_serve.spot || handoff.market_hub.hours || pickupSummary;
      deliverySummary = [handoff.home_delivery.day, handoff.home_delivery.window].filter(Boolean).join(' ') || deliverySummary;
      if (handoff.farm_stand.address) pickupAddress = handoff.farm_stand.address;
      fulfillmentOptions = JSON.stringify(handoff);
    }
    if (!offersPickup && !offersDelivery) throw new HttpError('choose pickup, delivery, or both.');
    await env.DB.prepare(
      `UPDATE farms SET offers_pickup = ?, offers_delivery = ?, pickup_summary = ?, delivery_summary = ?, bio = ?, pickup_spot = ?, pickup_address = ?, pickup_line = ?, fulfillment_options = ?, order_cutoff = ? WHERE id = ?`,
    ).bind(
      offersPickup,
      offersDelivery,
      pickupSummary,
      deliverySummary,
      body.bio === undefined ? farm.bio : clean(body.bio, 400),
      body.pickupSpot === undefined ? farm.pickup_spot : clean(body.pickupSpot, 400),
      pickupAddress,
      body.pickupLine === undefined ? (farm.pickup_line || '') : clean(body.pickupLine, 120),
      fulfillmentOptions,
      orderCutoff,
      farm.id,
    ).run();
    const next = await mustFarm(env, farm.id);
    return json({ farm: privateFarm(next) });
  }
  if (method === 'POST' && path === '/api/farm/products') return addProduct(env, farm, await readJson(request));
  const edit = path.match(/^\/api\/farm\/products\/(\d+)$/);
  if (method === 'PATCH' && edit) return editProduct(env, farm, Number(edit[1]), await readJson(request));
  const photo = path.match(/^\/api\/farm\/products\/(\d+)\/photo$/);
  if (method === 'POST' && photo) return uploadPhoto(env, farm, Number(photo[1]), await readJson(request, PHOTO_RULES.maxStoredChars + 20_000));
  throw new HttpError('not found.', 404);
}

async function addProduct(env: Env, farm: FarmRow, body: Record<string, unknown>): Promise<Response> {
  const foodId = Number(body.foodId);
  const food = await env.DB.prepare(`SELECT * FROM catalog_foods WHERE id = ?`).bind(foodId).first<{
    id: number; name: string; unit: string; photo_key: string; category: string;
  }>();
  if (!food) throw new HttpError('pick a food from the main course catalog.');
  const existing = await env.DB.prepare(
    `SELECT id FROM products WHERE farm_id = ? AND food_id = ?`,
  ).bind(farm.id, food.id).first();
  if (existing) throw new HttpError('you already sell that. edit the price below.', 409);
  const price = money(body.priceCents);
  const unit = clean(body.unit, 24) || food.unit;
  const headline = clean(body.headline, 80) || food.name;
  const note = clean(body.note, 80);
  const dek = clean(body.dek, 140) || note;
  const stock = clampInt(body.stockQty, 0, 9999, 0);
  const flagged = udafType(`${food.name} ${food.category}`);
  const asked = String(body.needsUdafCheck ?? '').trim().toLowerCase();
  const fromDraft = asked === 'yes' || asked === 'true' || body.needsUdafCheck === true;
  const gate = shopFlagsForUdafCheck(fromDraft || !!flagged);
  const inserted = await env.DB.prepare(
    `INSERT INTO products (
      farm_id, food_id, headline, note, dek, price_cents, unit, price_setter, grown_note, picked_label, stock_qty, in_season, sort_order, active, needs_udaf, udaf_on
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 80, ?, ?, 0)`,
  ).bind(
    farm.id, food.id, headline, note, dek, price, unit,
    farm.farmer_names.split(' ')[0] || 'the farm',
    clean(body.grownNote, 80), clean(body.pickedLabel, 40) || 'this week', stock,
    gate.needsUdaf ? 0 : 1, gate.needsUdaf,
  ).run();
  const productId = inserted.meta.last_row_id;
  const varietyNames = Array.isArray(body.varietyNames) ? body.varietyNames.map((name) => clean(name, 40)).filter(Boolean).slice(0, 6) : [];
  let sort = 0;
  for (const name of varietyNames) {
    await env.DB.prepare(
      `INSERT INTO product_options (product_id, kind, name, price_cents, unit, sort_order) VALUES (?, 'variety', ?, ?, ?, ?)`,
    ).bind(productId, name, price, unit, sort).run();
    sort += 1;
  }
  if (Array.isArray(body.packs)) {
    for (const pack of body.packs.slice(0, 5) as Record<string, unknown>[]) {
      const packName = clean(pack.name, 40);
      if (!packName) continue;
      await env.DB.prepare(
        `INSERT INTO product_options (product_id, kind, name, price_cents, unit, sort_order) VALUES (?, 'pack', ?, ?, ?, ?)`,
      ).bind(productId, packName, money(pack.priceCents), clean(pack.unit, 24) || packName, sort).run();
      sort += 1;
    }
  }
  const shots: [string, string][] = [
    ['hero', food.photo_key],
    ['hands', food.photo_key],
    ['farm', 'placeholder'],
    ['packaging', 'placeholder'],
  ];
  for (let i = 0; i < shots.length; i += 1) {
    await env.DB.prepare(
      `INSERT INTO product_photos (product_id, sort_order, role, photo_key, is_stock) VALUES (?, ?, ?, ?, 1)`,
    ).bind(productId, i, shots[i][0], shots[i][1]).run();
  }
  return json({ product: await oneProduct(env, farm.id, Number(productId)) }, 201);
}

async function editProduct(env: Env, farm: FarmRow, productId: number, body: Record<string, unknown>): Promise<Response> {
  const product = await env.DB.prepare(`SELECT * FROM products WHERE id = ? AND farm_id = ?`).bind(productId, farm.id).first<Record<string, unknown>>();
  if (!product) throw new HttpError('that product is not yours.', 404);
  const price = body.priceCents === undefined ? product.price_cents : money(body.priceCents);
  const stock = body.stockQty === undefined ? product.stock_qty : clampInt(body.stockQty, 0, 9999, 0);
  if (body.active && product.needs_udaf && !product.udaf_on) {
    throw new HttpError('this needs a udaf check. it stays off until the main course verifies the document and turns it on.');
  }
  const active = body.active === undefined ? product.active : (body.active ? 1 : 0);
  const farmPickupOnly = body.farmPickupOnly === undefined ? Number(product.farm_pickup_only) || 0 : (body.farmPickupOnly ? 1 : 0);
  await env.DB.prepare(
    `UPDATE products SET price_cents = ?, stock_qty = ?, active = ?, headline = ?, note = ?, dek = ?, unit = ?, grown_note = ?, farm_pickup_only = ? WHERE id = ?`,
  ).bind(
    price, stock, active,
    body.headline === undefined ? product.headline : clean(body.headline, 80),
    body.note === undefined ? product.note : clean(body.note, 80),
    body.dek === undefined ? product.dek : clean(body.dek, 140),
    body.unit === undefined ? product.unit : clean(body.unit, 24),
    body.grownNote === undefined ? product.grown_note : clean(body.grownNote, 80),
    farmPickupOnly,
    productId,
  ).run();
  if (body.priceCents !== undefined) {
    await env.DB.prepare(`UPDATE product_options SET price_cents = ? WHERE product_id = ? AND kind = 'variety'`).bind(price, productId).run();
  }
  return json({ product: await oneProduct(env, farm.id, productId) });
}

async function uploadPhoto(env: Env, farm: FarmRow, productId: number, body: Record<string, unknown>): Promise<Response> {
  const product = await env.DB.prepare(`SELECT id FROM products WHERE id = ? AND farm_id = ?`).bind(productId, farm.id).first();
  if (!product) throw new HttpError('that product is not yours.', 404);
  const role = PHOTO_ROLES.has(String(body.role)) ? String(body.role) : 'hero';
  const dataUrl = String(body.dataUrl || '');
  if (dataUrl.length > PHOTO_RULES.maxStoredChars) {
    return json({ accepted: false, reason: 'that photo is too heavy to store in this preview. stock photo kept.' });
  }
  const check = assessPhoto({
    width: Number(body.width),
    height: Number(body.height),
    byteSize: Number(body.byteSize),
  });
  if (!check.ok) return json({ accepted: false, reason: check.reason });
  let bytes: Uint8Array;
  try {
    bytes = decodeJpegDataUrl(dataUrl);
  } catch {
    return json({ accepted: false, reason: 'photo must be a jpeg. stock photo kept.' });
  }
  const size = jpegSize(bytes);
  if (!size || Math.min(size.width, size.height) < PHOTO_RULES.minEdge) {
    return json({ accepted: false, reason: 'the saved photo is still under 800px on the short side. stock photo kept.' });
  }
  const existing = await env.DB.prepare(
    `SELECT id FROM product_photos WHERE product_id = ? AND role = ?`,
  ).bind(productId, role).first<{ id: number }>();
  const store = photoStore(env);
  const stored = store.kind === 'r2' ? await store.put(`${productId}-${role}`, bytes, 'image/jpeg') : dataUrl;
  if (existing) {
    await env.DB.prepare(`UPDATE product_photos SET photo_key = ?, is_stock = 0 WHERE id = ?`).bind(stored, existing.id).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO product_photos (product_id, sort_order, role, photo_key, is_stock) VALUES (?, 0, ?, ?, 0)`,
    ).bind(productId, role, stored).run();
  }
  return json({ accepted: true, role, product: await oneProduct(env, farm.id, productId) });
}

async function resolveCart(env: Env, body: CartBody) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length || items.length > 40) throw new HttpError(items.length ? 'that is a lot for one bag.' : 'your bag is empty.');
  const ids = [...new Set(items.map((item) => Number(item.productId)).filter((id) => Number.isInteger(id) && id > 0))];
  if (!ids.length) throw new HttpError('your bag is empty.');
  const products = await env.DB.prepare(
    `SELECT p.id, p.farm_id, p.price_cents, p.unit, p.stock_qty, p.active AS product_active, p.needs_udaf, p.udaf_on, p.note, p.dek, p.headline,
            c.name AS food_name, c.photo_key,
            f.name AS farm_name, f.slug AS farm_slug, f.city, f.status, f.active AS farm_active,
            f.offers_pickup, f.offers_delivery, f.pickup_summary, f.delivery_summary, f.windows_json, f.stripe_account_id,
            f.fulfillment_options, f.order_cutoff, f.pickup_address, f.pickup_line, f.pickup_spot,
            p.farm_pickup_only,
            (SELECT ph.photo_key FROM product_photos ph WHERE ph.product_id = p.id ORDER BY ph.sort_order, ph.id LIMIT 1) AS photo
     FROM products p
     JOIN farms f ON f.id = p.farm_id
     JOIN catalog_foods c ON c.id = p.food_id
     WHERE p.id IN (${placeholders(ids.length)})`,
  ).bind(...ids).all<ProductJoin>();
  const byId = new Map(products.results.map((row) => [row.id, row]));
  const optionIds = [...new Set(items.map((item) => Number(item.optionId)).filter((id) => Number.isInteger(id) && id > 0))];
  const optionById = new Map<number, { id: number; product_id: number; name: string; price_cents: number; unit: string }>();
  if (optionIds.length) {
    const options = await env.DB.prepare(
      `SELECT id, product_id, name, price_cents, unit FROM product_options WHERE id IN (${placeholders(optionIds.length)})`,
    ).bind(...optionIds).all<{ id: number; product_id: number; name: string; price_cents: number; unit: string }>();
    for (const option of options.results) optionById.set(option.id, option);
  }
  const counts = await env.DB.prepare(
    `SELECT product_id, COUNT(*) AS n FROM product_options WHERE product_id IN (${placeholders(ids.length)}) GROUP BY product_id`,
  ).bind(...ids).all<{ product_id: number; n: number }>();
  const hasOptions = new Map(counts.results.map((row) => [row.product_id, row.n]));

  const incoming: IncomingItem[] = [];
  for (const item of items) {
    const product = byId.get(Number(item.productId));
    if (!product || !shopperCanSeeProduct({ active: product.product_active, needsUdaf: product.needs_udaf, udafOn: product.udaf_on }) || !isShopVisible(product.status, product.farm_active)) {
      throw new HttpError('something in your bag is no longer for sale.');
    }
    const qty = Math.floor(Number(item.qty));
    if (qty < 1 || qty > 99) throw new HttpError('pick a quantity between 1 and 99.');
    let unitPrice = product.price_cents;
    let optionLabel = '';
    let unit = product.unit;
    let optionId: number | null = null;
    if (item.optionId) {
      const option = optionById.get(Number(item.optionId));
      if (!option || option.product_id !== product.id) throw new HttpError('pick a size or variety that this farm sells.');
      unitPrice = option.price_cents;
      optionLabel = option.name;
      unit = option.unit;
      optionId = option.id;
    } else if ((hasOptions.get(product.id) || 0) > 0) {
      throw new HttpError(`pick a size or variety for ${product.food_name}.`);
    }
    incoming.push({
      farmId: product.farm_id,
      productId: product.id,
      optionId,
      qty,
      unitPriceCents: unitPrice,
      name: product.food_name,
      optionLabel,
      unit,
    });
  }

  const grouped = groupLines(incoming);
  for (const lines of grouped) {
    const totals = new Map<number, number>();
    for (const line of lines) totals.set(line.productId, (totals.get(line.productId) || 0) + line.qty);
    for (const [productId, qty] of totals) {
      const product = byId.get(productId)!;
      if (qty > product.stock_qty) throw new HttpError(`only ${product.stock_qty} left of ${product.food_name}.`);
    }
  }

  const addressThere = `${body.address?.line1 || ''}${body.address?.cityZip || ''}`.trim().length > 0;
  const route = addressThere
    ? await lookupRoute(env, body.address?.line1 || '', body.address?.cityZip || '', true)
    : null;
  const routeLabels = route?.matched ? route.slots.map((slot) => slot.label) : [];
  const farmIds = [...new Set(products.results.map((row) => row.farm_id))];
  const pickupByFarm = new Map<number, ReturnType<typeof parseFulfillment>['options']>();
  const pickupTimesByFarm = new Map<number, ReturnType<typeof readPickupTimes>>();
  if (farmIds.length) {
    const stored = await env.DB.prepare(
      `SELECT id, fulfillment_json, pickup_times_json FROM farms WHERE id IN (${placeholders(farmIds.length)})`,
    ).bind(...farmIds).all<{ id: number; fulfillment_json: string; pickup_times_json?: string }>();
    for (const farm of stored.results) {
      const options = parseFulfillment(farm.fulfillment_json || '').options;
      if (options.length) pickupByFarm.set(farm.id, options);
      pickupTimesByFarm.set(farm.id, readPickupTimes(farm.pickup_times_json || ''));
    }
  }
  const requested = new Map((body.groups || []).map((group) => [Number(group.farmId), group]));
  const farms = new Map<number, ProductJoin>();
  const shopperZip = digitsZip(parseAddress(body.address?.line1 || '', body.address?.cityZip || '').zip);
  const rankedByFarm = new Map<number, ReturnType<typeof parseFulfillment>['options']>();
  const handoffMeta = new Map<number, {
    method: HandoffId;
    when: string;
    note: string;
    publicNote: string;
    cooler: string;
    cutoff: string;
    feeCents: number | null;
    minimumCents: number | null;
    methods: { id: HandoffId; label: string; when: string; instructions: string }[];
  }>();
  const input = grouped.map((lines) => {
    const row = byId.get(lines[0].productId)!;
    farms.set(row.farm_id, row);
    const ask = requested.get(row.farm_id);
    const farmPickup = pickupByFarm.get(row.farm_id) || [];
    const ordered = orderPickupOptions(farmPickup, shopperZip);
    const shownOptions = ordered.length ? ordered : farmPickup;
    if (shownOptions.length) rankedByFarm.set(row.farm_id, shownOptions);
    const handoff = parseHandoff(row.fulfillment_options || '', legacyHandoff(row));
    const restricted = lines.some((line) => Number(byId.get(line.productId)?.farm_pickup_only) === 1);
    let askedFulfillment = ask?.fulfillment === 'pickup' || ask?.fulfillment === 'delivery' ? ask.fulfillment : '';
    if (!askedFulfillment) askedFulfillment = shownOptions.length ? 'pickup' : row.offers_delivery ? 'delivery' : 'pickup';
    if (askedFulfillment === 'delivery' && !route?.matched && (row.offers_pickup || shownOptions.length) && ask?.method !== 'home_delivery') {
      askedFulfillment = 'pickup';
    }
    const picked = chooseMethod({ handoff, asked: ask?.method, fulfillment: askedFulfillment, restricted });
    if ('error' in picked) throw new HttpError(picked.error);
    let fulfillment: Fulfillment = handoffKind(picked.id);
    const askedDelivery = askedFulfillment === 'delivery' || fulfillment === 'delivery';
    if (fulfillment === 'delivery' && !route?.matched) throw new HttpError(route?.line || "we don't deliver there yet. pickup is ready when you are.");
    if (fulfillment === 'pickup' && !row.offers_pickup && !shownOptions.length && !anyPickupMethod(handoff)) {
      throw new HttpError(`${row.farm_name} does not offer pickup.`);
    }
    const windows = parseWindows(row.windows_json);
    const pickupSlots = shownOptions.length
      ? shownOptions.map((option) => ({ day: option.schedule, label: pickupChoiceLabel(option) }))
      : windows.pickup;
    const choices = fulfillment === 'delivery' && routeLabels.length
      ? routeLabels.map((label) => ({ day: '', label }))
      : fulfillment === 'delivery'
        ? []
        : pickupSlots;
    const requestedLabel = (ask?.windowLabel || '').trim();
    const switchedToPickup = askedDelivery && fulfillment === 'pickup';
    let windowLabel = choices[0]?.label || '';
    if (!switchedToPickup && requestedLabel && choices.some((choice) => choice.label === requestedLabel)) {
      windowLabel = requestedLabel.slice(0, 80);
    } else if (!switchedToPickup && requestedLabel && fulfillment === 'pickup' && !choices.length) {
      windowLabel = requestedLabel.slice(0, 80);
    } else if (!switchedToPickup && requestedLabel && fulfillment === 'pickup' && choices.length && picked.id === 'farm_stand' && shownOptions.length) {
      throw new HttpError(`that window is not open at ${row.farm_name}.`);
    }
    const routeLabel = fulfillment === 'delivery' ? windowLabel : '';
    const when = methodWhen(picked.id, handoff, routeLabel) || windowLabel;
    windowLabel = when.slice(0, 80);
    const names = lines.map((line) => line.name);
    const open = enabledMethods(handoff, restricted);
    handoffMeta.set(row.farm_id, {
      method: picked.id,
      when: windowLabel,
      note: methodInstructions(picked.id, handoff, true),
      publicNote: methodInstructions(picked.id, handoff, false),
      cooler: coolerNote(picked.id, handoff, names),
      cutoff: cutoffLine(row.order_cutoff || ''),
      feeCents: picked.id === 'home_delivery' ? handoff.home_delivery.feeCents : null,
      minimumCents: picked.id === 'home_delivery' ? handoff.home_delivery.minimumCents : null,
      methods: open.map((id) => ({
        id,
        label: handoffPill(id),
        when: methodWhen(id, handoff, id === 'home_delivery' ? (routeLabels[0] || '') : ''),
        instructions: methodInstructions(id, handoff, false),
      })),
    });
    return { farmId: row.farm_id, fulfillment, windowLabel, lines };
  });
  const priced = priceGroups(input, readRates(env));
  for (const group of priced.groups) {
    const meta = handoffMeta.get(group.farmId);
    if (!meta) continue;
    if (meta.minimumCents && group.merchandiseCents < meta.minimumCents) {
      throw new HttpError(`add a bit more for delivery. the minimum is $${(meta.minimumCents / 100).toFixed(2)}.`);
    }
    if (meta.feeCents != null && group.fulfillment === 'delivery') {
      const delta = meta.feeCents - group.deliveryFeeCents;
      group.deliveryFeeCents = meta.feeCents;
      priced.deliveryFeeCents += delta;
      priced.totalCents += delta;
    }
  }
  return { priced, byId, farms, route, pickupByFarm, pickupTimesByFarm, rankedByFarm, handoffMeta };
}

function anyPickupMethod(handoff: ReturnType<typeof parseHandoff>): boolean {
  return handoff.farm_stand.on || handoff.self_serve.on || handoff.host_drop.on || handoff.market_hub.on || handoff.meetup.on;
}

function presentQuote(resolved: Awaited<ReturnType<typeof resolveCart>>) {
  const { priced, byId } = resolved;
  return {
    groups: priced.groups.map((group) => {
      const row = byId.get(group.lines[0].productId)!;
      return {
        farmId: group.farmId,
        farmName: row.farm_name,
        farmSlug: row.farm_slug,
        farmCity: row.city,
        fulfillment: group.fulfillment,
        windowLabel: group.windowLabel,
        method: resolved.handoffMeta.get(group.farmId)?.method || '',
        methodLabel: resolved.handoffMeta.get(group.farmId) ? shopperLine(resolved.handoffMeta.get(group.farmId)!.method, resolved.handoffMeta.get(group.farmId)!.when) : '',
        instructions: resolved.handoffMeta.get(group.farmId)?.publicNote || '',
        cooler: resolved.handoffMeta.get(group.farmId)?.cooler || '',
        cutoff: resolved.handoffMeta.get(group.farmId)?.cutoff || '',
        methods: resolved.handoffMeta.get(group.farmId)?.methods || [],
        offersPickup: !!row.offers_pickup,
        offersDelivery: !!row.offers_delivery,
        pickupSummary: row.pickup_summary,
        deliverySummary: row.delivery_summary,
        pickupOptions: resolved.rankedByFarm.get(group.farmId) || [],
        windows: {
          ...parseWindows(row.windows_json),
          pickup: (resolved.rankedByFarm.get(group.farmId) || []).length
            ? resolved.rankedByFarm.get(group.farmId)!.map((option) => ({ day: option.schedule, label: pickupChoiceLabel(option) }))
            : parseWindows(row.windows_json).pickup,
        },
        merchandiseCents: group.merchandiseCents,
        deliveryFeeCents: group.deliveryFeeCents,
        platformFeeCents: group.platformFeeCents,
        farmTransferCents: group.farmTransferCents,
        lines: group.lines.map((line) => {
          const product = byId.get(line.productId)!;
          return { ...line, photo: product.photo || product.photo_key, note: product.note };
        }),
      };
    }),
    merchandiseCents: priced.merchandiseCents,
    deliveryFeeCents: priced.deliveryFeeCents,
    platformFeeCents: priced.platformFeeCents,
    totalCents: priced.totalCents,
    currency: 'usd',
  };
}

async function farmProducts(env: Env, farmId: number) {
  const products = await env.DB.prepare(
    `SELECT p.*, c.name AS food_name, c.photo_key
     FROM products p JOIN catalog_foods c ON c.id = p.food_id
     WHERE p.farm_id = ? ORDER BY p.shop_order, p.id`,
  ).bind(farmId).all<Record<string, unknown>>();
  const out = [];
  for (const product of products.results) out.push(await shapeOwned(env, product));
  return out;
}

async function oneProduct(env: Env, farmId: number, productId: number) {
  const product = await env.DB.prepare(
    `SELECT p.*, c.name AS food_name, c.photo_key
     FROM products p JOIN catalog_foods c ON c.id = p.food_id
     WHERE p.id = ? AND p.farm_id = ?`,
  ).bind(productId, farmId).first<Record<string, unknown>>();
  if (!product) throw new HttpError('product not found.', 404);
  return shapeOwned(env, product);
}

async function shapeOwned(env: Env, product: Record<string, unknown>) {
  const photos = await env.DB.prepare(
    `SELECT role, photo_key, is_stock FROM product_photos WHERE product_id = ? ORDER BY sort_order, id`,
  ).bind(product.id).all<{ role: string; photo_key: string; is_stock: number }>();
  const options = await env.DB.prepare(
    `SELECT id, kind, name, price_cents, unit FROM product_options WHERE product_id = ? ORDER BY sort_order, id`,
  ).bind(product.id).all<{ id: number; kind: string; name: string; price_cents: number; unit: string }>();
  return {
    id: product.id,
    name: product.food_name,
    headline: product.headline,
    note: product.note,
    dek: product.dek,
    priceCents: product.price_cents,
    unit: product.unit,
    stockQty: product.stock_qty,
    active: !!product.active,
    needsUdaf: !!product.needs_udaf,
    udafOn: !!product.udaf_on,
    udafLabel: product.needs_udaf ? 'needs UDAF check' : '',
    grownNote: product.grown_note,
    farmPickupOnly: Number(product.farm_pickup_only) === 1,
    photo: photos.results[0]?.photo_key || product.photo_key,
    photos: photos.results.map((photo) => ({ role: photo.role, photo: photo.photo_key, isStock: !!photo.is_stock })),
    options: options.results,
  };
}

const PRODUCT_CARD = `p.id, p.headline, p.note, p.dek, p.price_cents, p.unit, p.stock_qty, p.in_season,
  c.name AS food_name, c.category, c.photo_key,
  f.id AS farm_id, f.slug AS farm_slug, f.name AS farm_name, f.city AS farm_city, f.is_demo,
  (SELECT ph.photo_key FROM product_photos ph WHERE ph.product_id = p.id ORDER BY ph.sort_order, ph.id LIMIT 1) AS photo`;

function productCard(row: ProductJoin) {
  return {
    id: row.id,
    name: row.food_name,
    headline: row.headline,
    note: row.note,
    dek: row.dek,
    priceCents: row.price_cents,
    unit: row.unit,
    stockQty: row.stock_qty,
    inSeason: !!row.in_season,
    category: row.category,
    photo: row.photo || row.photo_key,
    farmId: row.farm_id,
    farmSlug: row.farm_slug,
    farmName: row.farm_name,
    farmCity: row.farm_city,
    farmIsDemo: !!row.is_demo,
  };
}

function farmCard(row: FarmRow, origin: LatLng | null) {
  const milesAway = origin && row.lat != null && row.lng != null
    ? roundMiles(haversineMiles(origin, { lat: row.lat, lng: row.lng }))
    : null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    state: row.state,
    milesAway,
    offersPickup: !!row.offers_pickup,
    offersDelivery: !!row.offers_delivery,
    pickupSummary: row.pickup_summary,
    deliverySummary: row.delivery_summary,
    heroPhoto: row.hero_photo,
    profilePhoto: row.profile_photo || '',
    pickupLine: pickupTownLine(parseFulfillment(row.fulfillment_json || '').options, row.pickup_line || ''),
    pickupDays: pickupDayLabel(parseFulfillment(row.fulfillment_json || '').options),
    meetLine: row.meet_line || '',
    cardFoods: row.card_foods,
    isDemo: !!row.is_demo,
    statValue: row.stat_value,
    statLabel: row.stat_label,
    sinceYear: row.since_year,
  };
}

function farmDetailCard(row: FarmRow, productCount: number, origin: LatLng | null = null) {
  return {
    ...farmCard(row, origin),
    farmerNames: row.farmer_names,
    bio: row.bio,
    about: row.about,
    pickupAddress: row.pickup_address,
    pickupSpot: row.pickup_spot,
    windows: parseWindows(row.windows_json),
    productCount,
    handoffs: parseHandoff(row.fulfillment_options || '', legacyHandoff(row)),
    orderCutoff: cutoffLine(row.order_cutoff || ''),
  };
}

function privateFarm(row: FarmRow) {
  const flags = row as FarmRow & { stripe_charges_enabled?: number; stripe_payouts_enabled?: number };
  return {
    ...farmDetailCard(row, 0),
    email: row.email,
    status: row.status,
    active: !!row.active,
    bankConnected: Number(flags.stripe_charges_enabled) === 1 && Number(flags.stripe_payouts_enabled) === 1,
    orderCutoffRaw: row.order_cutoff || '',
    pickupStops: parseFulfillment(row.fulfillment_json || '').options.map(pickupStopView),
  };
}

function parseWindows(raw: string): { pickup: { day: string; label: string }[]; delivery: { day: string; label: string }[] } {
  try {
    const value = JSON.parse(raw) as { pickup?: { day: string; label: string }[]; delivery?: { day: string; label: string }[] };
    return {
      pickup: Array.isArray(value.pickup) ? value.pickup : [],
      delivery: Array.isArray(value.delivery) ? value.delivery : [],
    };
  } catch {
    return { pickup: [], delivery: [] };
  }
}

function readOrigin(url: URL): LatLng | null {
  const lat = Number(url.searchParams.get('lat'));
  const lng = Number(url.searchParams.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function sortByDistance<T extends { milesAway: number | null; name: string }>(farms: T[]): T[] {
  return farms.sort((a, b) => {
    if (a.milesAway == null && b.milesAway == null) return a.name.localeCompare(b.name);
    if (a.milesAway == null) return 1;
    if (b.milesAway == null) return -1;
    return a.milesAway - b.milesAway || a.name.localeCompare(b.name);
  });
}

function readRates(env: Env): Rates {
  const bps = Number(env.PLATFORM_FEE_BPS || 1000);
  const delivery = Number(env.DELIVERY_FEE_CENTS || 500);
  return {
    platformFeeBps: Number.isFinite(bps) ? bps : 1000,
    deliveryFeeCents: Number.isFinite(delivery) ? delivery : 500,
  };
}

async function requireFarm(request: Request, env: Env): Promise<FarmRow> {
  const token = (request.headers.get('x-farm-token') || '').trim();
  if (!token) throw new HttpError('add the farm token.', 401);
  const farm = await env.DB.prepare(`SELECT * FROM farms WHERE access_token = ?`).bind(token).first<FarmRow>();
  if (!farm) throw new HttpError('that farm token does not match.', 401);
  return farm;
}

async function mustFarm(env: Env, id: number): Promise<FarmRow> {
  const farm = await env.DB.prepare(`SELECT * FROM farms WHERE id = ?`).bind(id).first<FarmRow>();
  if (!farm) throw new HttpError('no farm with that id.', 404);
  return farm;
}

async function uniqueSlug(env: Env, name: string): Promise<string> {
  const base = slugify(name) || 'farm';
  let candidate = base;
  let n = 2;
  while (await env.DB.prepare(`SELECT id FROM farms WHERE slug = ?`).bind(candidate).first()) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

function utahWeekday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', weekday: 'short' }).format(now).toLowerCase();
}

function likeTerm(raw: string): string {
  return `%${raw.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

function placeholders(count: number): string {
  return new Array(count).fill('?').join(',');
}

function clean(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

function money(value: unknown): number {
  const cents = Math.round(Number(value));
  if (!Number.isFinite(cents) || cents < 50 || cents > 500_000) throw new HttpError('use a price between $0.50 and $5,000.');
  return cents;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function makePublicId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `mz_${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function readJson<T>(request: Request, max = 20_000): Promise<T> {
  const text = await request.text();
  if (text.length > max) throw new HttpError('that is too large.');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError('that was not valid.');
  }
}

function corsFor(request: Request): Record<string, string> {
  const headers = { ...corsBase };
  const origin = allowedOrigin(request.headers.get('origin'));
  if (origin) headers['access-control-allow-origin'] = origin;
  return headers;
}

function withCors(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsFor(request))) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * Subscription routes and Stripe webhooks.
 * Not deployed. Do not apply the migration to the shared D1.
 *
 * GET  /api/subscriptions
 * GET  /api/subscriptions/offers?farm=&product=
 * POST /api/subscriptions/checkout
 * POST /api/subscriptions/waitlist
 * GET  /api/subscriptions/mine?email=
 * POST /api/subscriptions/:publicId/skip|pause|resume|cancel|portal
 * GET|POST /api/farm/subscription-offers
 * PATCH /api/farm/subscription-offers/:id
 * GET  /api/farm/subscribers
 * GET  /api/farm/food-demand
 *
 * Webhook events: invoice.paid, customer.subscription.updated, customer.subscription.deleted,
 * and checkout.session.completed when mode is subscription.
 */
import { foodDemand, notifyMatchingRequests } from './foodRequestStore';
import { HttpError, json } from './http';
import { createStripeClient, farmTransferAmountCents, readConnectFee, safeOrigin } from './stripe';
import { deliverMail } from './subscriptionMail';
import {
  createRecurringPrice,
  feePercent,
  pauseCollectionFields,
  portalFields,
  resumeCollectionFields,
  skipCollectionFields,
  stripeForm,
  subscriptionCheckoutFields,
  subscriptionPayoutMode,
} from './subscriptionStripe';
import {
  cadenceLabel,
  cancelSub,
  cycleKey,
  emailOk,
  formatDollars,
  normalizeEmail,
  offerPhrase,
  publicOffer,
  readSubscriptionEvent,
  reservedUnits,
  skipResumesAt,
  skipSub,
  spotsLeft,
  subscribeGate,
  subscriberGroups,
  validateOffer,
  type ShareOffer,
  type ShareSub,
  type ShareWait,
} from './subscriptions';

export type ShareEnv = {
  DB: D1Database;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_CONNECT_WEBHOOK_SECRET?: string;
  PLATFORM_FEE_PERCENT?: string;
  PLATFORM_FEE_FLAT_CENTS?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
};

type FarmAuth = {
  id: number;
  slug: string;
  name: string;
  city: string;
  zip: string;
  stripe_account_id: string;
  stripe_charges_enabled: number;
  stripe_payouts_enabled: number;
};

export async function routePublicShare(request: Request, env: ShareEnv, method: string, path: string, url: URL): Promise<Response> {
  if (method === 'GET' && path === '/api/subscriptions') return json({ ok: true, stripe: 'test' });
  if (method === 'GET' && path === '/api/subscriptions/offers') return listPublicOffers(env, url);
  if (method === 'POST' && path === '/api/subscriptions/checkout') return startCheckout(env, await readJson(request));
  if (method === 'POST' && path === '/api/subscriptions/waitlist') return joinWaitlist(env, await readJson(request));
  if (method === 'GET' && path === '/api/subscriptions/mine') return listMine(env, url.searchParams.get('email') || '');
  const action = path.match(/^\/api\/subscriptions\/(sh_[a-z0-9]+)\/(skip|pause|resume|cancel|portal)$/);
  if (action && method === 'POST') return actOnSub(env, action[1], action[2], await readJson(request));
  throw new HttpError('not found.', 404);
}

export async function routeFarmShare(request: Request, env: ShareEnv, method: string, path: string): Promise<Response> {
  const farm = await requireFarm(env, request);
  if (method === 'GET' && path === '/api/farm/food-demand') return foodDemand(env, farm);
  if (method === 'GET' && path === '/api/farm/subscription-offers') return json({ offers: await farmOffers(env, farm) });
  if (method === 'POST' && path === '/api/farm/subscription-offers') return createOffer(env, farm, await readJson(request));
  const edit = path.match(/^\/api\/farm\/subscription-offers\/(\d+)$/);
  if (edit && method === 'PATCH') return patchOffer(env, farm, Number(edit[1]), await readJson(request));
  if (method === 'GET' && path === '/api/farm/subscribers') {
    const packed = await loadFarmShares(env, farm.id);
    return json({ pickups: subscriberGroups(packed.offers, packed.subs, new Date()) });
  }
  throw new HttpError('not found.', 404);
}

export async function reservedForBag(env: { DB: D1Database }, productIds: number[], now = new Date()): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const ids = [...new Set(productIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!ids.length) return map;
  try {
    const packed = await loadByProducts(env, ids);
    for (const id of ids) map.set(id, reservedUnits(packed.subs, packed.offers, id, now));
  } catch {
    return new Map();
  }
  return map;
}

export async function settleSubscriptionEvent(env: ShareEnv, event: { type?: string; data?: { object?: Record<string, unknown> } }): Promise<void> {
  const action = readSubscriptionEvent(event);
  if (action.kind === 'ignore') return;
  if (action.kind === 'checkout') {
    await env.DB.prepare(
      `UPDATE subscriptions
       SET stripe_subscription_id = CASE WHEN ? != '' THEN ? ELSE stripe_subscription_id END,
           stripe_customer_id = CASE WHEN ? != '' THEN ? ELSE stripe_customer_id END,
           stripe_checkout_session_id = ?,
           status = CASE WHEN ? = 1 AND status = 'incomplete' THEN 'active' ELSE status END,
           updated_at = ?
       WHERE public_id = ?`,
    ).bind(
      action.stripeSubscriptionId, action.stripeSubscriptionId,
      action.stripeCustomerId, action.stripeCustomerId,
      action.sessionId,
      action.paid ? 1 : 0,
      nowIso(),
      action.publicId,
    ).run();
    return;
  }
  if (action.kind === 'invoice') {
    await markInvoicePaid(env, action);
    return;
  }
  const row = await env.DB.prepare(`SELECT * FROM subscriptions WHERE stripe_subscription_id = ?`).bind(
    action.kind === 'updated' || action.kind === 'deleted' ? action.stripeSubscriptionId : '',
  ).first<SubRow>();
  if (!row) return;
  const sub = subFromRow(row);
  const offer = await offerById(env, sub.offerId);
  if (action.kind === 'deleted' || (action.kind === 'updated' && action.status === 'canceled')) {
    await persistCancel(env, sub, offer);
    return;
  }
  if (action.kind === 'updated' && action.cancelAtEnd && !sub.cancelAtEnd) {
    await env.DB.prepare(`UPDATE subscriptions SET cancel_at_end = 1, updated_at = ? WHERE id = ?`).bind(nowIso(), sub.id).run();
    sub.cancelAtEnd = true;
    await persistCancel(env, { ...sub, status: 'active' }, offer);
    return;
  }
  if (action.kind === 'updated') {
    const skipCycle = action.skip ? (sub.skipCycle || (offer ? cycleKey(new Date(), offer.cadence, offer.pickupDay) : '')) : sub.skipCycle;
    const status = action.status === 'paused' ? 'paused' : action.status === 'active' ? 'active' : sub.status;
    await env.DB.prepare(`UPDATE subscriptions SET status = ?, skip_cycle = ?, cancel_at_end = ?, updated_at = ? WHERE id = ?`).bind(
      status, skipCycle, action.cancelAtEnd ? 1 : 0, nowIso(), sub.id,
    ).run();
  }
}

async function listPublicOffers(env: ShareEnv, url: URL): Promise<Response> {
  const slug = (url.searchParams.get('farm') || '').trim().toLowerCase();
  const productId = Number(url.searchParams.get('product') || '');
  const email = normalizeEmail(url.searchParams.get('email') || '');
  if (!slug && !productId) return json({ offers: [] });
  const packed = await loadVisible(env, slug, productId);
  const now = new Date();
  return json({
    offers: packed.offers.map((offer) => ({
      ...publicOffer(offer, packed.subs, packed.waitlist, now),
      gate: subscribeGate(offer, packed.subs, packed.waitlist, email, now),
    })),
  });
}

async function listMine(env: ShareEnv, emailRaw: string): Promise<Response> {
  const email = normalizeEmail(emailRaw);
  if (!emailOk(email)) return json({ subscriptions: [] });
  const rows = await env.DB.prepare(`SELECT * FROM subscriptions WHERE email = ? ORDER BY id DESC`).bind(email).all<SubRow>();
  const subs = rows.results.map(subFromRow);
  const offerIds = [...new Set(subs.map((sub) => sub.offerId))];
  const offers = await offersByIds(env, offerIds);
  return json({
    subscriptions: subs.filter((sub) => sub.status !== 'incomplete' && sub.status !== 'canceled').map((sub) => {
      const offer = offers.find((row) => row.id === sub.offerId);
      return {
        publicId: sub.publicId,
        status: sub.status,
        qty: sub.qty,
        skipCycle: sub.skipCycle,
        cancelAtEnd: sub.cancelAtEnd,
        item: offer?.item || '',
        unit: offer?.unit || '',
        cadence: offer?.cadence || 'weekly',
        priceCents: offer?.priceCents || 0,
        farmName: offer?.farmName || '',
        pickupLabel: offer?.pickupLabel || '',
        line: offer ? `${offerPhrase(offer.item, offer.unit)} ${cadenceLabel(offer.cadence)}, ${formatDollars(offer.priceCents)}.` : '',
      };
    }),
  });
}

async function startCheckout(env: ShareEnv, body: Record<string, unknown>): Promise<Response> {
  const offerId = Number(body.offerId);
  const email = normalizeEmail(body.email);
  const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const qty = Math.round(Number(body.qty || 1));
  if (!emailOk(email)) throw new HttpError('add an email.');
  if (!name) throw new HttpError('add your name.');
  if (!Number.isInteger(qty) || qty < 1 || qty > 12) throw new HttpError('pick a quantity between 1 and 12.');
  let origin = '';
  try {
    origin = safeOrigin(body.origin);
  } catch {
    throw new HttpError('add a return address.');
  }
  const offer = await offerById(env, offerId);
  if (!offer || offer.paused) throw new HttpError(offer ? 'this subscription is paused.' : 'that subscription is not here.', offer ? 409 : 404);
  await expireIncomplete(env);
  const packed = await loadOfferShares(env, offer.id);
  const gate = subscribeGate(offer, packed.subs, packed.waitlist, email, new Date());
  if (gate === 'already') throw new HttpError('you already have this.', 409);
  if (gate === 'paused') throw new HttpError('this subscription is paused.', 409);
  if (gate === 'full') throw new HttpError('this share is full. join the waitlist.', 409);
  const publicId = makePublicId();
  const created = nowIso();
  await env.DB.prepare(
    `INSERT INTO subscriptions (
      public_id, offer_id, farm_id, email, name, qty, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'incomplete', ?, ?)`,
  ).bind(publicId, offer.id, offer.farmId, email, name, qty, created, created).run();
  if (gate === 'offered') {
    await env.DB.prepare(`UPDATE subscription_waitlist SET status = 'joined' WHERE offer_id = ? AND email = ?`).bind(offer.id, email).run();
  }
  try {
    const priceId = await ensurePrice(env, offer);
    const farm = await farmAccount(env, offer.farmId);
    const fee = readConnectFee(env);
    const mode = subscriptionPayoutMode({
      accountId: farm?.stripe_account_id || '',
      chargesEnabled: Number(farm?.stripe_charges_enabled) === 1,
      payoutsEnabled: Number(farm?.stripe_payouts_enabled) === 1,
    }, fee);
    const destination = mode === 'destination' ? farm?.stripe_account_id || '' : '';
    const session = await stripeForm(requireKey(env), 'POST', 'checkout/sessions', subscriptionCheckoutFields({
      priceId,
      quantity: qty,
      email,
      successUrl: `${origin}/you?subscribed=1`,
      cancelUrl: `${origin}/farms/${encodeURIComponent(offer.farmSlug)}?subscribed=0`,
      publicId,
      offerId: offer.id,
      farmId: offer.farmId,
      destinationAccountId: destination,
      applicationFeePercent: destination ? feePercent(env) : 0,
    }));
    const sessionId = String(session.id || '');
    const url = String(session.url || '');
    if (!url.startsWith('https://')) throw new Error('stripe refused the test call');
    await env.DB.prepare(
      `UPDATE subscriptions SET stripe_checkout_session_id = ?, payout_mode = ?, updated_at = ? WHERE public_id = ?`,
    ).bind(sessionId, mode, nowIso(), publicId).run();
    return json({ url, publicId, stripe: 'test' });
  } catch (error) {
    await env.DB.prepare(`UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE public_id = ?`).bind(nowIso(), publicId).run();
    throw new HttpError(error instanceof Error ? error.message : 'stripe refused the test call.');
  }
}

async function joinWaitlist(env: ShareEnv, body: Record<string, unknown>): Promise<Response> {
  const offer = await offerById(env, Number(body.offerId));
  if (!offer) throw new HttpError('that subscription is not here.', 404);
  const email = normalizeEmail(body.email);
  const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!emailOk(email)) throw new HttpError('add an email.');
  const packed = await loadOfferShares(env, offer.id);
  if (spotsLeft(offer.spotCap, packed.subs, packed.waitlist, offer.id, new Date()) > 0 && !offer.paused) {
    throw new HttpError('a spot is open. subscribe instead.');
  }
  await env.DB.prepare(
    `INSERT INTO subscription_waitlist (offer_id, email, name, status, created_at)
     VALUES (?, ?, ?, 'waiting', ?)
     ON CONFLICT(offer_id, email) DO UPDATE SET name = excluded.name, status = 'waiting'`,
  ).bind(offer.id, email, name, nowIso()).run();
  return json({ ok: true }, 201);
}

async function actOnSub(env: ShareEnv, publicId: string, action: string, body: Record<string, unknown>): Promise<Response> {
  const row = await env.DB.prepare(`SELECT * FROM subscriptions WHERE public_id = ?`).bind(publicId).first<SubRow>();
  if (!row) throw new HttpError('that subscription is not here.', 404);
  const sub = subFromRow(row);
  if (normalizeEmail(body.email) !== sub.email) throw new HttpError('that subscription is not on this email.', 403);
  const offer = await offerById(env, sub.offerId);
  if (!offer) throw new HttpError('that subscription is not here.', 404);
  if (action === 'portal') {
    if (!sub.stripeCustomerId.startsWith('cus_')) throw new HttpError('the billing page opens after the first payment.');
    let origin = '';
    try {
      origin = safeOrigin(body.origin);
    } catch {
      throw new HttpError('add a return address.');
    }
    const session = await stripeForm(requireKey(env), 'POST', 'billing_portal/sessions', portalFields(sub.stripeCustomerId, `${origin}/you`));
    const url = String(session.url || '');
    if (!url.startsWith('https://')) throw new HttpError('stripe refused the test call.');
    return json({ url });
  }
  if (sub.status === 'canceled') throw new HttpError('this subscription is already canceled.');
  if (action === 'skip') {
    const next = skipSub(sub, offer, new Date());
    if (sub.stripeSubscriptionId.startsWith('sub_')) {
      await stripeForm(requireKey(env), 'POST', `subscriptions/${encodeURIComponent(sub.stripeSubscriptionId)}`, skipCollectionFields(skipResumesAt(next.skipCycle, offer.cadence)));
    }
    await env.DB.prepare(`UPDATE subscriptions SET skip_cycle = ?, updated_at = ? WHERE id = ?`).bind(next.skipCycle, nowIso(), sub.id).run();
    return json({ ok: true, skipCycle: next.skipCycle });
  }
  if (action === 'pause') {
    if (sub.stripeSubscriptionId.startsWith('sub_')) {
      await stripeForm(requireKey(env), 'POST', `subscriptions/${encodeURIComponent(sub.stripeSubscriptionId)}`, pauseCollectionFields());
    }
    await env.DB.prepare(`UPDATE subscriptions SET status = 'paused', updated_at = ? WHERE id = ?`).bind(nowIso(), sub.id).run();
    return json({ ok: true, status: 'paused' });
  }
  if (action === 'resume') {
    if (sub.stripeSubscriptionId.startsWith('sub_')) {
      await stripeForm(requireKey(env), 'POST', `subscriptions/${encodeURIComponent(sub.stripeSubscriptionId)}`, resumeCollectionFields());
    }
    await env.DB.prepare(`UPDATE subscriptions SET status = 'active', skip_cycle = '', updated_at = ? WHERE id = ?`).bind(nowIso(), sub.id).run();
    return json({ ok: true, status: 'active' });
  }
  if (sub.stripeSubscriptionId.startsWith('sub_')) {
    await stripeForm(requireKey(env), 'DELETE', `subscriptions/${encodeURIComponent(sub.stripeSubscriptionId)}`);
  }
  await persistCancel(env, sub, offer);
  return json({ ok: true, status: 'canceled' });
}

async function createOffer(env: ShareEnv, farm: FarmAuth, body: Record<string, unknown>): Promise<Response> {
  const parsed = validateOffer(body);
  if (!parsed.ok) throw new HttpError(parsed.error);
  const value = parsed.value;
  if (value.productId) {
    const product = await env.DB.prepare(`SELECT id FROM products WHERE id = ? AND farm_id = ?`).bind(value.productId, farm.id).first();
    if (!product) throw new HttpError('that product is not on this farm.');
  }
  const inserted = await env.DB.prepare(
    `INSERT INTO subscription_offers (
      farm_id, product_id, item_name, description, unit, price_cents, cadence, handoff_id, pickup_day, pickup_label, spot_cap, paused
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
  ).bind(
    farm.id, value.productId, value.item, value.description, value.unit, value.priceCents, value.cadence,
    value.handoffId, value.pickupDay, value.pickupLabel, value.spotCap,
  ).run();
  const id = Number(inserted.meta.last_row_id);
  const offer = await offerById(env, id);
  if (offer && env.STRIPE_SECRET_KEY) {
    try {
      const price = await createRecurringPrice(env.STRIPE_SECRET_KEY, {
        name: `${farm.name} ${value.item}`.slice(0, 120),
        offerId: id,
        priceCents: value.priceCents,
        cadence: value.cadence,
      });
      await env.DB.prepare(`UPDATE subscription_offers SET stripe_product_id = ?, stripe_price_id = ?, updated_at = ? WHERE id = ?`).bind(
        price.productId, price.priceId, nowIso(), id,
      ).run();
    } catch (error) {
      console.log(error instanceof Error ? error.message : 'stripe price was not created');
    }
  }
  const notified = await notifyMatchingRequests(env, farm, value.item);
  const fresh = await offerById(env, id);
  return json({ offer: fresh ? publicOffer(fresh, [], [], new Date()) : null, notified }, 201);
}

async function patchOffer(env: ShareEnv, farm: FarmAuth, id: number, body: Record<string, unknown>): Promise<Response> {
  const current = await offerById(env, id);
  if (!current || current.farmId !== farm.id) throw new HttpError('that subscription is not yours.', 404);
  const paused = body.paused === undefined ? current.paused : Boolean(body.paused);
  const nextInput = {
    item: body.item === undefined ? current.item : body.item,
    description: body.description === undefined ? current.description : body.description,
    unit: body.unit === undefined ? current.unit : body.unit,
    priceCents: body.priceCents === undefined ? current.priceCents : body.priceCents,
    cadence: body.cadence === undefined ? current.cadence : body.cadence,
    handoffId: body.handoffId === undefined ? current.handoffId : body.handoffId,
    pickupDay: body.pickupDay === undefined ? current.pickupDay : body.pickupDay,
    pickupLabel: body.pickupLabel === undefined ? current.pickupLabel : body.pickupLabel,
    spotCap: body.spotCap === undefined ? current.spotCap : body.spotCap,
    productId: body.productId === undefined ? current.productId : body.productId,
  };
  const parsed = validateOffer(nextInput);
  if (!parsed.ok) throw new HttpError(parsed.error);
  const value = parsed.value;
  await env.DB.prepare(
    `UPDATE subscription_offers
     SET item_name = ?, description = ?, unit = ?, price_cents = ?, cadence = ?, handoff_id = ?, pickup_day = ?, pickup_label = ?, spot_cap = ?, paused = ?, product_id = ?, updated_at = ?
     WHERE id = ? AND farm_id = ?`,
  ).bind(
    value.item, value.description, value.unit, value.priceCents, value.cadence, value.handoffId, value.pickupDay,
    value.pickupLabel, value.spotCap, paused ? 1 : 0, value.productId, nowIso(), id, farm.id,
  ).run();
  if ((value.priceCents !== current.priceCents || value.cadence !== current.cadence) && env.STRIPE_SECRET_KEY) {
    const fresh = await offerById(env, id);
    if (fresh) {
      try {
        const price = await createRecurringPrice(env.STRIPE_SECRET_KEY, {
          name: `${farm.name} ${value.item}`.slice(0, 120),
          offerId: id,
          priceCents: value.priceCents,
          cadence: value.cadence,
        });
        await env.DB.prepare(`UPDATE subscription_offers SET stripe_product_id = ?, stripe_price_id = ? WHERE id = ?`).bind(price.productId, price.priceId, id).run();
      } catch (error) {
        console.log(error instanceof Error ? error.message : 'stripe price was not created');
      }
    }
  }
  const fresh = await offerById(env, id);
  const packed = fresh ? await loadOfferShares(env, fresh.id) : { subs: [], waitlist: [] };
  return json({ offer: fresh ? publicOffer(fresh, packed.subs, packed.waitlist, new Date()) : null });
}

async function farmOffers(env: ShareEnv, farm: FarmAuth) {
  const packed = await loadFarmShares(env, farm.id);
  const now = new Date();
  return packed.offers.map((offer) => publicOffer(offer, packed.subs, packed.waitlist, now));
}

async function markInvoicePaid(env: ShareEnv, action: { stripeSubscriptionId: string; invoiceId: string; amountCents: number; stripeCustomerId: string }): Promise<void> {
  const row = await env.DB.prepare(`SELECT * FROM subscriptions WHERE stripe_subscription_id = ?`).bind(action.stripeSubscriptionId).first<SubRow>();
  if (!row) return;
  const sub = subFromRow(row);
  const offer = await offerById(env, sub.offerId);
  const cycle = offer ? cycleKey(new Date(), offer.cadence, offer.pickupDay) : '';
  const existing = await env.DB.prepare(`SELECT id, transfer_id FROM subscription_invoices WHERE stripe_invoice_id = ?`).bind(action.invoiceId).first<{ id: number; transfer_id: string }>();
  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO subscription_invoices (subscription_id, stripe_invoice_id, amount_cents, cycle_key) VALUES (?, ?, ?, ?)`,
    ).bind(sub.id, action.invoiceId, action.amountCents, cycle).run();
  } else if (existing.transfer_id) {
    return;
  }
  await env.DB.prepare(
    `UPDATE subscriptions
     SET status = CASE WHEN status = 'paused' THEN 'paused' ELSE 'active' END,
         paid_cycle = ?, stripe_customer_id = CASE WHEN ? != '' THEN ? ELSE stripe_customer_id END, updated_at = ?
     WHERE id = ?`,
  ).bind(cycle, action.stripeCustomerId, action.stripeCustomerId, nowIso(), sub.id).run();
  if (!offer || sub.payoutMode === 'destination') return;
  const farm = await farmAccount(env, offer.farmId);
  const accountId = farm?.stripe_account_id || '';
  const ready = accountId.startsWith('acct_') && Number(farm?.stripe_charges_enabled) === 1 && Number(farm?.stripe_payouts_enabled) === 1;
  const amount = farmTransferAmountCents(action.amountCents, readConnectFee(env));
  if (!ready || amount < 1) return;
  try {
    const transfer = await createStripeClient(requireKey(env)).createTransfer({
      amountCents: amount,
      destination: accountId,
      transferGroup: sub.publicId,
      orderFarmId: sub.id,
      farmName: offer.farmName,
    });
    await env.DB.prepare(`UPDATE subscription_invoices SET transfer_id = ? WHERE stripe_invoice_id = ?`).bind(transfer.id, action.invoiceId).run();
  } catch (error) {
    console.log(error instanceof Error ? error.message : 'transfer pending');
  }
}

async function persistCancel(env: ShareEnv, sub: ShareSub, offer: ShareOffer | null): Promise<void> {
  const packed = offer ? await loadOfferShares(env, offer.id) : { subs: [sub], waitlist: [] as ShareWait[] };
  const result = cancelSub(packed.subs, packed.waitlist, offer || undefined, sub.publicId);
  if (!result.changed) return;
  await env.DB.prepare(`UPDATE subscriptions SET status = 'canceled', cancel_at_end = 0, updated_at = ? WHERE public_id = ? AND status != 'canceled'`).bind(nowIso(), sub.publicId).run();
  if (result.mail) {
    const offered = result.waitlist.find((row) => row.status === 'offered' && row.email === result.mail?.to);
    if (offered) {
      await env.DB.prepare(`UPDATE subscription_waitlist SET status = 'offered', offered_at = ? WHERE id = ? AND status = 'waiting'`).bind(nowIso(), offered.id).run();
    }
    try {
      await env.DB.prepare(`INSERT INTO subscription_mail_log (kind, to_email, subject, body) VALUES (?, ?, ?, ?)`).bind(
        result.mail.kind, result.mail.to, result.mail.subject, result.mail.text,
      ).run();
    } catch {
      // Mail log arrives with the unapplied migration.
    }
    await deliverMail(env, result.mail);
  }
}

async function ensurePrice(env: ShareEnv, offer: ShareOffer): Promise<string> {
  if (offer.stripePriceId.startsWith('price_')) return offer.stripePriceId;
  const price = await createRecurringPrice(requireKey(env), {
    name: `${offer.farmName} ${offer.item}`.slice(0, 120),
    offerId: offer.id,
    priceCents: offer.priceCents,
    cadence: offer.cadence,
  });
  await env.DB.prepare(`UPDATE subscription_offers SET stripe_product_id = ?, stripe_price_id = ?, updated_at = ? WHERE id = ?`).bind(
    price.productId, price.priceId, nowIso(), offer.id,
  ).run();
  return price.priceId;
}

async function expireIncomplete(env: ShareEnv): Promise<void> {
  const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  await env.DB.prepare(`UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE status = 'incomplete' AND created_at < ?`).bind(nowIso(), cutoff).run();
}

type OfferRow = {
  id: number;
  farm_id: number;
  product_id: number | null;
  item_name: string;
  description: string;
  unit: string;
  price_cents: number;
  cadence: string;
  handoff_id: string;
  pickup_day: string;
  pickup_label: string;
  spot_cap: number;
  paused: number;
  stripe_product_id: string;
  stripe_price_id: string;
  farm_name?: string;
  farm_slug?: string;
};

type SubRow = {
  id: number;
  public_id: string;
  offer_id: number;
  farm_id: number;
  email: string;
  name: string;
  qty: number;
  status: string;
  skip_cycle: string;
  paid_cycle: string;
  cancel_at_end: number;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  payout_mode?: string;
  created_at: string;
};

function offerFromRow(row: OfferRow): ShareOffer {
  return {
    id: Number(row.id),
    farmId: Number(row.farm_id),
    farmKey: (row.farm_slug || '').toLowerCase(),
    farmName: row.farm_name || '',
    farmSlug: row.farm_slug || '',
    productId: row.product_id == null ? null : Number(row.product_id),
    item: row.item_name,
    description: row.description || '',
    unit: row.unit,
    priceCents: Number(row.price_cents),
    cadence: row.cadence === 'biweekly' ? 'biweekly' : 'weekly',
    handoffId: row.handoff_id || 'farm_stand',
    pickupDay: row.pickup_day || '',
    pickupLabel: row.pickup_label || '',
    spotCap: Number(row.spot_cap),
    paused: Number(row.paused) === 1,
    stripeProductId: row.stripe_product_id || '',
    stripePriceId: row.stripe_price_id || '',
  };
}

function subFromRow(row: SubRow): ShareSub & { payoutMode: string } {
  const status = row.status === 'active' || row.status === 'paused' || row.status === 'canceled' || row.status === 'incomplete' ? row.status : 'incomplete';
  return {
    id: Number(row.id),
    publicId: row.public_id,
    offerId: Number(row.offer_id),
    farmId: Number(row.farm_id),
    email: row.email,
    name: row.name || '',
    qty: Number(row.qty) || 1,
    status,
    skipCycle: row.skip_cycle || '',
    paidCycle: row.paid_cycle || '',
    cancelAtEnd: Number(row.cancel_at_end) === 1,
    stripeCustomerId: row.stripe_customer_id || '',
    stripeSubscriptionId: row.stripe_subscription_id || '',
    createdAt: row.created_at || '',
    payoutMode: row.payout_mode || '',
  };
}

async function offerById(env: ShareEnv, id: number): Promise<ShareOffer | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const row = await env.DB.prepare(
    `SELECT o.*, f.name AS farm_name, f.slug AS farm_slug
     FROM subscription_offers o JOIN farms f ON f.id = o.farm_id WHERE o.id = ?`,
  ).bind(id).first<OfferRow>();
  return row ? offerFromRow(row) : null;
}

async function offersByIds(env: ShareEnv, ids: number[]): Promise<ShareOffer[]> {
  if (!ids.length) return [];
  const rows = await env.DB.prepare(
    `SELECT o.*, f.name AS farm_name, f.slug AS farm_slug
     FROM subscription_offers o JOIN farms f ON f.id = o.farm_id
     WHERE o.id IN (${ids.map(() => '?').join(',')})`,
  ).bind(...ids).all<OfferRow>();
  return rows.results.map(offerFromRow);
}

async function loadOfferShares(env: ShareEnv, offerId: number): Promise<{ subs: ShareSub[]; waitlist: ShareWait[] }> {
  const subs = await env.DB.prepare(`SELECT * FROM subscriptions WHERE offer_id = ?`).bind(offerId).all<SubRow>();
  const wait = await env.DB.prepare(`SELECT * FROM subscription_waitlist WHERE offer_id = ?`).bind(offerId).all<WaitRow>();
  return { subs: subs.results.map(subFromRow), waitlist: wait.results.map(waitFromRow) };
}

async function loadFarmShares(env: ShareEnv, farmId: number): Promise<{ offers: ShareOffer[]; subs: ShareSub[]; waitlist: ShareWait[] }> {
  const offers = await env.DB.prepare(
    `SELECT o.*, f.name AS farm_name, f.slug AS farm_slug
     FROM subscription_offers o JOIN farms f ON f.id = o.farm_id WHERE o.farm_id = ? ORDER BY o.id`,
  ).bind(farmId).all<OfferRow>();
  return attachShares(env, offers.results.map(offerFromRow));
}

async function loadVisible(env: ShareEnv, slug: string, productId: number): Promise<{ offers: ShareOffer[]; subs: ShareSub[]; waitlist: ShareWait[] }> {
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (slug) {
    clauses.push('f.slug = ?');
    binds.push(slug);
  }
  if (Number.isInteger(productId) && productId > 0) {
    clauses.push('o.product_id = ?');
    binds.push(productId);
  }
  const rows = await env.DB.prepare(
    `SELECT o.*, f.name AS farm_name, f.slug AS farm_slug
     FROM subscription_offers o JOIN farms f ON f.id = o.farm_id
     WHERE ${clauses.join(' OR ')} ORDER BY o.id`,
  ).bind(...binds).all<OfferRow>();
  return attachShares(env, rows.results.map(offerFromRow));
}

async function loadByProducts(env: { DB: D1Database }, productIds: number[]): Promise<{ offers: ShareOffer[]; subs: ShareSub[] }> {
  const offers = await env.DB.prepare(
    `SELECT o.*, f.name AS farm_name, f.slug AS farm_slug
     FROM subscription_offers o JOIN farms f ON f.id = o.farm_id
     WHERE o.product_id IN (${productIds.map(() => '?').join(',')})`,
  ).bind(...productIds).all<OfferRow>();
  const mapped = offers.results.map(offerFromRow);
  if (!mapped.length) return { offers: [], subs: [] };
  const subs = await env.DB.prepare(
    `SELECT * FROM subscriptions WHERE offer_id IN (${mapped.map(() => '?').join(',')}) AND status = 'active'`,
  ).bind(...mapped.map((offer) => offer.id)).all<SubRow>();
  return { offers: mapped, subs: subs.results.map(subFromRow) };
}

async function attachShares(env: ShareEnv, offers: ShareOffer[]): Promise<{ offers: ShareOffer[]; subs: ShareSub[]; waitlist: ShareWait[] }> {
  if (!offers.length) return { offers, subs: [], waitlist: [] };
  const ids = offers.map((offer) => offer.id);
  const subs = await env.DB.prepare(`SELECT * FROM subscriptions WHERE offer_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<SubRow>();
  const wait = await env.DB.prepare(`SELECT * FROM subscription_waitlist WHERE offer_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<WaitRow>();
  return { offers, subs: subs.results.map(subFromRow), waitlist: wait.results.map(waitFromRow) };
}

type WaitRow = { id: number; offer_id: number; email: string; name: string; status: string; created_at: string };

function waitFromRow(row: WaitRow): ShareWait {
  const status = row.status === 'offered' || row.status === 'joined' || row.status === 'removed' || row.status === 'waiting' ? row.status : 'waiting';
  return {
    id: Number(row.id),
    offerId: Number(row.offer_id),
    email: row.email,
    name: row.name || '',
    status,
    createdAt: row.created_at || '',
  };
}

async function farmAccount(env: ShareEnv, farmId: number): Promise<FarmAuth | null> {
  return env.DB.prepare(
    `SELECT id, slug, name, city, zip, stripe_account_id, stripe_charges_enabled, stripe_payouts_enabled FROM farms WHERE id = ?`,
  ).bind(farmId).first<FarmAuth>();
}

async function requireFarm(env: ShareEnv, request: Request): Promise<FarmAuth> {
  const token = (request.headers.get('x-farm-token') || '').trim();
  if (!token) throw new HttpError('add the farm token.', 401);
  const farm = await env.DB.prepare(
    `SELECT id, slug, name, city, zip, stripe_account_id, stripe_charges_enabled, stripe_payouts_enabled
     FROM farms WHERE access_token = ?`,
  ).bind(token).first<FarmAuth>();
  if (!farm) throw new HttpError('that farm token does not match.', 401);
  return farm;
}

function requireKey(env: ShareEnv): string {
  const key = (env.STRIPE_SECRET_KEY || '').trim();
  if (!key.startsWith('sk_test_')) throw new HttpError('stripe test key required.');
  return key;
}

function makePublicId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `sh_${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 20_000) throw new HttpError('that is too large.');
  try {
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== 'object') throw new Error('bad');
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError('that was not valid.');
  }
}

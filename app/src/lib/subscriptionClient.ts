import { api } from './api';
import { demandForFarm, demandLine, matchingOpenRequests, offerPrefill, sampleRequests, validateFoodRequest, type Demand, type FoodRequest } from '../../../api/src/foodRequests';
import {
  cancelSub,
  cycleKey,
  farmKeyOf,
  offerPhrase,
  cadenceLabel,
  formatDollars,
  publicOffer,
  sampleOffers,
  sampleSubscribers,
  skipSub,
  subscribeGate,
  subscriberGroups,
  subscriberStatus,
  validateOffer,
  type PickupGroup,
  type ShareOffer,
  type ShareSub,
  type ShareWait,
  type SubscribeGate,
} from '../../../api/src/subscriptions';

const DB_KEY = 'mainz.subscriptionDemo.v1';
const EMAIL_KEY = 'mainz.shopperEmail';

export type OfferCard = ReturnType<typeof publicOffer> & { gate: SubscribeGate };

export type MineCard = {
  publicId: string;
  status: string;
  qty: number;
  item: string;
  farmName: string;
  line: string;
  detail: string;
};

export type FarmerView = {
  offers: OfferCard[];
  pickups: PickupGroup[];
  demand: (Demand & { line: string })[];
  notices: string[];
};

type DemoDb = {
  offers: ShareOffer[];
  subs: ShareSub[];
  waitlist: ShareWait[];
  requests: FoodRequest[];
  notices: string[];
};

export type FarmRef = { slug?: string; name?: string; city?: string; zip?: string };

export function shopperEmail(): string {
  try {
    return localStorage.getItem(EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveShopperEmail(email: string): void {
  try {
    localStorage.setItem(EMAIL_KEY, email.trim().toLowerCase());
  } catch {
    // Private mode still finishes the preview on this page.
  }
}

function seed(): DemoDb {
  return {
    offers: sampleOffers(),
    subs: sampleSubscribers(),
    waitlist: [{ id: 1, offerId: 1, email: 'next@example.com', name: 'next', status: 'waiting', createdAt: '2026-12-02T00:00:00Z' }],
    requests: sampleRequests(),
    notices: [],
  };
}

function loadDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDb;
      if (parsed && Array.isArray(parsed.offers) && Array.isArray(parsed.subs)) return parsed;
    }
  } catch {
    // Seed a fresh preview.
  }
  const next = seed();
  saveDb(next);
  return next;
}

function saveDb(db: DemoDb): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // The click-through still updates this page.
  }
}

function missing(error: unknown): boolean {
  return error instanceof Error && /\(404\)|not found/i.test(error.message);
}

function cardsFor(db: DemoDb, offers: ShareOffer[], email: string): OfferCard[] {
  const now = new Date();
  return offers.map((offer) => ({
    ...publicOffer(offer, db.subs, db.waitlist, now),
    gate: subscribeGate(offer, db.subs, db.waitlist, email, now),
  }));
}

function offersFor(db: DemoDb, farm: FarmRef): ShareOffer[] {
  const key = farmKeyOf(farm);
  return db.offers.filter((offer) => offer.farmKey === key || (!!farm.slug && offer.farmSlug === farm.slug));
}

export async function loadOffers(demo: boolean, farm: FarmRef): Promise<OfferCard[]> {
  const email = shopperEmail();
  if (demo) return cardsFor(loadDb(), offersFor(loadDb(), farm), email);
  if (!farm.slug) return [];
  try {
    const data = await api<{ offers: OfferCard[] }>(`/api/subscriptions/offers?farm=${encodeURIComponent(farm.slug)}&email=${encodeURIComponent(email)}`);
    return data.offers || [];
  } catch (error) {
    if (missing(error)) return [];
    throw error;
  }
}

export async function subscribeTo(demo: boolean, input: { offerId: number; email: string; name: string; qty: number }): Promise<{ demo: boolean; url?: string }> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  saveShopperEmail(email);
  if (!demo) {
    const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
    const data = await api<{ url: string }>('/api/subscriptions/checkout', {
      method: 'POST',
      body: JSON.stringify({ ...input, email, name, origin }),
    });
    return { demo: false, url: data.url };
  }
  const db = loadDb();
  const offer = db.offers.find((row) => row.id === input.offerId);
  if (!offer) throw new Error('that subscription is not here.');
  const gate = subscribeGate(offer, db.subs, db.waitlist, email, new Date());
  if (gate === 'already') throw new Error('you already have this.');
  if (gate === 'paused') throw new Error('this subscription is paused.');
  if (gate === 'full') throw new Error('this share is full. join the waitlist.');
  const id = Math.max(0, ...db.subs.map((sub) => sub.id)) + 1;
  db.subs.push({
    id,
    publicId: `sh_demo_${id}`,
    offerId: offer.id,
    farmId: offer.farmId,
    email,
    name,
    qty: input.qty,
    status: 'active',
    skipCycle: '',
    paidCycle: cycleKey(new Date(), offer.cadence, offer.pickupDay),
    cancelAtEnd: false,
    stripeCustomerId: '',
    stripeSubscriptionId: '',
    createdAt: new Date().toISOString(),
  });
  if (gate === 'offered') {
    db.waitlist = db.waitlist.map((row) => row.offerId === offer.id && row.email === email ? { ...row, status: 'joined' } : row);
  }
  saveDb(db);
  return { demo: true };
}

export async function joinWaitlist(demo: boolean, input: { offerId: number; email: string; name: string }): Promise<void> {
  const email = input.email.trim().toLowerCase();
  saveShopperEmail(email);
  if (!demo) {
    await api('/api/subscriptions/waitlist', { method: 'POST', body: JSON.stringify({ ...input, email }) });
    return;
  }
  const db = loadDb();
  const offer = db.offers.find((row) => row.id === input.offerId);
  if (!offer) throw new Error('that subscription is not here.');
  if (subscribeGate(offer, db.subs, db.waitlist, email, new Date()) === 'open') throw new Error('a spot is open. subscribe instead.');
  const existing = db.waitlist.find((row) => row.offerId === offer.id && row.email === email);
  if (existing) existing.status = 'waiting';
  else {
    db.waitlist.push({
      id: Math.max(0, ...db.waitlist.map((row) => row.id)) + 1,
      offerId: offer.id,
      email,
      name: input.name.trim(),
      status: 'waiting',
      createdAt: new Date().toISOString(),
    });
  }
  saveDb(db);
}

export async function loadMine(demo: boolean, email: string): Promise<MineCard[]> {
  const who = email.trim().toLowerCase();
  if (!who) return [];
  if (!demo) {
    try {
      const data = await api<{ subscriptions: MineCard[] }>(`/api/subscriptions/mine?email=${encodeURIComponent(who)}`);
      return data.subscriptions || [];
    } catch (error) {
      if (missing(error)) return [];
      throw error;
    }
  }
  const db = loadDb();
  const now = new Date();
  return db.subs.filter((sub) => sub.email === who && sub.status !== 'canceled' && sub.status !== 'incomplete').map((sub) => {
    const offer = db.offers.find((row) => row.id === sub.offerId);
    return {
      publicId: sub.publicId,
      status: sub.status,
      qty: sub.qty,
      item: offer?.item || '',
      farmName: offer?.farmName || '',
      line: offer ? `${offerPhrase(offer.item, offer.unit)} ${cadenceLabel(offer.cadence)}, ${formatDollars(offer.priceCents)}.` : '',
      detail: offer ? subscriberStatus(sub, offer, now) : sub.status,
    };
  });
}

export async function changeSub(demo: boolean, action: 'skip' | 'pause' | 'resume' | 'cancel', publicId: string, email: string): Promise<string> {
  if (!demo) {
    await api(`/api/subscriptions/${encodeURIComponent(publicId)}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    if (action === 'skip') return 'next delivery skipped.';
    if (action === 'pause') return 'paused.';
    if (action === 'cancel') return 'canceled.';
    return 'back on.';
  }
  const db = loadDb();
  const sub = db.subs.find((row) => row.publicId === publicId && row.email === email.trim().toLowerCase());
  if (!sub) throw new Error('that subscription is not on this email.');
  const offer = db.offers.find((row) => row.id === sub.offerId);
  if (!offer) throw new Error('that subscription is not here.');
  if (action === 'skip') {
    const next = skipSub(sub, offer, new Date());
    sub.skipCycle = next.skipCycle;
  } else if (action === 'pause') sub.status = 'paused';
  else if (action === 'resume') {
    sub.status = 'active';
    sub.skipCycle = '';
  } else {
    const result = cancelSub(db.subs, db.waitlist, offer, sub.publicId);
    db.subs = result.subs;
    db.waitlist = result.waitlist;
    saveDb(db);
    return result.mail ? 'spot released to the waitlist.' : 'canceled.';
  }
  saveDb(db);
  if (action === 'skip') return 'next delivery skipped.';
  if (action === 'pause') return 'paused.';
  return 'back on.';
}

export async function openPortal(demo: boolean, publicId: string, email: string): Promise<string> {
  if (demo) return '';
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const data = await api<{ url: string }>(`/api/subscriptions/${encodeURIComponent(publicId)}/portal`, {
    method: 'POST',
    body: JSON.stringify({ email, origin }),
  });
  return data.url || '';
}

export async function loadFarmer(demo: boolean, farm: FarmRef, token: string): Promise<FarmerView> {
  if (!demo) {
    const headers = { 'x-farm-token': token };
    const [offers, pickups, demand] = await Promise.all([
      api<{ offers: OfferCard[] }>('/api/farm/subscription-offers', { headers }),
      api<{ pickups: PickupGroup[] }>('/api/farm/subscribers', { headers }),
      api<{ demand: (Demand & { line: string })[] }>('/api/farm/food-demand', { headers }),
    ]);
    return { offers: offers.offers || [], pickups: pickups.pickups || [], demand: demand.demand || [], notices: [] };
  }
  const db = loadDb();
  const named = farm.name ? farm : { ...farm, name: '87 Farms', slug: farm.slug || '87-farms' };
  const offers = offersFor(db, named);
  const ids = new Set(offers.map((offer) => offer.id));
  const subs = db.subs.filter((sub) => ids.has(sub.offerId));
  return {
    offers: cardsFor(db, offers, ''),
    pickups: subscriberGroups(offers, subs, new Date()),
    demand: demandForFarm(named, db.requests).map((row) => ({ ...row, line: demandLine(row) })),
    notices: db.notices.slice(-4),
  };
}

export async function saveOffer(demo: boolean, farm: FarmRef, token: string, input: Record<string, unknown>): Promise<string> {
  const named = farm.name ? farm : { ...farm, name: '87 Farms', slug: '87-farms' };
  if (!demo) {
    const result = await api<{ notified?: number }>('/api/farm/subscription-offers', {
      method: 'POST',
      headers: { 'x-farm-token': token },
      body: JSON.stringify(input),
    });
    return result.notified ? `we'll email ${result.notified} ${result.notified === 1 ? 'person who asked' : 'people who asked'}.` : 'saved.';
  }
  const parsed = validateOffer(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const db = loadDb();
  const id = Math.max(0, ...db.offers.map((offer) => offer.id)) + 1;
  db.offers.push({
    ...parsed.value,
    id,
    farmId: 0,
    farmKey: farmKeyOf(named),
    farmName: named.name || '87 Farms',
    farmSlug: named.slug || '',
    paused: false,
    stripeProductId: '',
    stripePriceId: '',
  });
  const matched = matchingOpenRequests(db.requests, parsed.value.item);
  for (const row of matched) row.status = 'offered';
  if (matched.length) {
    db.notices.push(`we'll email ${matched.length} ${matched.length === 1 ? 'person' : 'people'} who asked for ${parsed.value.item}.`);
  }
  saveDb(db);
  if (!matched.length) return 'saved. preview demo, no charge.';
  return `saved. we'll email ${matched.length} ${matched.length === 1 ? 'person who asked' : 'people who asked'}.`;
}

export async function setOfferPaused(demo: boolean, farm: FarmRef, token: string, offerId: number, paused: boolean): Promise<void> {
  if (!demo) {
    await api(`/api/farm/subscription-offers/${offerId}`, {
      method: 'PATCH',
      headers: { 'x-farm-token': token },
      body: JSON.stringify({ paused }),
    });
    return;
  }
  const db = loadDb();
  const offer = db.offers.find((row) => row.id === offerId);
  if (offer) offer.paused = paused;
  saveDb(db);
}

export function prefillFromDemand(demand: Demand): { item: string; description: string; unit: string; cadence: 'weekly'; spotCap: string } {
  const prefill = offerPrefill(demand);
  return { ...prefill, spotCap: String(prefill.spotCap) };
}

export async function sendFoodRequest(demo: boolean, input: Record<string, unknown>): Promise<void> {
  if (!demo) {
    await api('/api/food-requests', { method: 'POST', body: JSON.stringify(input) });
    return;
  }
  const parsed = validateFoodRequest(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const db = loadDb();
  db.requests.push({
    ...parsed.value,
    id: Math.max(0, ...db.requests.map((row) => row.id)) + 1,
    status: 'open',
    createdAt: new Date().toISOString(),
  });
  saveDb(db);
}

export function demoNotices(): string[] {
  return loadDb().notices.slice(-3);
}

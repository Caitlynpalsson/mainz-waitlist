/**
 * Farm subscriptions. Shoppers subscribe first come first served.
 * Their quantity is reserved before a regular bag each cycle.
 * Phone numbers are stripped and never stored.
 * This file stays free of other local imports so Node can test it directly.
 */

const PHONE = /\b(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}\b/g;

export function stripPhone(raw: string): string {
  return raw.replace(PHONE, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
}

const HANDOFF_IDS = ['farm_stand', 'self_serve', 'host_drop', 'market_hub', 'home_delivery', 'meetup'] as const;
type HandoffId = (typeof HANDOFF_IDS)[number];

function isHandoffId(value: string): value is HandoffId {
  return (HANDOFF_IDS as readonly string[]).includes(value);
}

export type SpotMail = { kind: 'waitlist' | 'request'; to: string; subject: string; text: string };

export type Cadence = 'weekly' | 'biweekly';
export type SubStatus = 'incomplete' | 'active' | 'paused' | 'canceled';
export type WaitStatus = 'waiting' | 'offered' | 'joined' | 'removed';

export type PickupChoice = { id: string; day: string; label: string };

export type OfferDraft = {
  item: string;
  description: string;
  unit: string;
  priceCents: number;
  cadence: Cadence;
  handoffId: string;
  pickupDay: string;
  pickupLabel: string;
  spotCap: number;
  productId: number | null;
};

export type ShareOffer = OfferDraft & {
  id: number;
  farmId: number;
  farmKey: string;
  farmName: string;
  farmSlug: string;
  paused: boolean;
  stripeProductId: string;
  stripePriceId: string;
};

export type ShareSub = {
  id: number;
  publicId: string;
  offerId: number;
  farmId: number;
  email: string;
  name: string;
  qty: number;
  status: SubStatus;
  skipCycle: string;
  paidCycle: string;
  cancelAtEnd: boolean;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  createdAt: string;
};

export type ShareWait = {
  id: number;
  offerId: number;
  email: string;
  name: string;
  status: WaitStatus;
  createdAt: string;
};

const DAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const HOUR_MS = 60 * 60 * 1000;

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function emailOk(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 120;
}

export function formatDollars(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  if (abs % 100 === 0) return `$${abs / 100}`;
  return `$${(abs / 100).toFixed(2)}`;
}

export function cadenceLabel(cadence: Cadence): string {
  return cadence === 'biweekly' ? 'every 2 weeks' : 'every week';
}

export function offerPhrase(item: string, unit: string): string {
  const food = item.trim().toLowerCase();
  const size = unit.trim().toLowerCase();
  if (!size || food.includes(size)) return food;
  if (size === 'dozen') return `a dozen ${food}`;
  if (size === 'a dozen') return `${size} ${food}`.replace(/\s+/g, ' ').trim();
  return `${size} ${food}`.replace(/\s+/g, ' ').trim();
}

export function subscribeLine(input: {
  item: string;
  unit: string;
  cadence: Cadence;
  priceCents: number;
  spotsLeft: number;
  spotCap: number;
}): string {
  return `${offerPhrase(input.item, input.unit)} ${cadenceLabel(input.cadence)}, ${formatDollars(input.priceCents)}. ${input.spotsLeft} of ${input.spotCap} spots left.`;
}

export function sampleFarmKey(farm: { slug?: string; name?: string }): '87' | 'east-bench' | '' {
  const hay = `${farm.slug || ''} ${farm.name || ''}`.toLowerCase();
  if (hay.includes('87')) return '87';
  if (hay.includes('east bench') || hay.includes('east-bench')) return 'east-bench';
  return '';
}

export function farmKeyOf(farm: { slug?: string; name?: string }): string {
  return sampleFarmKey(farm) || (farm.slug || farm.name || 'farm').trim().toLowerCase();
}

export function parseCadence(value: unknown): Cadence | null {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'weekly' || text === 'every week' || text === 'week') return 'weekly';
  if (text === 'biweekly' || text === 'every 2 weeks' || text === 'every two weeks') return 'biweekly';
  return null;
}

function cleanText(value: unknown, max: number): string {
  return stripPhone(String(value ?? '')).replace(/\s+/g, ' ').trim().slice(0, max);
}

function hadPhone(value: unknown): boolean {
  const raw = String(value ?? '').replace(/\s+/g, ' ').trim();
  return stripPhone(raw) !== raw;
}

export function validateOffer(input: Record<string, unknown>): { ok: true; value: OfferDraft } | { ok: false; error: string } {
  if (hadPhone(input.item) || hadPhone(input.description) || hadPhone(input.pickupLabel) || hadPhone(input.unit)) {
    return { ok: false, error: 'leave phone numbers off this.' };
  }
  const item = cleanText(input.item, 80);
  const unit = cleanText(input.unit, 24);
  const description = cleanText(input.description, 280);
  const pickupLabel = cleanText(input.pickupLabel, 120);
  const pickupDay = cleanText(input.pickupDay, 16).toLowerCase().slice(0, 3);
  const cadence = parseCadence(input.cadence);
  const price = Math.round(Number(input.priceCents));
  const cap = Math.round(Number(input.spotCap));
  const productRaw = input.productId == null || input.productId === '' ? null : Math.round(Number(input.productId));
  if (!item) return { ok: false, error: 'add the item.' };
  if (!unit) return { ok: false, error: 'add a size or unit.' };
  if (!cadence) return { ok: false, error: 'pick weekly or every 2 weeks.' };
  if (!Number.isInteger(price) || price < 50 || price > 500_000) return { ok: false, error: 'use a price between $0.50 and $5,000.' };
  if (!Number.isInteger(cap) || cap < 1 || cap > 500) return { ok: false, error: 'set a spot cap between 1 and 500.' };
  if (!pickupLabel) return { ok: false, error: 'pick a pickup day and place.' };
  const handoffId = String(input.handoffId || 'farm_stand').trim();
  if (handoffId !== 'farm_stand' && !isHandoffId(handoffId)) return { ok: false, error: 'pick a pickup or delivery option.' };
  if (productRaw != null && (!Number.isInteger(productRaw) || productRaw < 1)) return { ok: false, error: 'that product is not on this farm.' };
  return {
    ok: true,
    value: {
      item,
      description,
      unit,
      priceCents: price,
      cadence,
      handoffId: isHandoffId(handoffId) ? handoffId : 'farm_stand',
      pickupDay: DAY_INDEX[pickupDay] == null ? '' : pickupDay,
      pickupLabel,
      spotCap: cap,
      productId: productRaw,
    },
  };
}

export function holdsSpot(sub: Pick<ShareSub, 'status' | 'cancelAtEnd' | 'createdAt'>, now: Date): boolean {
  if (sub.cancelAtEnd) return false;
  if (sub.status === 'active' || sub.status === 'paused') return true;
  if (sub.status === 'incomplete') {
    const created = Date.parse(sub.createdAt);
    if (Number.isFinite(created) && now.getTime() - created < HOUR_MS) return true;
  }
  return false;
}

/** Sample subscribers plus an active shopper. Paused, skipped, and cancelled shares are out. A waitlist hold is not a filled spot. */
export function filledSpots(offer: ShareOffer, subs: ShareSub[], now: Date): number {
  return subs.filter((sub) => sub.offerId === offer.id && countsTowardShare(subscriberStatus(sub, offer, now))).length;
}

export function spotsLeft(offer: ShareOffer, subs: ShareSub[], now: Date): number {
  return Math.max(0, offer.spotCap - filledSpots(offer, subs, now));
}

export type SubscribeGate = 'paused' | 'already' | 'offered' | 'waiting' | 'full' | 'open';

export function subscribeGate(offer: ShareOffer, subs: ShareSub[], waitlist: ShareWait[], email: string, now: Date): SubscribeGate {
  if (offer.paused) return 'paused';
  const who = normalizeEmail(email);
  const mine = subs.find((sub) => sub.offerId === offer.id && sub.email === who && (sub.status === 'active' || sub.status === 'paused'));
  if (who && mine) return 'already';
  const offered = waitlist.find((row) => row.offerId === offer.id && row.status === 'offered' && row.email === who);
  if (offered) return 'offered';
  const waiting = waitlist.find((row) => row.offerId === offer.id && row.status === 'waiting' && row.email === who);
  if (who && waiting) return 'waiting';
  if (spotsLeft(offer, subs, now) < 1) return 'full';
  return 'open';
}

export function cycleKey(now: Date, cadence: Cadence, pickupDay: string): string {
  const wanted = DAY_INDEX[pickupDay.slice(0, 3).toLowerCase()];
  const utc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const current = new Date(utc).getUTCDay();
  const day = wanted == null ? current : wanted;
  const delta = (day - current + 7) % 7;
  const pickup = new Date(utc + delta * 86400000);
  if (cadence === 'biweekly' && isoWeek(pickup) % 2 === 1) pickup.setUTCDate(pickup.getUTCDate() - 7);
  return pickup.toISOString().slice(0, 10);
}

export function pickupDateLabel(cycle: string): string {
  const when = new Date(`${cycle}T00:00:00Z`);
  if (Number.isNaN(when.getTime())) return cycle;
  return when.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
}

export function skipResumesAt(cycle: string, cadence: Cadence): number {
  const start = Date.parse(`${cycle}T00:00:00Z`);
  const days = cadence === 'biweekly' ? 14 : 7;
  return Math.floor(start / 1000) + days * 86400;
}

function isoWeek(date: Date): number {
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  return Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

export function reservesCycle(sub: ShareSub, offer: ShareOffer, cycle: string): boolean {
  if (offer.paused) return false;
  if (sub.skipCycle === cycle) return false;
  if (sub.paidCycle === cycle && sub.status !== 'paused') return true;
  return sub.status === 'active' && !sub.cancelAtEnd;
}

export function reservedUnits(subs: ShareSub[], offers: ShareOffer[], productId: number, now: Date): number {
  let total = 0;
  for (const sub of subs) {
    const offer = offers.find((row) => row.id === sub.offerId);
    if (!offer || offer.productId !== productId) continue;
    const cycle = cycleKey(now, offer.cadence, offer.pickupDay);
    if (!reservesCycle(sub, offer, cycle)) continue;
    total += Math.max(0, sub.qty);
  }
  return total;
}

export function bagLeft(stockQty: number, reserved: number): number {
  return Math.max(0, Math.floor(stockQty) - Math.max(0, reserved));
}

export function subscriberStatus(sub: ShareSub, offer: ShareOffer, now: Date): string {
  const cycle = cycleKey(now, offer.cadence, offer.pickupDay);
  if (sub.status === 'paused') return 'paused';
  if (sub.cancelAtEnd) return 'cancels after this delivery';
  if (sub.skipCycle === cycle) return 'skip next';
  if (sub.status === 'canceled') return 'canceled';
  return 'active';
}

export function showOnPickup(sub: ShareSub, offer: ShareOffer, now: Date): boolean {
  if (sub.status === 'incomplete') return false;
  const cycle = cycleKey(now, offer.cadence, offer.pickupDay);
  if (sub.status === 'canceled') return sub.paidCycle === cycle;
  return sub.status === 'active' || sub.status === 'paused';
}

export type PickupGroup = {
  date: string;
  cycle: string;
  rows: { name: string; item: string; unit: string; qty: number; status: string; publicId: string; offerId: number }[];
};

/** People who get this pickup. Paused, skipped, and cancelled shares are out. */
export function countsTowardShare(status: string): boolean {
  return status === 'active' || status === 'cancels after this delivery';
}

export function subscriberGroups(offers: ShareOffer[], subs: ShareSub[], now: Date): PickupGroup[] {
  const groups = new Map<string, PickupGroup>();
  for (const sub of subs) {
    const offer = offers.find((row) => row.id === sub.offerId);
    if (!offer || !showOnPickup(sub, offer, now)) continue;
    const cycle = cycleKey(now, offer.cadence, offer.pickupDay);
    const group = groups.get(cycle) || { date: pickupDateLabel(cycle), cycle, rows: [] };
    group.rows.push({
      name: (sub.name || 'shopper').trim().toLowerCase() || 'shopper',
      item: offer.item.toLowerCase(),
      unit: offer.unit.toLowerCase(),
      qty: sub.qty,
      status: subscriberStatus(sub, offer, now),
      publicId: sub.publicId,
      offerId: offer.id,
    });
    groups.set(cycle, group);
  }
  return [...groups.values()].sort((a, b) => a.cycle.localeCompare(b.cycle));
}

export function nextWaiting(waitlist: ShareWait[], offerId: number): ShareWait | null {
  const waiting = waitlist
    .filter((row) => row.offerId === offerId && row.status === 'waiting')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  return waiting[0] || null;
}

export function cancelSub(
  subs: ShareSub[],
  waitlist: ShareWait[],
  offer: ShareOffer | undefined,
  publicId: string,
): { subs: ShareSub[]; waitlist: ShareWait[]; mail: SpotMail | null; changed: boolean } {
  const current = subs.find((sub) => sub.publicId === publicId);
  if (!current || current.status === 'canceled') return { subs, waitlist, mail: null, changed: false };
  const nextSubs = subs.map((sub) => sub.publicId === publicId ? { ...sub, status: 'canceled' as const, cancelAtEnd: false } : sub);
  if (!offer) return { subs: nextSubs, waitlist, mail: null, changed: true };
  const waiting = nextWaiting(waitlist, offer.id);
  if (!waiting) return { subs: nextSubs, waitlist, mail: null, changed: true };
  const nextWait = waitlist.map((row) => row.id === waiting.id ? { ...row, status: 'offered' as const } : row);
  return {
    subs: nextSubs,
    waitlist: nextWait,
    mail: {
      kind: 'waitlist',
      to: waiting.email,
      subject: 'a spot opened',
      text: `a spot opened for ${offerPhrase(offer.item, offer.unit)} from ${(offer.farmName || 'a farm').toLowerCase()}. you are next in line. subscribe if you still want it.`,
    },
    changed: true,
  };
}

export function skipSub(sub: ShareSub, offer: ShareOffer, now: Date): ShareSub {
  return { ...sub, skipCycle: cycleKey(now, offer.cadence, offer.pickupDay) };
}

type HandoffBits = {
  farm_stand: { on: boolean; hours: string };
  self_serve: { on: boolean; spot: string };
  host_drop: { on: boolean; site: string; window: string };
  market_hub: { on: boolean; name: string; hours: string };
  home_delivery: { on: boolean; day: string; window: string };
  meetup: { on: boolean; window: string };
};

const PILL: Record<HandoffId, string> = {
  farm_stand: 'farm stand',
  self_serve: 'self-serve',
  host_drop: 'porch drop',
  market_hub: 'market',
  home_delivery: 'delivery',
  meetup: 'meet-up',
};

export function pickupChoices(input: {
  handoffs?: HandoffBits | null;
  windows?: { pickup?: { day: string; label: string }[]; delivery?: { day: string; label: string }[] };
  pickupSummary?: string;
  deliverySummary?: string;
}): PickupChoice[] {
  const choices: PickupChoice[] = [];
  if (input.handoffs) {
    for (const id of HANDOFF_IDS) {
      if (!input.handoffs[id].on) continue;
      const when = whenFor(id, input.handoffs);
      choices.push({ id, day: dayToken(when), label: `${PILL[id]}${when ? ` · ${when}` : ''}`.toLowerCase() });
    }
  }
  for (const slot of input.windows?.pickup || []) {
    choices.push({ id: 'farm_stand', day: dayToken(slot.day || slot.label), label: slot.label.toLowerCase() });
  }
  for (const slot of input.windows?.delivery || []) {
    choices.push({ id: 'home_delivery', day: dayToken(slot.day || slot.label), label: slot.label.toLowerCase() });
  }
  if (!choices.length && input.pickupSummary) {
    choices.push({ id: 'farm_stand', day: dayToken(input.pickupSummary), label: `pickup · ${input.pickupSummary}`.toLowerCase() });
  }
  if (input.deliverySummary && !choices.some((choice) => choice.id === 'home_delivery')) {
    choices.push({ id: 'home_delivery', day: dayToken(input.deliverySummary), label: `delivery · ${input.deliverySummary}`.toLowerCase() });
  }
  const seen = new Set<string>();
  return choices.filter((choice) => {
    const key = choice.label.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dayToken(value: string): string {
  const text = value.toLowerCase();
  for (const day of Object.keys(DAY_INDEX)) {
    if (text.includes(day)) return day;
  }
  return '';
}

function whenFor(id: HandoffId, handoff: HandoffBits): string {
  if (id === 'home_delivery') return [handoff.home_delivery.day, handoff.home_delivery.window].filter(Boolean).join(' ');
  if (id === 'farm_stand') return handoff.farm_stand.hours;
  if (id === 'self_serve') return handoff.self_serve.spot;
  if (id === 'host_drop') return [handoff.host_drop.site, handoff.host_drop.window].filter(Boolean).join(' · ');
  if (id === 'market_hub') return [handoff.market_hub.name, handoff.market_hub.hours].filter(Boolean).join(' · ');
  return handoff.meetup.window || "we'll text a time";
}

export function publicOffer(offer: ShareOffer, subs: ShareSub[], waitlist: ShareWait[], now: Date) {
  const left = spotsLeft(offer, subs, now);
  return {
    id: offer.id,
    farmId: offer.farmId,
    farmKey: offer.farmKey,
    farmName: offer.farmName,
    farmSlug: offer.farmSlug,
    item: offer.item,
    description: offer.description,
    unit: offer.unit,
    priceCents: offer.priceCents,
    cadence: offer.cadence,
    handoffId: offer.handoffId,
    pickupDay: offer.pickupDay,
    pickupLabel: offer.pickupLabel,
    spotCap: offer.spotCap,
    spotsLeft: left,
    paused: offer.paused,
    productId: offer.productId,
    line: subscribeLine({ ...offer, spotsLeft: left }),
  };
}

export type SubscriptionEvent =
  | { kind: 'ignore' }
  | { kind: 'checkout'; publicId: string; stripeSubscriptionId: string; stripeCustomerId: string; sessionId: string; paid: boolean }
  | { kind: 'invoice'; stripeSubscriptionId: string; invoiceId: string; amountCents: number; stripeCustomerId: string }
  | { kind: 'updated'; stripeSubscriptionId: string; status: SubStatus; cancelAtEnd: boolean; skip: boolean }
  | { kind: 'deleted'; stripeSubscriptionId: string };

export function readSubscriptionEvent(event: { type?: string; data?: { object?: Record<string, unknown> } }): SubscriptionEvent {
  const type = event.type || '';
  const obj = event.data?.object || {};
  if (type === 'checkout.session.completed' && obj.mode === 'subscription') {
    const meta = (obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : {}) as Record<string, unknown>;
    const publicId = typeof meta.subscription_id === 'string' ? meta.subscription_id : '';
    if (!publicId.startsWith('sh_')) return { kind: 'ignore' };
    return {
      kind: 'checkout',
      publicId,
      stripeSubscriptionId: stringId(obj.subscription),
      stripeCustomerId: stringId(obj.customer),
      sessionId: typeof obj.id === 'string' ? obj.id : '',
      paid: obj.payment_status === 'paid' || obj.payment_status == null,
    };
  }
  if (type === 'invoice.paid') {
    const stripeSubscriptionId = invoiceSubscriptionId(obj);
    const invoiceId = typeof obj.id === 'string' ? obj.id : '';
    if (!stripeSubscriptionId || !invoiceId) return { kind: 'ignore' };
    return {
      kind: 'invoice',
      stripeSubscriptionId,
      invoiceId,
      amountCents: Math.round(Number(obj.amount_paid ?? obj.amount_due ?? 0)),
      stripeCustomerId: stringId(obj.customer),
    };
  }
  if (type === 'customer.subscription.updated') {
    const stripeSubscriptionId = typeof obj.id === 'string' ? obj.id : '';
    if (!stripeSubscriptionId) return { kind: 'ignore' };
    const mapped = mapStripeStatus(obj);
    return { kind: 'updated', stripeSubscriptionId, ...mapped };
  }
  if (type === 'customer.subscription.deleted') {
    const stripeSubscriptionId = typeof obj.id === 'string' ? obj.id : '';
    if (!stripeSubscriptionId) return { kind: 'ignore' };
    return { kind: 'deleted', stripeSubscriptionId };
  }
  return { kind: 'ignore' };
}

export function isSubscriptionStripeEvent(event: { type?: string; data?: { object?: Record<string, unknown> } }): boolean {
  return readSubscriptionEvent(event).kind !== 'ignore';
}

function stringId(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string') return (value as { id: string }).id;
  return '';
}

function invoiceSubscriptionId(obj: Record<string, unknown>): string {
  const direct = stringId(obj.subscription);
  if (direct) return direct;
  const parent = obj.parent;
  if (!parent || typeof parent !== 'object') return '';
  const details = (parent as { subscription_details?: { subscription?: unknown } }).subscription_details;
  return stringId(details?.subscription);
}

function mapStripeStatus(obj: Record<string, unknown>): { status: SubStatus; cancelAtEnd: boolean; skip: boolean } {
  const cancelAtEnd = obj.cancel_at_period_end === true;
  const pause = obj.pause_collection;
  if (pause && typeof pause === 'object') {
    const resumes = (pause as { resumes_at?: unknown }).resumes_at;
    if (typeof resumes === 'number' && resumes > 0) return { status: 'active', cancelAtEnd, skip: true };
    return { status: 'paused', cancelAtEnd, skip: false };
  }
  const status = String(obj.status || '');
  if (status === 'canceled' || status === 'incomplete_expired') return { status: 'canceled', cancelAtEnd, skip: false };
  if (status === 'paused') return { status: 'paused', cancelAtEnd, skip: false };
  if (status === 'active' || status === 'trialing' || status === 'past_due') return { status: 'active', cancelAtEnd, skip: false };
  return { status: 'incomplete', cancelAtEnd, skip: false };
}

export function handoffOrStand(value: string): HandoffId {
  return (HANDOFF_IDS as readonly string[]).includes(value) ? value as HandoffId : 'farm_stand';
}

const SAMPLE_AT = '2026-12-01T00:00:00Z';
const SAMPLE_NAMES = ['ada', 'bo', 'cam', 'dee', 'eli', 'fran', 'gio', 'hale', 'ivy', 'jed', 'kit', 'lea', 'mo', 'ned', 'ora', 'pip', 'quin', 'ren'];

function sampleOffer(input: Partial<ShareOffer> & Pick<ShareOffer, 'id' | 'farmKey' | 'farmName' | 'farmSlug' | 'spotCap'>): ShareOffer {
  return {
    farmId: 0,
    productId: null,
    item: 'eggs',
    description: 'eggs from the farm. subscribers are first come first served.',
    unit: 'dozen',
    priceCents: 700,
    cadence: 'weekly',
    handoffId: 'farm_stand',
    pickupDay: 'sat',
    pickupLabel: 'sat · the farm',
    paused: false,
    stripeProductId: '',
    stripePriceId: '',
    ...input,
  };
}

export function sampleOffers(): ShareOffer[] {
  return [
    sampleOffer({ id: 1, farmKey: '87', farmName: '87 Farms', farmSlug: '87-farms', spotCap: 20, pickupLabel: 'sat · the farm' }),
    sampleOffer({
      id: 2,
      farmKey: 'east-bench',
      farmName: 'East Bench Orchard',
      farmSlug: 'east-bench-orchard',
      spotCap: 10,
      pickupLabel: 'sat · the shed',
      description: 'eggs from the orchard shed. subscribers are first come first served.',
    }),
  ];
}

/** 8 subscribers on 87 Farms (12 of 20 left) and 10 on East Bench (full). */
export function sampleSubscribers(): ShareSub[] {
  const rows: ShareSub[] = [];
  for (let i = 0; i < 8; i += 1) rows.push(sampleSub(i + 1, 1, SAMPLE_NAMES[i]));
  for (let i = 0; i < 10; i += 1) rows.push(sampleSub(i + 9, 2, SAMPLE_NAMES[i]));
  return rows;
}

function sampleSub(id: number, offerId: number, name: string): ShareSub {
  return {
    id,
    publicId: `sh_sample_${id}`,
    offerId,
    farmId: 0,
    email: `${name}.sample@example.com`,
    name,
    qty: 1,
    status: 'active',
    skipCycle: '',
    paidCycle: '',
    cancelAtEnd: false,
    stripeCustomerId: '',
    stripeSubscriptionId: '',
    createdAt: SAMPLE_AT,
  };
}

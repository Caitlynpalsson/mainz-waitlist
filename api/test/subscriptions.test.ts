import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { demandForFarm, demandLine, foodsMatch, offerPrefill, sampleRequests, validateFoodRequest } from '../src/foodRequests.ts';
import { demoFromProbe, previewDemoHost } from '../src/previewHost.ts';
import { assertStripeTestKey } from '../src/stripe.ts';
import {
  STRIPE_TEST_PLATFORM,
  stripePriceFields,
  subscriptionCheckoutFields,
  subscriptionPayoutMode,
} from '../src/subscriptionFields.ts';
import {
  bagLeft,
  cancelSub,
  countsTowardShare,
  cycleKey,
  isSubscriptionStripeEvent,
  readSubscriptionEvent,
  reservedUnits,
  sampleOffers,
  sampleSubscribers,
  spotsLeft,
  subscribeGate,
  subscribeLine,
  subscriberGroups,
  subscriberStatus,
  validateOffer,
} from '../src/subscriptions.ts';

const NOW = new Date('2026-12-15T18:00:00Z');

test('preview demo never runs on the public site', () => {
  assert.equal(previewDemoHost('themaincoursemarket.com'), false);
  assert.equal(previewDemoHost('www.themaincoursemarket.com'), false);
  assert.equal(demoFromProbe('themaincoursemarket.com', 404), false);
  assert.equal(demoFromProbe('www.themaincoursemarket.com', 404), false);
  assert.equal(previewDemoHost('preview.mainz-j4b.pages.dev'), true);
  assert.equal(previewDemoHost('branch.mainz-j4b.pages.dev'), true);
  assert.equal(demoFromProbe('preview.mainz-j4b.pages.dev', 404), true);
  assert.equal(demoFromProbe('preview.mainz-j4b.pages.dev', 200), false);
  assert.equal(demoFromProbe('preview.mainz-j4b.pages.dev', null), false);
  assert.equal(previewDemoHost('localhost'), false);
  assert.equal(previewDemoHost('evilmainz-j4b.pages.dev'), false);
});

test('87 farms egg card matches the sample line and east bench is full', () => {
  const offers = sampleOffers();
  const subs = sampleSubscribers();
  const eggs = offers[0];
  const left = spotsLeft(eggs, subs, NOW);
  assert.equal(left, 12);
  assert.equal(subscribeLine({ ...eggs, spotsLeft: left }), 'a dozen eggs every week, $7. 12 of 20 spots left.');
  const bench = offers[1];
  assert.equal(spotsLeft(bench, subs, NOW), 0);
  assert.equal(subscribeGate(bench, subs, [], 'new@example.com', NOW), 'full');
  assert.equal(subscribeGate(eggs, subs, [], 'new@example.com', NOW), 'open');
  const waiting = [{ id: 1, offerId: bench.id, email: 'caty@example.com', name: 'caty', status: 'waiting' as const, createdAt: '2026-12-02T00:00:00Z' }];
  assert.equal(subscribeGate(bench, subs, waiting, 'caty@example.com', NOW), 'waiting');
});

test('subscribers are reserved before bag stock, and a skip is not', () => {
  const offers = sampleOffers().map((offer) => ({ ...offer, productId: 9 }));
  const subs = sampleSubscribers().filter((sub) => sub.offerId === 1);
  assert.equal(reservedUnits(subs, offers, 9, NOW), 8);
  subs[0] = { ...subs[0], skipCycle: cycleKey(NOW, 'weekly', 'sat') };
  assert.equal(reservedUnits(subs, offers, 9, NOW), 7);
  assert.equal(bagLeft(10, 8), 2);
  assert.equal(bagLeft(3, 8), 0);
  assert.equal(cycleKey(NOW, 'weekly', 'sat'), '2026-12-19');
});

test('cancelling the demo sub puts 12 spots back on the card and the desk', () => {
  const offer = sampleOffers()[0];
  const subs = sampleSubscribers().filter((sub) => sub.offerId === offer.id);
  const demo = { ...subs[0], id: 100, publicId: 'sh_demo', email: 'caty@example.com', name: 'caty' };
  const joined = [...subs, demo];
  assert.equal(spotsLeft(offer, joined, NOW), 11);
  const cancelled = cancelSub(joined, [{
    id: 1, offerId: offer.id, email: 'next@example.com', name: 'next', status: 'waiting', createdAt: '2026-12-02T00:00:00Z',
  }], offer, demo.publicId);
  assert.equal(cancelled.waitlist[0].status, 'offered');
  assert.equal(spotsLeft(offer, cancelled.subs, NOW), 12);
  const packing = subscriberGroups([offer], cancelled.subs, NOW)[0].rows.filter((row) => countsTowardShare(row.status));
  assert.equal(packing.length, 8);
  assert.equal(offer.spotCap - packing.length, spotsLeft(offer, cancelled.subs, NOW));
});

test('cancel offers the oldest waiting email and only once', () => {
  const offer = sampleOffers()[1];
  const subs = sampleSubscribers().filter((sub) => sub.offerId === offer.id);
  const waitlist = [
    { id: 2, offerId: offer.id, email: 'second@example.com', name: 'second', status: 'waiting' as const, createdAt: '2026-12-02T00:00:00Z' },
    { id: 1, offerId: offer.id, email: 'first@example.com', name: 'first', status: 'waiting' as const, createdAt: '2026-12-01T00:00:00Z' },
  ];
  const first = cancelSub(subs, waitlist, offer, subs[0].publicId);
  assert.equal(first.mail?.to, 'first@example.com');
  assert.equal(first.waitlist.find((row) => row.email === 'first@example.com')?.status, 'offered');
  assert.equal(spotsLeft(offer, first.subs, NOW), 1);
  const again = cancelSub(first.subs, first.waitlist, offer, subs[0].publicId);
  assert.equal(again.changed, false);
  assert.equal(again.mail, null);
});

test('farmer list groups the pickup with name, item, qty, and status', () => {
  const offers = sampleOffers();
  const subs = sampleSubscribers().filter((sub) => sub.offerId === 1);
  subs[0] = { ...subs[0], skipCycle: '2026-12-19' };
  const groups = subscriberGroups(offers, subs, NOW);
  assert.equal(groups[0].date, 'sat, dec 19');
  assert.equal(groups[0].rows[0].name, 'ada');
  assert.equal(groups[0].rows[0].item, 'eggs');
  assert.equal(groups[0].rows[0].qty, 1);
  assert.equal(groups[0].rows[0].status, 'skip next');
  assert.equal(subscriberStatus(subs[1], offers[0], NOW), 'active');
  const packing = groups[0].rows.filter((row) => countsTowardShare(row.status));
  assert.equal(packing.length, 7);
  assert.equal(groups[0].rows.length - packing.length, 1);
});

test('stripe subscription checkout stays in test mode and can pay the farm', () => {
  assert.throws(() => assertStripeTestKey('sk_live_nope'), /stripe test key required/);
  const fields = subscriptionCheckoutFields({
    priceId: 'price_test_123',
    quantity: 1,
    email: 'ada@example.com',
    successUrl: 'https://preview.mainz-j4b.pages.dev/you?subscribed=1',
    cancelUrl: 'https://preview.mainz-j4b.pages.dev/farms/east-bench-orchard',
    publicId: 'sh_abc',
    offerId: 1,
    farmId: 4,
    destinationAccountId: 'acct_farm_test',
    applicationFeePercent: 0,
  });
  assert.equal(fields.mode, 'subscription');
  assert.equal(fields['subscription_data[transfer_data][destination]'], 'acct_farm_test');
  assert.equal(fields['subscription_data[application_fee_percent]'], undefined);
  assert.throws(() => subscriptionCheckoutFields({ ...{
    priceId: 'price_test_123', quantity: 1, email: 'a@b.co',
    successUrl: 'https://preview.mainz-j4b.pages.dev/you',
    cancelUrl: 'https://preview.mainz-j4b.pages.dev/you',
    publicId: 'sh_abc', offerId: 1, farmId: 1, destinationAccountId: STRIPE_TEST_PLATFORM,
  } }), /farm account required/);
  assert.equal(stripePriceFields({ productId: 'prod_test', priceCents: 700, cadence: 'biweekly' })['recurring[interval_count]'], '2');
  assert.equal(subscriptionPayoutMode({ accountId: 'acct_farm', chargesEnabled: true, payoutsEnabled: true }), 'destination');
  assert.equal(subscriptionPayoutMode({ accountId: '', chargesEnabled: false, payoutsEnabled: false }), 'pending');
  assert.equal(subscriptionPayoutMode({ accountId: 'acct_farm', chargesEnabled: true, payoutsEnabled: true }, { percent: 0, flatCents: 50 }), 'transfer');
});

test('subscription webhooks are recognized and bag payments are not', () => {
  assert.equal(isSubscriptionStripeEvent({ type: 'invoice.paid', data: { object: { id: 'in_1', subscription: 'sub_1', amount_paid: 700 } } }), true);
  assert.equal(isSubscriptionStripeEvent({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_1' } } }), true);
  assert.equal(isSubscriptionStripeEvent({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'active' } } }), true);
  assert.equal(isSubscriptionStripeEvent({ type: 'checkout.session.completed', data: { object: { mode: 'payment', id: 'cs_1' } } }), false);
  const invoice = readSubscriptionEvent({
    type: 'invoice.paid',
    data: { object: { id: 'in_1', amount_paid: 700, customer: 'cus_1', parent: { subscription_details: { subscription: 'sub_9' } } } },
  });
  assert.equal(invoice.kind, 'invoice');
  if (invoice.kind === 'invoice') assert.equal(invoice.stripeSubscriptionId, 'sub_9');
});

test('a phone number cannot be saved on an offer', () => {
  const bad = validateOffer({
    item: 'eggs',
    description: 'text 801-555-0100',
    unit: 'dozen',
    priceCents: 700,
    cadence: 'weekly',
    handoffId: 'farm_stand',
    pickupDay: 'sat',
    pickupLabel: 'sat · the farm',
    spotCap: 20,
  });
  assert.equal(bad.ok, false);
});

test('duck egg demand rolls up and pre-fills a subscription', () => {
  const demand = demandForFarm({ name: '87 Farms', slug: '87-farms', city: 'Huntington', zip: '84528' }, sampleRequests());
  const eggs = demand.find((row) => row.food === 'duck eggs');
  assert.ok(eggs);
  assert.equal(demandLine(eggs), '14 people near provo want duck eggs, 9 would subscribe');
  const prefill = offerPrefill(eggs);
  assert.equal(prefill.item, 'duck eggs');
  assert.equal(prefill.unit, 'dozen');
  assert.equal(prefill.cadence, 'weekly');
  assert.equal(foodsMatch('eggs', 'duck eggs'), false);
  assert.equal(foodsMatch('duck eggs', 'duck eggs'), true);
  const missing = validateFoodRequest({ food: 'duck eggs', amount: '', cadence: 'weekly', area: 'provo', email: 'a@b.co' });
  assert.equal(missing.ok, false);
});

test('new subscription copy has no dashes or banned claims', () => {
  const api = fileURLToPath(new URL('..', import.meta.url));
  const repo = join(api, '..');
  const owned = walk(join(api, 'src'))
    .concat(walk(join(api, 'migrations')).filter((file) => /0039|0040/.test(file)))
    .concat(walk(join(repo, 'app/src')))
    .filter((file) => /subscription|foodRequest|previewDemo|previewHost|subscribeCard|requestFood|mySubscriptions/.test(file));
  assert.ok(owned.length > 5);
  for (const file of owned) {
    const text = readFileSync(file, 'utf8');
    assert.equal(text.includes('\u2014'), false, file);
    assert.equal(text.includes('\u2013'), false, file);
    assert.equal(/goes live/i.test(text), false, file);
    assert.equal(/middleman/i.test(text), false, file);
    assert.equal(/cheaper/i.test(text), false, file);
    assert.equal(/restaurant/i.test(text), false, file);
  }
});

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(ts|tsx|sql)$/.test(name)) out.push(path);
  }
  return out;
}

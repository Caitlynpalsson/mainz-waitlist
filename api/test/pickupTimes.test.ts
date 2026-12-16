import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lookupPickupTime, orderNeedsPickupTime, parseFulfillment, pickupSpotNote, pickupStopKey, prefillPickupTime, readPickupTimes } from '../src/fulfillment.ts';

const farms = parseFulfillment(readFileSync(new URL('../samples/87-farms-fulfillment.json', import.meta.url), 'utf8'));
const vanguard = farms.options.find((option) => option.name === 'Vanguard' && option.schedule === 'wednesday')!;
const maries = farms.options.find((option) => option.name === "Marie's")!;

test('a confirmed time beats known windows, and a blank confirm does not', () => {
  assert.equal(prefillPickupTime(vanguard).day, 'wed');
  assert.equal(prefillPickupTime(vanguard).time, '3:30-5:30 pm');
  assert.equal(prefillPickupTime(maries).time, '');
  assert.equal(pickupSpotNote(vanguard, { confirmed: true, day: 'thu', time: '4-6 pm' }), 'west valley · thu 4-6 pm · order by mon 5 pm');
  assert.equal(pickupSpotNote(vanguard), 'west valley · wed 3:30-5:30 pm · order by mon 5 pm');
  assert.equal(pickupSpotNote(maries), 'riverton · time confirmed by text · order by mon 5 pm');
});

test('the same stop id finds a confirmation saved under any farm or listing name', () => {
  const key = pickupStopKey(vanguard);
  assert.equal(pickupStopKey({ name: 'Vanguard', schedule: 'wednesday', zip: '84119', address: 'a different line' }), key);
  const saved = readPickupTimes([{ key, day: 'wed', time: '4-6 pm', confirmed: true }]);
  const stores = { 'east bench orchard': saved, 'demo-east-bench': [] as ReturnType<typeof readPickupTimes> };
  const found = lookupPickupTime(stores, vanguard);
  assert.equal(found?.time, '4-6 pm');
  assert.equal(pickupSpotNote(vanguard, found), 'west valley · wed 4-6 pm · order by mon 5 pm');
  assert.equal(lookupPickupTime({ other: [] }, maries), null);
});

test('an order needs a pickup time only when that stop was not confirmed', () => {
  const saved = readPickupTimes([{ key: pickupStopKey(vanguard), day: 'wed', time: '3:30-5:30 pm', confirmed: true }]);
  assert.equal(orderNeedsPickupTime(farms.options, 'vanguard · 3:30-5:30pm', saved), false);
  assert.equal(orderNeedsPickupTime(farms.options, "marie's · wednesday", saved), true);
});

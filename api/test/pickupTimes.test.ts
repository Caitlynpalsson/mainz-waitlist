import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chooseDemoStops, SAMPLE_MATCHERS } from '../src/demoStops.ts';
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

test('sample stops load only from demoStops, unless the listing is that farm', () => {
  const own = farms.options.map((option) => ({ name: option.name, town: option.address }));
  const samples = SAMPLE_MATCHERS.filter((item) => item.id === '87').map((item) => ({ test: item.test, stops: own }));
  const east = [{ name: 'saturday stand', town: 'santaquin' }];

  const dashboard = chooseDemoStops({ farmName: 'East Bench', apiStops: [], forceSample: '', matchName: false, samples });
  assert.equal(dashboard.fromSample, false);
  assert.equal(dashboard.stops.length, 0);

  const dashboardNamedLikeSample = chooseDemoStops({ farmName: '87 Farms', apiStops: [], forceSample: '', matchName: false, samples });
  assert.equal(dashboardNamedLikeSample.stops.length, 0);

  const flagged = chooseDemoStops({ farmName: 'East Bench', apiStops: east, forceSample: '87', matchName: false, samples });
  assert.equal(flagged.fromSample, true);
  assert.equal(flagged.stops.some((stop) => stop.name === 'Vanguard'), true);
  assert.equal(flagged.stops.some((stop) => stop.name === 'the farm' && /huntington/i.test(stop.town)), true);

  const ownStops = chooseDemoStops({ farmName: 'East Bench', apiStops: east, forceSample: '', matchName: false, samples });
  assert.deepEqual(ownStops.stops, east);

  const listingOwn = chooseDemoStops({ farmName: '87 Farms', apiStops: [], forceSample: '', matchName: true, samples });
  assert.equal(listingOwn.fromSample, true);
  assert.equal(listingOwn.stops.some((stop) => stop.name === 'Vanguard'), true);

  const otherListing = chooseDemoStops({ farmName: 'Sample Lane Farm', apiStops: [], forceSample: '', matchName: true, samples });
  assert.equal(otherListing.stops.length, 0);

  const otherFlagged = chooseDemoStops({ farmName: 'Sample Lane Farm', apiStops: [], forceSample: '87', matchName: true, samples });
  assert.equal(otherFlagged.fromSample, true);
  assert.equal(otherFlagged.stops.some((stop) => stop.name === 'Vanguard'), true);

  const unknownFlag = chooseDemoStops({ farmName: '87 Farms', apiStops: [], forceSample: 'nope', matchName: true, samples });
  assert.equal(unknownFlag.stops.length, 0);

  assert.equal(SAMPLE_MATCHERS.some((item) => item.test('east bench') || item.test('east bench orchard')), false);
});

test('an order needs a pickup time only when that stop was not confirmed', () => {
  const saved = readPickupTimes([{ key: pickupStopKey(vanguard), day: 'wed', time: '3:30-5:30 pm', confirmed: true }]);
  assert.equal(orderNeedsPickupTime(farms.options, 'vanguard · 3:30-5:30pm', saved), false);
  assert.equal(orderNeedsPickupTime(farms.options, "marie's · wednesday", saved), true);
});

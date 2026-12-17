import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyDemoSpots, buildPickupStop, checkoutSpots, inputFromOption, orderPickupOptions, parseFulfillment, pickupSpotNote, pickupStopKey, schedulePhrase } from '../src/fulfillment.ts';

const farms = parseFulfillment(readFileSync(new URL('../samples/87-farms-fulfillment.json', import.meta.url), 'utf8'));

test('a new pickup spot matches the fulfillment stop shape', () => {
  const built = buildPickupStop({
    name: 'Jenkins Lane',
    city: 'West Jordan',
    address: '8667 S 3130 W',
    days: ['wed'],
    start: '3:30',
    end: '5:30 pm',
    cutoffDay: 'mon',
    cutoffTime: '5 pm',
    note: 'Park by the barn',
  });
  assert.equal(built.option.name, 'jenkins lane');
  assert.equal(built.option.address, '8667 s 3130 w, west jordan');
  assert.equal(built.option.schedule, 'every wed');
  assert.equal(pickupSpotNote(built.option), 'west jordan · every wed 3:30-5:30 pm · order by mon 5 pm');
  assert.equal(schedulePhrase('1st of the month'), '1st of the month');
  assert.deepEqual(built.option.windows, ['3:30-5:30 pm']);
  assert.equal(built.option.windows[0].includes('\u2013'), false);
  assert.equal(built.option.windows[0].includes('\u2014'), false);
  assert.equal(built.option.cutoff, 'order by mon 5 pm');
  assert.equal(built.option.feeCents, 0);
  assert.equal(built.note, 'park by the barn');
  const again = inputFromOption(built.option, built.note);
  assert.deepEqual(again.days, ['wed']);
  assert.equal(again.start, '3:30');
  assert.equal(again.end, '5:30 pm');
  assert.equal(again.cutoffDay, 'mon');
  assert.equal(again.cutoffTime, '5 pm');
  assert.equal(again.city, 'west jordan');
  assert.equal(again.note, 'park by the barn');
});

test('several weekdays stay on the stop', () => {
  const built = buildPickupStop({
    name: 'the farm',
    city: 'huntington',
    address: '',
    days: ['wed', 'sun'],
    start: '9 am',
    end: '1 pm',
    cutoffDay: '',
    cutoffTime: '',
    note: '',
  });
  assert.equal(built.option.schedule, 'every wed, every sun');
  assert.deepEqual(built.option.windows, ['9 am-1 pm']);
  assert.equal(built.option.cutoff, '');
  assert.equal(built.note, '');
});

test('an added spot stays in the shopper list and existing zips stay', () => {
  const added = {
    id: 'new-barn',
    name: 'new barn',
    city: 'west jordan',
    address: '1 main',
    days: ['wed'],
    start: '4:00',
    end: '6:00 pm',
    cutoffDay: 'mon',
    cutoffTime: '5 pm',
    note: '',
    zip: '',
  };
  const merged = applyDemoSpots(farms.options, [added], []);
  assert.equal(merged.length, farms.options.length + 1);
  assert.equal(merged.some((option) => option.name === 'new barn'), true);
  assert.equal(checkoutSpots(merged, '84119').visible.some((option) => option.name === 'new barn' || option.zip.length === 5), true);
  for (const original of farms.options) {
    const found = merged.find((option) => pickupStopKey(option) === pickupStopKey(original));
    assert.equal(found?.zip, original.zip);
  }
  const vanguard = farms.options.find((option) => option.name === 'Vanguard' && option.schedule === 'wednesday')!;
  const edited = applyDemoSpots(farms.options, [{ id: pickupStopKey(vanguard), ...inputFromOption(vanguard), note: 'bring a crate' }], []);
  assert.equal(edited.find((option) => option.id === pickupStopKey(vanguard))?.zip, vanguard.zip);
  assert.equal(edited.length, farms.options.length);
  const marie = farms.options.find((option) => option.name === "Marie's")!;
  const removed = applyDemoSpots(farms.options, [], [pickupStopKey(farms.options[0])]);
  assert.equal(removed.some((option) => pickupStopKey(option) === pickupStopKey(farms.options[0])), false);
  assert.equal(removed.find((option) => pickupStopKey(option) === pickupStopKey(marie))?.zip, marie.zip);
  const bare = { ...buildPickupStop({ ...added, city: '' }).option, name: 'new barn', zip: '', lat: null, lng: null };
  const ordered = orderPickupOptions([bare, ...farms.options], '84119');
  assert.equal(ordered[ordered.length - 1].name, 'new barn');
  assert.equal(checkoutSpots([bare, farms.options[0]], '84119').visible.some((option) => option.name === 'new barn'), true);
});

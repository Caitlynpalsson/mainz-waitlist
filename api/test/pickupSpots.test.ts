import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPickupStop, inputFromOption } from '../src/fulfillment.ts';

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
  assert.equal(built.option.schedule, 'wed');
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
  assert.equal(built.option.schedule, 'wed, sun');
  assert.deepEqual(built.option.windows, ['9 am-1 pm']);
  assert.equal(built.option.cutoff, '');
  assert.equal(built.note, '');
});

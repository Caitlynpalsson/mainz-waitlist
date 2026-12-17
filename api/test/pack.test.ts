import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupPackDays, packItemLine } from '../src/pack.ts';

test('a pack list groups a day and counts what is packed', () => {
  assert.equal(packItemLine([{ qty: 2, name: 'Carrots' }, { qty: 1, name: 'Eggs' }]), '2x carrots, 1x eggs');
  const days = groupPackDays([
    { id: 1, shopper: 'Caty', fulfillment: 'delivery', windowLabel: 'thu, dec 3', packed: true, items: '2x carrots', createdAt: '2026-12-01 12:00:00' },
    { id: 2, shopper: 'Ada', fulfillment: 'pickup', windowLabel: 'thu, dec 3', packed: false, items: '1x eggs', createdAt: '2026-12-01 12:00:00' },
    { id: 3, shopper: 'Old', fulfillment: 'delivery', windowLabel: 'mon, nov 2', packed: false, items: '1x honey', createdAt: '2026-10-01 12:00:00' },
  ], new Date('2026-12-01T18:00:00Z'));
  assert.equal(days.length, 1);
  assert.equal(days[0].label, 'thu, dec 3');
  assert.equal(days[0].bags, 2);
  assert.equal(days[0].packed, 1);
  assert.equal(days[0].orders[0].shopper, 'Caty');
  assert.equal(days[0].orders[0].fulfillment, 'delivery');
});

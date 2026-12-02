import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chooseMethod,
  coolerNote,
  cutoffLine,
  legacyHandoff,
  methodInstructions,
  parseHandoff,
  shopperLine,
} from '../src/handoff.ts';

test('an old farm still means farm stand and home delivery', () => {
  const handoff = legacyHandoff({
    offers_pickup: 1,
    offers_delivery: 1,
    pickup_summary: 'wed-sat 10-6',
    delivery_summary: 'thu',
    pickup_address: '12 orchard ln',
  });
  assert.equal(handoff.farm_stand.on, true);
  assert.equal(handoff.farm_stand.hours, 'wed-sat 10-6');
  assert.equal(handoff.home_delivery.on, true);
  assert.equal(chooseMethod({ handoff, fulfillment: 'delivery' }).id, 'home_delivery');
  assert.equal(chooseMethod({ handoff, asked: 'market_hub', fulfillment: 'pickup' }).id, 'farm_stand');
});

test('raw milk cannot ride along on a porch drop or a delivery', () => {
  const handoff = parseHandoff({
    farm_stand: { on: true, hours: 'daily 9-5', address: '12 orchard ln', note: 'red barn' },
    host_drop: { on: true, site: 'maple host', window: 'wed 2-6 pm', address: 'secret' },
    home_delivery: { on: true, window: 'thu 4-7', cooler: true },
  });
  const blocked = chooseMethod({ handoff, asked: 'host_drop', restricted: true });
  assert.equal('error' in blocked, true);
  const home = chooseMethod({ handoff, asked: 'home_delivery', restricted: true });
  assert.equal('error' in home, true);
  assert.equal(chooseMethod({ handoff, restricted: true }).id, 'farm_stand');
  assert.equal(methodInstructions('host_drop', handoff, false).includes('secret'), false);
  assert.equal(methodInstructions('host_drop', handoff, true).includes('secret'), true);
  assert.equal(shopperLine('farm_stand', 'daily 9-5'), 'farm stand daily 9-5');
  assert.equal(coolerNote('home_delivery', handoff, ['raw milk']), 'leave a cooler in a shady spot.');
  assert.equal(coolerNote('home_delivery', handoff, ['carrots']), '');
  assert.equal(cutoffLine('sun 6 pm'), 'order by sun 6 pm');
});

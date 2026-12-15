import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chooseMethod,
  coolerNote,
  cutoffLine,
  legacyHandoff,
  methodInstructions,
  withoutRepeatedSentences,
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

test('a pickup note that already names the address does not say it twice', () => {
  const line = methodInstructions('farm_stand', legacyHandoff({
    offers_pickup: 1,
    pickup_summary: 'sat',
    pickup_address: '120 e bench rd, santaquin',
    pickup_spot: 'saturday and sunday, 9 am to 1 pm, at the shed. 120 e bench rd, santaquin. bring a box or use ours.',
  }));
  assert.equal(line, 'sat. 120 e bench rd, santaquin. saturday and sunday, 9 am to 1 pm, at the shed. bring a box or use ours.');
  assert.equal(line.split('120 e bench rd').length, 2);
  const willow = methodInstructions('farm_stand', legacyHandoff({
    offers_pickup: 1,
    pickup_summary: 'sat',
    pickup_address: '4100 s 1700 w, spanish fork',
    pickup_spot: 'saturday at the stand, end of the lane. 4100 s 1700 w, spanish fork. 9 am to noon.',
  }));
  assert.equal(willow.split('4100 s 1700 w').length, 2);
  const bee = withoutRepeatedSentences('fri. 40 w utah ave, payson. friday, 10 am to 4 pm, side door on utah ave. 40 w utah ave, payson.');
  assert.equal(bee, 'fri. 40 w utah ave, payson. friday, 10 am to 4 pm, side door on utah ave.');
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

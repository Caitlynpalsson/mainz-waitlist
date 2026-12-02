import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutoffPhrase, formatFulfillment, parseCutoff, storeCutoff } from '../src/schedule.ts';

test('bag, checkout, and the stand share one cutoff line', () => {
  const fromFarm = formatFulfillment({ kind: 'delivery', when: 'thu, dec 3', cutoff: 'wed 6pm' });
  const fromPhrase = formatFulfillment({ kind: 'delivery', when: 'delivers thu, dec 3', cutoff: 'order by wed 6 pm' });
  assert.equal(fromFarm.line, fromPhrase.line);
  assert.equal(fromFarm.line, 'delivers thu, dec 3 · order by wed 6 pm');
  assert.equal(fromFarm.line.includes('6pm'), false);
  assert.equal(fromFarm.cutoff, 'order by wed 6 pm');
  assert.equal(cutoffPhrase('sun 6 pm'), 'order by sun 6 pm');
  assert.deepEqual(parseCutoff('sun 6pm'), { weekday: 'sun', time: '6 pm' });
  assert.equal(storeCutoff('sunday', '6:00 pm'), 'sun 6 pm');
  const soon = formatFulfillment({
    kind: 'pickup',
    when: 'sat, dec 5',
    cutoff: 'wed 6 pm',
    now: new Date('2026-12-02T18:00:00Z'),
  });
  assert.equal(soon.line.startsWith('pickup sat, dec 5 · order by wed 6 pm'), true);
  assert.equal(soon.countdown.startsWith('closes in '), soon.countdown.length > 0);
});

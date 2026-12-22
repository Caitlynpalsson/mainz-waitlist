import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stockMatchKey } from '../src/stockMatch.ts';

test('a missing photo follows the food name, and eggplant is not eggs', () => {
  assert.equal(stockMatchKey('eggs'), 'eggs');
  assert.equal(stockMatchKey('eggplant'), 'produce');
  assert.equal(stockMatchKey('raw honey'), 'honey');
  assert.equal(stockMatchKey('peaches'), 'peaches');
  assert.equal(stockMatchKey('strawberries'), 'berries');
  assert.equal(stockMatchKey('cheddar'), 'cheese');
  assert.equal(stockMatchKey('raw milk'), 'milk');
  assert.equal(stockMatchKey('ground beef'), 'beef');
  assert.equal(stockMatchKey('whole chicken'), 'chicken');
  assert.equal(stockMatchKey('pork chops'), 'pork');
  assert.equal(stockMatchKey('kale'), 'greens');
  assert.equal(stockMatchKey('tomatoes'), 'tomatoes');
  assert.equal(stockMatchKey('pumpkin'), 'pumpkin');
  assert.equal(stockMatchKey('sourdough bread'), 'bread');
  assert.equal(stockMatchKey('peach jam'), 'jam');
  assert.equal(stockMatchKey('mixed flowers'), 'flowers');
  assert.equal(stockMatchKey('basil'), 'herbs');
  assert.equal(stockMatchKey('mystery box'), 'produce');
});

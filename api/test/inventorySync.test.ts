import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PACK_TO_ORDER,
  matchStoreItem,
  nextAvailability,
  parseEightySevenFarmsFeed,
  parseFeedJson,
  parseShopifyFeed,
  parseSquarespaceFeed,
  shouldSyncInventory,
} from '../src/inventoryParse.ts';
import { INVENTORY_WHERE_LINE, INVENTORY_WHERE_TITLE, inventoryWhereFromChoice, publicOnboarding } from '../src/listing.ts';

const shopifyFeed = {
  products: [
    {
      id: 11,
      title: 'Ground Beef 90/10',
      handle: 'ground-round-steak',
      variants: [
        { id: 101, available: true, inventory_quantity: 4 },
        { id: 102, available: true },
      ],
    },
    {
      id: 12,
      title: 'Tri-Tip',
      handle: 'loin-bottom-sirloin-tri-tip',
      variants: [{ id: 201, available: false }],
    },
    {
      id: 13,
      title: 'Mystery Box',
      handle: 'mystery-box',
      variants: [{ id: 301 }],
    },
  ],
};

const squarespaceFeed = {
  items: [
    {
      id: 'sq-lamb',
      title: 'Lamb Share Deposit',
      urlId: 'lambbulk',
      variants: [{ id: 'v-lamb', unlimited: false, qtyInStock: 21 }],
    },
    {
      id: 'sq-pork',
      title: 'Pork Bundle Deposit',
      urlId: 'porkbundle',
      structuredContent: {
        variants: [{ id: 'v-pork', unlimited: false, qtyInStock: 0 }],
      },
    },
    {
      id: 'sq-beef',
      title: 'Beef Share Deposit',
      urlId: 'beefbulk',
      variants: [{ id: 'v-beef', unlimited: true, qtyInStock: 0 }],
    },
  ],
};

const eightySevenFeed = {
  products: [
    {
      id: 'p-eggs',
      name: 'Fresh Eggs - 1 Dozen',
      slug: 'fresh-eggs-1-dozen',
      variants: [{ id: 'v-eggs', availabilityStatus: 'in_stock', availabilityLabel: 'In stock', stockCount: null }],
    },
    {
      id: 'p-jerky',
      name: 'Beef Jerky',
      slug: 'beef-jerky',
      variants: [
        { id: 'v-garlic', availabilityStatus: 'out_of_stock', availabilityLabel: 'Out of stock', stockCount: '0' },
        { id: 'v-original', availabilityStatus: 'out_of_stock', availabilityLabel: 'Out of stock', stockCount: '0' },
      ],
    },
    {
      id: 'p-steak',
      name: 'Beef Steak',
      slug: 'beef-steak',
      variants: [{ id: 'v-steak', availabilityStatus: 'in_stock', availabilityLabel: 'Pre-order', preorder: true, stockCount: null }],
    },
    {
      id: 'p-milk',
      name: 'Raw Milk',
      slug: 'raw-milk',
      variants: [
        { id: 'v-gal', availabilityStatus: 'in_stock', stockCount: null },
        { id: 'v-half', availabilityStatus: 'out_of_stock', stockCount: '0' },
      ],
    },
  ],
  nextOffset: null,
};

test('shopify parser reads available and sold out variants', () => {
  const parsed = parseShopifyFeed(shopifyFeed);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const ground = parsed.items.find((item) => item.handle === 'ground-round-steak');
  const triTip = parsed.items.find((item) => item.handle === 'loin-bottom-sirloin-tri-tip');
  const mystery = parsed.items.find((item) => item.handle === 'mystery-box');
  assert.equal(ground?.soldOut, false);
  assert.equal(ground?.stockQty, 4);
  assert.equal(triTip?.soldOut, true);
  assert.equal(mystery?.soldOut, null);
});

test('squarespace parser treats unlimited as in stock and zero qty as sold out', () => {
  const parsed = parseSquarespaceFeed(squarespaceFeed);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.items.find((item) => item.handle === 'lambbulk')?.soldOut, false);
  assert.equal(parsed.items.find((item) => item.handle === 'lambbulk')?.stockQty, 21);
  assert.equal(parsed.items.find((item) => item.handle === 'porkbundle')?.soldOut, true);
  assert.equal(parsed.items.find((item) => item.handle === 'beefbulk')?.soldOut, false);
});

test('87 farms parser keeps preorder available and marks only explicit sold out', () => {
  const parsed = parseEightySevenFarmsFeed(eightySevenFeed);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.items.find((item) => item.handle === 'fresh-eggs-1-dozen')?.soldOut, false);
  assert.equal(parsed.items.find((item) => item.handle === 'beef-jerky')?.soldOut, true);
  assert.equal(parsed.items.find((item) => item.handle === 'beef-jerky')?.stockQty, 0);
  assert.equal(parsed.items.find((item) => item.handle === 'beef-steak')?.soldOut, false);
  assert.equal(parsed.items.find((item) => item.handle === 'raw-milk')?.soldOut, false);
});

test('malformed store feeds fail instead of looking sold out', () => {
  assert.equal(parseShopifyFeed({}).ok, false);
  assert.equal(parseShopifyFeed({ products: 'nope' }).ok, false);
  assert.equal(parseSquarespaceFeed({ items: null }).ok, false);
  assert.equal(parseEightySevenFarmsFeed({ products: {} }).ok, false);
  assert.equal(parseFeedJson('shopify', '').ok, false);
  assert.equal(parseFeedJson('shopify', '<html>nope</html>').ok, false);
  assert.equal(parseFeedJson('squarespace', '{').ok, false);
  const failed = parseFeedJson('87farms', 'not-json');
  assert.equal(failed.ok, false);
});

test('a failed check keeps the last known availability', () => {
  assert.equal(nextAvailability('', true, false), '');
  assert.equal(nextAvailability('next batch coming', false, false), 'next batch coming');
  assert.equal(nextAvailability('', true, true), 'next batch coming');
  assert.equal(nextAvailability('next batch coming', false, true), '');
  assert.equal(nextAvailability('', null, true), '');
  assert.equal(nextAvailability('next batch coming', null, true), 'next batch coming');
});

test('sync skips pack to order and farms with no store link', () => {
  assert.equal(shouldSyncInventory('', true), true);
  assert.equal(shouldSyncInventory('shopify', true), true);
  assert.equal(shouldSyncInventory(PACK_TO_ORDER, true), false);
  assert.equal(shouldSyncInventory('shopify', false), false);
  assert.equal(shouldSyncInventory('', false), false);
  assert.equal(inventoryWhereFromChoice('Shopify'), 'shopify');
  assert.equal(inventoryWhereFromChoice("we don't track stock (pack to order)"), PACK_TO_ORDER);
  assert.equal(inventoryWhereFromChoice('barn2door'), '');
});

test('store items match listing names without marking unmatched food sold out', () => {
  const parsed = parseShopifyFeed(shopifyFeed);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(matchStoreItem({ name: 'ground beef' }, parsed.items)?.handle, 'ground-round-steak');
  assert.equal(matchStoreItem({ name: 'tri tip' }, parsed.items)?.soldOut, true);
  assert.equal(matchStoreItem({ name: 'honey' }, parsed.items), null);
  const eggs = parseEightySevenFarmsFeed(eightySevenFeed);
  assert.equal(eggs.ok, true);
  if (!eggs.ok) return;
  assert.equal(matchStoreItem({ name: 'eggs' }, eggs.items)?.handle, 'fresh-eggs-1-dozen');
});

test('inventory onboarding copy stays optional and stores a blank default', () => {
  const shown = publicOnboarding({});
  assert.equal(shown.inventoryWhere, '');
  assert.equal(publicOnboarding({ inventory_where: 'squarespace' }).inventoryWhere, 'squarespace');
  const copy = `${INVENTORY_WHERE_TITLE} ${INVENTORY_WHERE_LINE} ${PACK_TO_ORDER}`;
  assert.equal(/—|–/.test(copy), false);
  assert.equal(INVENTORY_WHERE_TITLE, 'where do you track inventory?');
});

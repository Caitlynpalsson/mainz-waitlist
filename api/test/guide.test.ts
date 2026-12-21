import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ONBOARDING_SMS, ONBOARDING_TEXT_US } from '../src/listing.ts';
import {
  FARM_STEPS,
  GUIDE_FAQS,
  GUIDE_FALLBACK,
  GUIDE_SMS,
  GUIDE_TEXT_US,
  OFFICIAL_TRUST,
  REP_STEPS,
  cannedAnswerer,
  cannedReply,
  farmGuideFacts,
  guideMessages,
  guideStorageKey,
  guideView,
  markGuideStep,
  readGuideState,
  repGuideFacts,
  APPROVAL_TASK_LINE,
  APPROVAL_TASK_TITLE,
  BANK_TASK_LINE,
  FARM_FIELD_STOCK,
  PHOTO_TASK_LINE,
  PHOTO_TASK_TITLE,
  PRODUCTS_TASK_LINE,
  PRODUCTS_TASK_TITLE,
  PROFILE_TASK_LINE,
  PROFILE_TASK_TITLE,
  SETUP_DONE_LINE,
  SETUP_HELP_LABEL,
  SETUP_PAGE_SUBTITLE,
  SETUP_PAY_SECURE,
  SETUP_PAY_TITLE,
  SHOPPER_PREVIEW_HEADING,
  farmHeroPhoto,
  letterNote,
  LOOKS_RIGHT,
  MAKE_EDITS,
  SKIP_FOR_NOW,
  completeFarmStep,
  farmStepPreview,
  guideResetRequested,
  pageGuideNext,
  setupStepLabel,
  searchFaqs,
  setupLook,
  workersAiAnswerer,
  type WorkersAiBinding,
} from '../src/guide.ts';

test('the helper walks one farm step at a time and remembers a rep tap', () => {
  const facts = farmGuideFacts({
    name: 'Sample Lane',
    town: 'Spanish Fork',
    story: 'peaches and eggs',
    photo: 'profile-sample',
    pricedProducts: 0,
  });
  assert.equal(facts.profile, true);
  assert.equal(facts.photos, true);
  assert.equal(facts.products, false);
  assert.equal(facts.bank, false);
  const state = readGuideState(null, 'farm');
  const view = guideView('farm', facts, state);
  assert.equal(view.current.id, 'products');
  assert.equal(view.doneCount, 2);
  assert.equal(view.steps.find((step) => step.id === 'photos')?.done, true);
  assert.equal(view.total, FARM_STEPS.length);
  assert.deepEqual(FARM_STEPS.map((step) => step.id), ['profile', 'products', 'photos', 'bank', 'approval']);
  const saved = readGuideState(JSON.stringify({ stepId: 'photos', done: ['photos'], dismissed: true }), 'farm');
  assert.equal(saved.stepId, 'photos');
  const later = guideView('farm', { ...facts, products: true, approval: true }, saved);
  assert.equal(later.current.id, 'bank');
  assert.equal(later.steps.find((step) => step.id === 'approval')?.done, true);
  const rep = guideView('rep', repGuideFacts({ farms: 0, shoppers: 1 }), markGuideStep(readGuideState(null, 'rep'), 'share', 'rep'));
  assert.equal(rep.steps.find((step) => step.id === 'share')?.done, true);
  assert.equal(rep.steps.find((step) => step.id === 'shoppers')?.done, true);
  assert.equal(rep.current.id, 'qr');
  assert.equal(REP_STEPS.length, 4);
});

test('faq search stays on the canned answers and never names a farm phone', async () => {
  const fees = searchFaqs('farm', 'keep');
  assert.equal(fees[0].q, 'How much do I keep?');
  assert.equal(fees.some((item) => item.a.includes('100%')), true);
  assert.equal(searchFaqs('farm', 'monday')[0].a.includes('1 to 3 days'), true);
  assert.equal(searchFaqs('farm', 'monday')[0].a.includes('Monday'), true);
  assert.deepEqual(searchFaqs('farm', '').map((item) => item.id), ['keep', 'monday', 'check']);
  assert.equal(searchFaqs('farm', 'bank details').length, 0);
  assert.equal(searchFaqs('farm', 'reps').length, 0);
  const bank = FARM_STEPS.find((step) => step.id === 'bank');
  assert.equal(bank?.tip, "You'll connect your bank on Stripe's secure page, so we never see your bank details. Rather get a check? That works too.");
  assert.equal(FARM_STEPS.find((step) => step.id === 'photos')?.tip, 'A real photo helps people trust you. A stock photo is fine until you have one.');
  assert.equal(/goes live/i.test(JSON.stringify(FARM_STEPS)), false);
  assert.equal(searchFaqs('farm', 'check')[0].q, 'Can I get a check instead?');
  const earn = await cannedAnswerer().answer({ audience: 'rep', question: 'how much do reps earn?' });
  assert.equal(earn.source, 'canned');
  assert.equal(earn.text.includes('3%'), true);
  assert.equal(earn.text.includes('The Main Course service fee'), true);
  assert.equal(cannedReply({ audience: 'farm', question: 'how much do reps earn?' }).text, GUIDE_FALLBACK);
  assert.equal(cannedReply({ audience: 'farm', question: 'what is the weather' }).text, GUIDE_FALLBACK);
  const blob = JSON.stringify(GUIDE_FAQS) + JSON.stringify(FARM_STEPS);
  assert.equal(blob.includes('\u2014'), false);
  assert.equal(blob.includes(GUIDE_TEXT_US), false);
  assert.equal(/\b\d{3}-\d{3}-\d{4}\b/.test(blob), false);
});

test('the farm setup defaults to the tile page and the old sheet stays optional', () => {
  assert.equal(setupLook(undefined), 'page');
  assert.equal(setupLook(''), 'page');
  assert.equal(setupLook('nope'), 'page');
  assert.equal(setupLook('page'), 'page');
  assert.equal(setupLook('letter'), 'letter');
  assert.equal(setupLook(['official']), 'official');
  assert.equal(setupLook('sheet'), 'sheet');
  assert.equal(setupLook('card'), 'sheet');
  const note = letterNote('Sample Lane');
  assert.equal(note, 'Hi Sample Lane. The Main Course is a Utah farm market. We built this page for you, and it\'s yours.');
  assert.equal(letterNote('  ').includes('The Main Course'), true);
  assert.equal(SETUP_PAGE_SUBTITLE, 'Set up your farm page');
  assert.equal(SETUP_DONE_LINE, 'Nice work. Text support if a step feels stuck.');
  assert.equal(SETUP_HELP_LABEL, 'need help? text support 972-510-3326');
  assert.equal(SHOPPER_PREVIEW_HEADING, "here's how your page looks to shoppers");
  assert.deepEqual([...OFFICIAL_TRUST], ['Secured by Stripe', 'Utah owned', 'Cancel anytime']);
  const farmCopy = [
    note,
    SETUP_PAGE_SUBTITLE,
    SETUP_DONE_LINE,
    SETUP_HELP_LABEL,
    PHOTO_TASK_TITLE,
    PHOTO_TASK_LINE,
    PROFILE_TASK_TITLE,
    PROFILE_TASK_LINE,
    PRODUCTS_TASK_TITLE,
    PRODUCTS_TASK_LINE,
    BANK_TASK_LINE,
    APPROVAL_TASK_TITLE,
    APPROVAL_TASK_LINE,
    SHOPPER_PREVIEW_HEADING,
    ...FARM_STEPS.map((step) => `${step.title} ${step.tip} ${step.action}`),
    ...GUIDE_FAQS.filter((item) => item.audiences.includes('farm')).map((item) => `${item.q} ${item.a}`),
  ].join(' ');
  assert.equal(/caty/i.test(farmCopy), false);
  assert.equal(farmCopy.includes('\u2014'), false);
  assert.equal(/goes live/i.test(farmCopy), false);
});

test('done on a setup step checks it off, and the next unfinished step opens', () => {
  const pageFacts = { profile: false, products: false, photos: false, bank: false, approval: false };
  const start = readGuideState(null, 'farm');
  const afterProfile = completeFarmStep(start, 'profile');
  const profileDone = guideView('farm', pageFacts, afterProfile);
  assert.equal(profileDone.steps.find((step) => step.id === 'profile')?.done, true);
  assert.equal(profileDone.current.id, 'products');
  assert.equal(profileDone.complete, false);
  const productsOnly = guideView('farm', pageFacts, completeFarmStep(start, 'products'));
  assert.equal(productsOnly.steps.find((step) => step.id === 'products')?.done, true);
  assert.equal(productsOnly.current.id, 'profile');
  let state = afterProfile;
  for (const id of ['products', 'photos', 'bank', 'approval']) state = completeFarmStep(state, id);
  const finished = guideView('farm', pageFacts, state);
  assert.equal(finished.complete, true);
  assert.equal(finished.doneCount, 5);
  const stored = readGuideState(JSON.stringify(afterProfile), 'farm');
  assert.deepEqual(stored.done, ['profile']);
  assert.equal(stored.stepId, 'products');
});

test('a prefilled step can be confirmed, and a blank step still asks for the missing info', () => {
  const draft = {
    name: 'Sample Lane',
    town: 'Spanish Fork',
    story: 'peaches and eggs',
    products: [
      { name: 'peaches', unit: 'lb', priceCents: 500, photoKey: 'peaches' },
      { name: 'eggs', unit: 'dozen', priceCents: 600, photoKey: 'eggs' },
    ],
  };
  const profile = farmStepPreview('profile', draft);
  assert.equal(profile.prefilled, true);
  assert.deepEqual(profile.lines, ['Sample Lane', 'Spanish Fork', 'peaches and eggs']);
  const products = farmStepPreview('products', draft);
  assert.equal(products.prefilled, true);
  assert.equal(products.lines[0], 'peaches, $5 / lb');
  assert.equal(farmStepPreview('photos', draft).prefilled, true);
  assert.equal(farmStepPreview('bank', draft).prefilled, false);
  assert.equal(farmStepPreview('approval', draft).prefilled, false);
  assert.equal(farmStepPreview('profile', { name: '', town: '' }).prefilled, false);
  assert.equal(farmStepPreview('products', { products: [] }).prefilled, false);
  const pageFacts = { profile: false, products: false, photos: false, bank: false, approval: false };
  const confirmed = guideView('farm', pageFacts, completeFarmStep(readGuideState(null, 'farm'), 'profile'));
  assert.equal(confirmed.steps.find((step) => step.id === 'profile')?.done, true);
  assert.equal(confirmed.current.id, 'products');
  assert.equal(LOOKS_RIGHT, 'looks right');
  assert.equal(MAKE_EDITS, 'no, make edits');
  assert.equal(SKIP_FOR_NOW, 'skip for now');
  assert.equal(`${LOOKS_RIGHT} ${MAKE_EDITS} ${profile.lines.join(' ')}`.includes('\u2014'), false);
  assert.equal(guideResetRequested('1'), true);
  assert.equal(guideResetRequested(undefined, 'true'), true);
  assert.equal(guideResetRequested('0'), false);
});

test('next on the tile page stays on the tiles and a missing portrait uses the field', () => {
  const ids = FARM_STEPS.map((step) => step.id);
  const fromPhotos = pageGuideNext(ids, 'photos', ['profile', 'products']);
  assert.equal(fromPhotos.leaveTiles, false);
  assert.equal(fromPhotos.stepId, 'bank');
  assert.deepEqual(fromPhotos.done, ['profile', 'products', 'photos']);
  const fromBank = pageGuideNext(ids, 'bank', fromPhotos.done);
  assert.equal(fromBank.stepId, 'approval');
  assert.equal(fromBank.leaveTiles, false);
  const sample = guideView('farm', {
    profile: true,
    products: true,
    photos: true,
    bank: false,
    approval: true,
  }, { dismissed: false, stepId: fromBank.stepId, done: fromBank.done });
  assert.equal(sample.complete, true);
  assert.equal(sample.current.id, 'approval');
  const stillOpen = guideView('farm', {
    profile: true,
    products: true,
    photos: true,
    bank: false,
    approval: false,
  }, { dismissed: false, stepId: fromBank.stepId, done: fromPhotos.done.concat('bank') });
  assert.equal(stillOpen.complete, false);
  assert.equal(stillOpen.current.id, 'approval');
  assert.equal(farmHeroPhoto(''), FARM_FIELD_STOCK);
  assert.equal(farmHeroPhoto('placeholder'), FARM_FIELD_STOCK);
  assert.equal(farmHeroPhoto('profile-gilgen-farm'), 'profile-gilgen-farm');
  assert.equal(setupStepLabel(0, 5, false), 'Step 1 of 5');
  assert.equal(setupStepLabel(2, 5, false), 'Step 3 of 5');
  assert.equal(setupStepLabel(5, 5, true), 'Step 5 of 5');
  assert.equal(SETUP_PAY_TITLE, 'How do you want to get paid?');
  assert.equal(SETUP_PAY_SECURE, 'Secured by Stripe.');
  const pay = `${SETUP_PAY_TITLE} ${SETUP_PAY_SECURE}`;
  assert.equal(pay.includes('\u2014'), false);
  assert.equal(/goes live/i.test(pay), false);
  assert.equal(/we never see your bank details/i.test(pay), false);
});

test('a workers ai binding can plug in later and the app does not call it', async () => {
  let called = 0;
  const ai: WorkersAiBinding = {
    async run(model, input) {
      called += 1;
      assert.equal(model, '@cf/meta/llama-3.1-8b-instruct');
      assert.equal(input.messages[0].role, 'system');
      assert.equal(input.messages[1].role, 'user');
      return { response: 'you keep 90%.' };
    },
  };
  const reply = await workersAiAnswerer(ai).answer({ audience: 'farm', question: 'fees?' });
  assert.equal(called, 1);
  assert.equal(reply.source, 'ai');
  assert.equal(guideMessages({ audience: 'farm', question: 'fees?' })[0].content.includes(GUIDE_TEXT_US), true);
  const app = join(process.cwd(), '..', 'app');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.expo') continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name)) files.push(path);
    }
  };
  walk(app);
  const hit = files.filter((path) => readFileSync(path, 'utf8').includes('workersAiAnswerer'));
  assert.deepEqual(hit, []);
  assert.equal(guideStorageKey('farm', 'lk_ABC').startsWith('mainz.guide.farm.lk_'), true);
  assert.equal(GUIDE_TEXT_US, ONBOARDING_TEXT_US);
  assert.equal(GUIDE_SMS, ONBOARDING_SMS);
});

/**
 * Setup helper copy and the answer layer.
 * The app uses canned answers only. workersAiAnswerer matches a Cloudflare
 * Workers AI binding so a model can be plugged in later. Nothing here calls one.
 */

export type GuideAudience = 'farm' | 'rep';

/** Farm setup looks. No param is the tile page. `sheet` is the old bottom card. */
export type SetupLook = 'page' | 'letter' | 'official' | 'sheet';

export function setupLook(value: unknown): SetupLook {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'letter' || raw === 'official' || raw === 'page' || raw === 'sheet') return raw;
  if (raw === 'card') return 'sheet';
  return 'page';
}

export const SETUP_PAGE_SUBTITLE = 'Set up your farm page';
export const SETUP_DONE_LINE = 'Nice work. Text support if a step feels stuck.';
export const PHOTO_TASK_TITLE = 'Your photos';
export const PHOTO_TASK_LINE = 'Tap a product to add your own photo. Stock photos are fine for now.';
export const PROFILE_TASK_TITLE = 'Your profile';
export const PROFILE_TASK_LINE = 'Your name, your town, and one warm line about the farm.';
export const PRODUCTS_TASK_TITLE = 'Products and prices';
export const PRODUCTS_TASK_LINE = 'Search or pick what you sell, then set a price.';
export const BANK_TASK_LINE = 'Connect your bank, or choose a check.';
export const APPROVAL_TASK_TITLE = 'Approval';
export const APPROVAL_TASK_LINE = 'Our team gives the page a look. Approval is a process, and we walk it with you.';

export const SHOPPER_PREVIEW_HEADING = "here's how your page looks to shoppers";

/** Flower field already in the Unsplash fallback set. Used when a farm has no profile photo. */
export const FARM_FIELD_STOCK = 'fallback-flowers';

export function farmHeroPhoto(profile?: string | null): string {
  const photo = String(profile || '').trim();
  if (photo && photo !== 'placeholder') return photo;
  return FARM_FIELD_STOCK;
}

export const SETUP_PAY_TITLE = 'How do you want to get paid?';
export const SETUP_PAY_SECURE = 'Secured by Stripe.';
export const LOOKS_RIGHT = 'looks right';
export const MAKE_EDITS = 'no, make edits';
export const SKIP_FOR_NOW = 'skip for now';

/** "Step 3 of 5" is the step the farm is on, not how many are already checked. */
export function setupStepLabel(doneCount: number, total: number, complete: boolean): string {
  const safeTotal = Math.max(1, total);
  const current = complete ? safeTotal : Math.min(safeTotal, Math.max(1, doneCount + 1));
  return `Step ${current} of ${safeTotal}`;
}

/** Next on the tile page only marks the step done. It does not open a sub-screen. */
export function pageGuideNext(stepIds: string[], stepId: string, done: string[]): { done: string[]; stepId: string; leaveTiles: false } {
  const nextDone = done.includes(stepId) ? done.slice() : [...done, stepId];
  const following = stepIds.find((id) => !nextDone.includes(id));
  return { done: nextDone, stepId: following || stepId, leaveTiles: false };
}

/** Done on a setup step checks it off and points at the next unfinished step. */
export function completeFarmStep(state: GuideState, stepId: string, audience: GuideAudience = 'farm'): GuideState {
  const ids = stepsFor(audience).map((step) => step.id);
  if (!ids.includes(stepId)) return state;
  const done = state.done.includes(stepId) ? state.done.slice() : [...state.done, stepId];
  const next = ids.find((id) => !done.includes(id)) || stepId;
  return { dismissed: false, stepId: next, done };
}

export function letterNote(farmName: string): string {
  const name = String(farmName || '').replace(/\s+/g, ' ').trim() || 'there';
  return `Hi ${name}. The Main Course is a Utah farm market. We built this page for you, and it's yours.`;
}

export const OFFICIAL_TRUST = ['Secured by Stripe', 'Utah owned', 'Cancel anytime'] as const;

export type GuideStep = {
  id: string;
  title: string;
  tip: string;
  action: string;
};

export const FARM_STEPS: GuideStep[] = [
  { id: 'profile', title: 'Your profile', tip: 'Your name, your town, and one warm line about the farm.', action: 'Fill in your profile' },
  { id: 'products', title: 'Products and prices', tip: 'Add what you sell and the price you set.', action: 'Add a price' },
  { id: 'photos', title: 'Photos', tip: 'A real photo helps people trust you. A stock photo is fine until you have one.', action: 'Check your photos' },
  { id: 'bank', title: 'Connect your bank', tip: "You'll connect your bank on Stripe's secure page, so we never see your bank details. Rather get a check? That works too.", action: 'Connect my bank' },
  { id: 'approval', title: 'Approval', tip: 'Our team gives the page a look. Approval is a process, and we walk it with you.', action: 'See the approval step' },
];

export const REP_STEPS: GuideStep[] = [
  { id: 'share', title: 'Your share link', tip: 'Send your link. Farms apply. Shoppers hop on the list.', action: 'Copy your link' },
  { id: 'qr', title: 'Your QR code', tip: 'The code is on this page. Save the card if you want to hand it to someone.', action: 'Show your QR' },
  { id: 'farm', title: 'Your first farm', tip: 'One farm who uses your link starts your desk.', action: 'Invite a farm' },
  { id: 'shoppers', title: 'Your first shoppers', tip: 'Shoppers you bring show on the board. No cash for shoppers.', action: 'Invite a shopper' },
];

/** These two are done when the rep does them. The rest follow real account facts. */
export const GUIDE_VISIT_STEPS = ['share', 'qr'] as const;

export type FarmGuideFacts = {
  profile: boolean;
  photos: boolean;
  products: boolean;
  bank: boolean;
  approval: boolean;
};

export type RepGuideFacts = {
  share: boolean;
  qr: boolean;
  farm: boolean;
  shoppers: boolean;
};

export type GuideFacts = FarmGuideFacts | RepGuideFacts;

export type FarmStepPreview = { prefilled: boolean; lines: string[] };

export type FarmDraftPreview = {
  name?: string;
  town?: string;
  story?: string;
  products?: { name: string; unit: string; priceCents: number; photoKey?: string }[];
  photoCount?: number;
  bankConnected?: boolean;
  payByCheck?: boolean;
};

/** Scraped or saved draft info the farmer can confirm. Approval is never treated as prefilled. */
export function farmStepPreview(stepId: string, draft: FarmDraftPreview): FarmStepPreview {
  const name = (draft.name || '').trim();
  const town = (draft.town || '').trim();
  const story = (draft.story || '').replace(/\s+/g, ' ').trim();
  if (stepId === 'profile') {
    const lines = [name, town, story].filter((line) => line.length > 0);
    return { prefilled: name.length > 1 && town.length > 1, lines };
  }
  if (stepId === 'products') {
    const priced = (draft.products || []).filter((product) => product.priceCents > 0 && product.name.trim());
    const lines = priced.slice(0, 5).map((product) => {
      const label = product.name.trim();
      const price = product.priceCents % 100 === 0 ? `$${product.priceCents / 100}` : `$${(product.priceCents / 100).toFixed(2)}`;
      return `${label}, ${price} / ${product.unit}`;
    });
    if (priced.length > 5) lines.push(`and ${priced.length - 5} more`);
    return { prefilled: priced.length > 0, lines };
  }
  if (stepId === 'photos') {
    const count = draft.photoCount ?? (draft.products || []).filter((product) => {
      const photo = (product.photoKey || '').trim();
      return photo.length > 0 && photo !== 'placeholder';
    }).length;
    return { prefilled: count > 0, lines: count > 0 ? [`${count} product photo${count === 1 ? '' : 's'} already on the page`] : [] };
  }
  if (stepId === 'bank') {
    if (draft.payByCheck) return { prefilled: true, lines: ['paid by check'] };
    if (draft.bankConnected) return { prefilled: true, lines: ['bank connected'] };
    return { prefilled: false, lines: [] };
  }
  return { prefilled: false, lines: [] };
}

export function guideResetRequested(...values: unknown[]): boolean {
  return values.some((value) => {
    const raw = Array.isArray(value) ? value[0] : value;
    return raw === '1' || raw === 'true';
  });
}

export function farmGuideFacts(input: {
  name?: string;
  town?: string;
  story?: string;
  photo?: string;
  photoIsLogo?: boolean;
  pricedProducts?: number;
  bankConnected?: boolean;
  payByCheck?: boolean;
  approvalStarted?: boolean;
}): FarmGuideFacts {
  const name = (input.name || '').trim();
  const town = (input.town || '').trim();
  const story = (input.story || '').trim();
  const photo = (input.photo || '').trim();
  return {
    profile: name.length > 1 && town.length > 1 && story.length > 1,
    photos: photo.length > 0 && !input.photoIsLogo,
    products: (input.pricedProducts || 0) > 0,
    bank: !!input.bankConnected || !!input.payByCheck,
    approval: !!input.approvalStarted,
  };
}

export function repGuideFacts(input: { farms?: number; shoppers?: number }): RepGuideFacts {
  return {
    share: false,
    qr: false,
    farm: (input.farms || 0) > 0,
    shoppers: (input.shoppers || 0) > 0,
  };
}

export type GuideState = {
  dismissed: boolean;
  stepId: string;
  done: string[];
};

export function emptyGuideState(audience: GuideAudience): GuideState {
  return { dismissed: false, stepId: stepsFor(audience)[0].id, done: [] };
}

export function guideStorageKey(audience: GuideAudience, accountId: string): string {
  const id = String(accountId || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 80);
  return `mainz.guide.${audience}.${id || 'account'}`;
}

export function readGuideState(raw: string | null | undefined, audience: GuideAudience): GuideState {
  const fallback = emptyGuideState(audience);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<GuideState>;
    const known = new Set(stepsFor(audience).map((step) => step.id));
    const done = Array.isArray(parsed.done) ? parsed.done.map((id) => String(id)).filter((id) => known.has(id)) : [];
    const stepId = known.has(String(parsed.stepId || '')) ? String(parsed.stepId) : fallback.stepId;
    return { dismissed: parsed.dismissed === true, stepId, done };
  } catch {
    return fallback;
  }
}

export function stepsFor(audience: GuideAudience): GuideStep[] {
  return audience === 'farm' ? FARM_STEPS : REP_STEPS;
}

export type GuideViewStep = GuideStep & { done: boolean };

export function guideView(audience: GuideAudience, facts: GuideFacts, state: GuideState): {
  steps: GuideViewStep[];
  current: GuideViewStep;
  doneCount: number;
  total: number;
  complete: boolean;
} {
  const steps = stepsFor(audience).map((step) => {
    const done = !!(facts as Record<string, boolean>)[step.id] || state.done.includes(step.id);
    return { ...step, done };
  });
  const current = steps.find((step) => !step.done) || steps[steps.length - 1];
  const doneCount = steps.filter((step) => step.done).length;
  return { steps, current, doneCount, total: steps.length, complete: doneCount === steps.length };
}

export function markGuideStep(state: GuideState, stepId: string, audience: GuideAudience): GuideState {
  const known = stepsFor(audience).some((step) => step.id === stepId);
  if (!known) return state;
  const done = (GUIDE_VISIT_STEPS as readonly string[]).includes(stepId) && !state.done.includes(stepId)
    ? [...state.done, stepId]
    : state.done;
  return { ...state, dismissed: false, stepId, done };
}

export type GuideFaq = { id: string; q: string; a: string; audiences: GuideAudience[] };

export const GUIDE_FAQS: GuideFaq[] = [
  {
    id: 'keep',
    q: 'How much do I keep?',
    a: 'You keep 100% of your food price. We do not take a fee from the farm. Shoppers pay a 10% service fee and delivery. Your rep\'s 3% comes from our cut, not yours.',
    audiences: ['farm'],
  },
  {
    id: 'monday',
    q: 'When do I get paid?',
    a: 'You are paid every Monday. It usually lands in 1 to 3 days.',
    audiences: ['farm'],
  },
  {
    id: 'check',
    q: 'Can I get a check instead?',
    a: "Rather get a check? Yes. Pick that on the pay step and we'll set it up with you.",
    audiences: ['farm'],
  },
  {
    id: 'rep',
    q: 'How much do reps earn?',
    a: 'Reps earn 3% of the food their farms sell, for as long as those farms sell. It comes from The Main Course service fee, not from the farm. Shoppers do not pay a rep.',
    audiences: ['rep'],
  },
];

export const GUIDE_TEXT_US = '972-510-3326';
export const GUIDE_SMS = 'sms:+19725103326';
export const SETUP_HELP_LABEL = `need help? text support ${GUIDE_TEXT_US}`;
export const GUIDE_FALLBACK = `i don't have that one yet. text the team at ${GUIDE_TEXT_US} and a person will help.`;

export function searchFaqs(audience: GuideAudience, query: string): GuideFaq[] {
  const q = query.trim().toLowerCase();
  const mine = GUIDE_FAQS.filter((item) => item.audiences.includes(audience));
  if (!q) return mine;
  return mine.filter((item) => `${item.q} ${item.a}`.toLowerCase().includes(q));
}

export type GuideQuestion = { audience: GuideAudience; question: string; stepId?: string };
export type GuideReply = { text: string; source: 'canned' | 'ai' };

/** The only answer shape the app and a future model both use. */
export interface GuideAnswerer {
  answer(input: GuideQuestion): Promise<GuideReply>;
}

export function cannedReply(input: GuideQuestion): GuideReply {
  const hits = searchFaqs(input.audience, input.question);
  if (!hits.length) return { text: GUIDE_FALLBACK, source: 'canned' };
  return { text: hits.map((item) => item.a).join(' '), source: 'canned' };
}

export function cannedAnswerer(): GuideAnswerer {
  return { async answer(input) { return cannedReply(input); } };
}

/** Same shape as Cloudflare Workers AI `env.AI.run`. */
export type WorkersAiBinding = {
  run(model: string, input: { messages: { role: 'system' | 'user' | 'assistant'; content: string }[] }): Promise<{ response?: string }>;
};

export const WORKERS_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct';

export function guideMessages(input: GuideQuestion): { role: 'system' | 'user'; content: string }[] {
  const facts = GUIDE_FAQS.filter((item) => item.audiences.includes(input.audience)).map((item) => `${item.q} ${item.a}`).join('\n');
  return [
    {
      role: 'system',
      content: `you help a ${input.audience} set up the main course. lowercase. warm. short. no em dashes. never invent a fee or a date. never share a farm phone number. the only phone you may name is ${GUIDE_TEXT_US}. if the facts do not answer it, tell them to text the team. facts:\n${facts}`,
    },
    { role: 'user', content: String(input.question || '').trim().slice(0, 400) },
  ];
}

/** Ready for a later Worker. The app does not call this. */
export function workersAiAnswerer(ai: WorkersAiBinding, model = WORKERS_AI_MODEL): GuideAnswerer {
  return {
    async answer(input) {
      const result = await ai.run(model, { messages: guideMessages(input) });
      const text = String(result?.response || '').replace(/\u2014/g, ',').trim();
      if (!text) return cannedReply(input);
      return { text: text.slice(0, 600), source: 'ai' };
    },
  };
}

export const HANDOFF_IDS = ['farm_stand', 'self_serve', 'host_drop', 'market_hub', 'home_delivery', 'meetup'] as const;
export type HandoffId = (typeof HANDOFF_IDS)[number];

export type Handoff = {
  farm_stand: { on: boolean; hours: string; address: string; note: string };
  self_serve: { on: boolean; spot: string; note: string };
  host_drop: { on: boolean; site: string; window: string; address: string };
  market_hub: { on: boolean; name: string; hours: string; note: string };
  home_delivery: { on: boolean; day: string; window: string; feeCents: number | null; minimumCents: number | null; cooler: boolean };
  meetup: { on: boolean; window: string };
};

const PILL: Record<HandoffId, string> = {
  farm_stand: 'farm stand',
  self_serve: 'self-serve',
  host_drop: 'porch drop',
  market_hub: 'market',
  home_delivery: 'delivery',
  meetup: 'meet-up',
};

const ON_FARM = new Set<HandoffId>(['farm_stand', 'self_serve']);
const COLD = /\b(milk|eggs?|meat|beef|pork|chicken|cheese|yogurt|butter|cream)\b/i;

export function emptyHandoff(): Handoff {
  return {
    farm_stand: { on: false, hours: '', address: '', note: '' },
    self_serve: { on: false, spot: '', note: '' },
    host_drop: { on: false, site: '', window: '', address: '' },
    market_hub: { on: false, name: '', hours: '', note: '' },
    home_delivery: { on: false, day: '', window: '', feeCents: null, minimumCents: null, cooler: false },
    meetup: { on: false, window: '' },
  };
}

function clip(value: unknown, max: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cents(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0 || n > 20000) return null;
  return n;
}

export function isHandoffId(value: string): value is HandoffId {
  return (HANDOFF_IDS as readonly string[]).includes(value);
}

export function handoffKind(id: HandoffId): 'pickup' | 'delivery' {
  return id === 'home_delivery' ? 'delivery' : 'pickup';
}

export function handoffPill(id: HandoffId): string {
  return PILL[id];
}

export function onFarmMethod(id: HandoffId): boolean {
  return ON_FARM.has(id);
}

/** Old pickup and delivery flags still open the farm stand and home delivery. */
export function legacyHandoff(farm: {
  offers_pickup?: number | boolean;
  offers_delivery?: number | boolean;
  pickup_summary?: string;
  delivery_summary?: string;
  pickup_address?: string;
  pickup_line?: string;
  pickup_spot?: string;
}): Handoff {
  const handoff = emptyHandoff();
  if (Number(farm.offers_pickup) === 1 || farm.offers_pickup === true) {
    handoff.farm_stand = {
      on: true,
      hours: clip(farm.pickup_summary, 80),
      address: clip(farm.pickup_address, 160),
      note: clip(farm.pickup_line || farm.pickup_spot, 160),
    };
  }
  if (Number(farm.offers_delivery) === 1 || farm.offers_delivery === true) {
    handoff.home_delivery = {
      on: true,
      day: '',
      window: clip(farm.delivery_summary, 80),
      feeCents: null,
      minimumCents: null,
      cooler: false,
    };
  }
  return handoff;
}

export function parseHandoff(raw: unknown, legacy: Handoff = emptyHandoff()): Handoff {
  let value: unknown = raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { value = JSON.parse(raw); } catch { value = null; }
  }
  if (!value || typeof value !== 'object') return anyOn(legacy) ? legacy : emptyHandoff();
  const source = value as Record<string, unknown>;
  const next = emptyHandoff();
  const stand = object(source.farm_stand);
  next.farm_stand = { on: on(stand.on), hours: clip(stand.hours, 80), address: clip(stand.address, 160), note: clip(stand.note, 160) };
  const serve = object(source.self_serve);
  next.self_serve = { on: on(serve.on), spot: clip(serve.spot, 120), note: clip(serve.note, 160) };
  const host = object(source.host_drop);
  next.host_drop = { on: on(host.on), site: clip(host.site, 80), window: clip(host.window, 80), address: clip(host.address, 160) };
  const market = object(source.market_hub);
  next.market_hub = { on: on(market.on), name: clip(market.name, 80), hours: clip(market.hours, 80), note: clip(market.note, 160) };
  const home = object(source.home_delivery);
  next.home_delivery = {
    on: on(home.on),
    day: clip(home.day, 40),
    window: clip(home.window, 80),
    feeCents: cents(home.feeCents),
    minimumCents: cents(home.minimumCents),
    cooler: on(home.cooler),
  };
  const meet = object(source.meetup);
  next.meetup = { on: on(meet.on), window: clip(meet.window, 80) };
  return anyOn(next) ? next : legacy;
}

export function anyOn(handoff: Handoff): boolean {
  return HANDOFF_IDS.some((id) => handoff[id].on);
}

export function enabledMethods(handoff: Handoff, restricted = false): HandoffId[] {
  return HANDOFF_IDS.filter((id) => handoff[id].on && (!restricted || onFarmMethod(id)));
}

export function chooseMethod(input: {
  handoff: Handoff;
  asked?: string;
  fulfillment?: string;
  restricted?: boolean;
}): { id: HandoffId } | { error: string } {
  const open = enabledMethods(input.handoff, false);
  if (!open.length) return { error: 'this farm has not set a pickup or drop-off yet.' };
  const asked = input.asked && isHandoffId(input.asked) ? input.asked : '';
  if (input.restricted && asked && !onFarmMethod(asked)) {
    return { error: 'that item is farm pickup only. choose the farm stand.' };
  }
  if (input.restricted && !enabledMethods(input.handoff, true).length) {
    return { error: 'that item is farm pickup only, and this farm has no farm stand yet.' };
  }
  if (asked && open.includes(asked) && (!input.restricted || onFarmMethod(asked))) return { id: asked };
  if (input.restricted) return { id: enabledMethods(input.handoff, true)[0] };
  if (input.fulfillment === 'delivery' && open.includes('home_delivery')) return { id: 'home_delivery' };
  const pickup = open.find((id) => id !== 'home_delivery');
  return { id: pickup || open[0] };
}

export function methodWhen(id: HandoffId, handoff: Handoff, routeLabel = ''): string {
  if (id === 'home_delivery') return (routeLabel || [handoff.home_delivery.day, handoff.home_delivery.window].filter(Boolean).join(' ')).trim();
  if (id === 'farm_stand') return handoff.farm_stand.hours;
  if (id === 'self_serve') return handoff.self_serve.spot;
  if (id === 'host_drop') return [handoff.host_drop.site, handoff.host_drop.window].filter(Boolean).join(' · ');
  if (id === 'market_hub') return [handoff.market_hub.name, handoff.market_hub.hours].filter(Boolean).join(' · ');
  return handoff.meetup.window || "we'll text a time";
}

export function methodInstructions(id: HandoffId, handoff: Handoff, revealAddress = false): string {
  if (id === 'farm_stand') return join([handoff.farm_stand.hours, handoff.farm_stand.address, handoff.farm_stand.note]);
  if (id === 'self_serve') return join([handoff.self_serve.spot, handoff.self_serve.note]);
  if (id === 'host_drop') {
    return join([
      handoff.host_drop.site,
      handoff.host_drop.window,
      revealAddress ? handoff.host_drop.address : (handoff.host_drop.address ? 'the address shows after you order' : ''),
    ]);
  }
  if (id === 'market_hub') return join([handoff.market_hub.name, handoff.market_hub.hours, handoff.market_hub.note]);
  if (id === 'home_delivery') return join([handoff.home_delivery.day, handoff.home_delivery.window]);
  return handoff.meetup.window || "we'll text a time";
}

export function shopperLine(id: HandoffId, when: string): string {
  return `${PILL[id]} ${when}`.replace(/\s+/g, ' ').trim();
}

export function coldItem(name: string): boolean {
  return COLD.test(name);
}

export function coolerNote(id: HandoffId, handoff: Handoff, names: string[]): string {
  if (id !== 'home_delivery' || !handoff.home_delivery.cooler) return '';
  if (!names.some(coldItem)) return '';
  return 'leave a cooler in a shady spot.';
}

export function cutoffLine(raw: string): string {
  const text = clip(raw, 80);
  return text ? `order by ${text}` : '';
}

export function flagsFor(handoff: Handoff): { offersPickup: number; offersDelivery: number } {
  return {
    offersPickup: HANDOFF_IDS.some((id) => id !== 'home_delivery' && handoff[id].on) ? 1 : 0,
    offersDelivery: handoff.home_delivery.on ? 1 : 0,
  };
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function on(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

function join(parts: string[]): string {
  return withoutRepeatedSentences(parts.map((part) => part.trim()).filter(Boolean).join('. ').replace(/\s+/g, ' ').trim());
}

/** Drop a sentence that already appeared, so a note that repeats the address does not say it twice. */
export function withoutRepeatedSentences(line: string): string {
  const trimmed = line.trim();
  const ended = trimmed.endsWith('.');
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const part of trimmed.split(/\.\s+/)) {
    const clean = part.replace(/\.+$/, '').trim();
    const key = clean.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(clean);
  }
  const out = kept.join('. ');
  return ended && out ? `${out}.` : out;
}

import farms87 from '../../../api/samples/87-farms-fulfillment.json';
import barW from '../../../api/samples/bar-w-beef-fulfillment.json';
import hillside from '../../../api/samples/hidden-hillside-honey-fulfillment.json';
import homer from '../../../api/samples/homers-honeybee-fulfillment.json';
import knight from '../../../api/samples/knight-family-honey-fulfillment.json';
import mcarthur from '../../../api/samples/mcarthur-farms-fulfillment.json';
import mosida from '../../../api/samples/mosida-market-fulfillment.json';
import papa from '../../../api/samples/papa-bears-honey-fulfillment.json';
import poorBoy from '../../../api/samples/poor-boy-farms-fulfillment.json';
import utahMeat from '../../../api/samples/utah-natural-meat-fulfillment.json';
import { chooseDemoStops, SAMPLE_MATCHERS } from '../../../api/src/demoStops';
import { applyDemoSpots, buildPickupStop, lookupPickupTime, parseFulfillment, pickupSpotNote, pickupStopKey, pickupStopView, plainTimeCopy, readPickupTimes, type ConfirmedPickup, type PickupOption, type PickupSpotInput, type PickupTimeSave } from '../../../api/src/fulfillment';
import { api } from './api';

/** Preview shares the live database. Confirmations stay on this phone unless this is set to 1. */
export const PICKUP_TIMES_DEMO = process.env.EXPO_PUBLIC_PICKUP_TIMES_LIVE !== '1';

const SAVE_KEY = 'mainz.pickupTimes.v1';
const FLAG_KEY = 'mainz.pickupFlags.v1';
const SPOT_KEY = 'mainz.pickupSpots.v1';

/** 87 Farms listing. Dashboard demoStops=87 and this listing share one spot list. */
export const DEMO_87_LISTING = 'lk_b3f152461550767e5f9c0f5dbf2f6d97';

export type SavedPickupSpot = PickupSpotInput & { id: string };

export type PickupFlag = { name: string; town: string; at: string };

export function pickupFlagLine(flag: PickupFlag): string {
  return [flag.name, flag.town, 'needs time'].filter(Boolean).join(' · ');
}

const SAMPLE_FILES: Record<string, unknown> = {
  '87': farms87,
  'bar-w': barW,
  'hidden-hillside': hillside,
  homer,
  knight,
  mcarthur,
  mosida,
  'papa-bear': papa,
  'poor-boy': poorBoy,
  'utah-natural': utahMeat,
};

const SAMPLES = SAMPLE_MATCHERS.map((item) => ({
  test: item.test,
  stops: parseFulfillment(SAMPLE_FILES[item.id]).options.map(pickupStopView),
}));

export type PickupStopRow = ReturnType<typeof pickupStopView>;

function accountKey(farmName: string, accountId = ''): string {
  return (accountId || farmName).trim().toLowerCase().slice(0, 120);
}

function readAll(): Record<string, PickupTimeSave[]> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') as Record<string, unknown>;
    const next: Record<string, PickupTimeSave[]> = {};
    for (const [key, value] of Object.entries(parsed)) next[key] = readPickupTimes(value);
    return next;
  } catch {
    return {};
  }
}

export function savedPickupTimes(farmName: string, accountId = ''): PickupTimeSave[] {
  const all = readAll();
  const merged = new Map<string, PickupTimeSave>();
  for (const key of [accountKey(farmName, accountId), accountKey(farmName), 'stops']) {
    for (const row of all[key] || []) merged.set(row.key, row);
  }
  return [...merged.values()];
}

export function savePickupTimes(farmName: string, times: PickupTimeSave[], accountId = '', replaceKeys: string[] = []): void {
  if (typeof localStorage === 'undefined') return;
  const all = readAll();
  const next = readPickupTimes(times);
  const drop = new Set(replaceKeys);
  const merged = new Map<string, PickupTimeSave>();
  for (const row of all.stops || []) {
    if (drop.has(row.key) && !next.some((item) => item.key === row.key)) continue;
    merged.set(row.key, row);
  }
  for (const row of next) merged.set(row.key, row);
  all.stops = [...merged.values()];
  all[accountKey(farmName, accountId)] = next;
  all[accountKey(farmName)] = next;
  localStorage.setItem(SAVE_KEY, JSON.stringify(all));
}

/** Demo mode never calls the Worker. Live mode also keeps a phone copy, then posts. */
export async function persistPickupTimes(input: { kind: 'farm' | 'listing'; id: string; farmName: string; times: PickupTimeSave[]; replaceKeys?: string[] }): Promise<void> {
  savePickupTimes(input.farmName, input.times, input.id, input.replaceKeys || []);
  if (PICKUP_TIMES_DEMO || !input.id) return;
  if (input.kind === 'farm') {
    await api('/api/farm/pickup-times', { method: 'POST', headers: { 'x-farm-token': input.id }, body: JSON.stringify({ times: input.times }) });
    return;
  }
  await api(`/api/listings/${input.id}/pickup-times`, { method: 'POST', body: JSON.stringify({ times: input.times }) });
}

export function confirmFor(_farmName: string, option: PickupOption, _accountId = ''): ConfirmedPickup | null {
  return lookupPickupTime(readAll(), option);
}

export function notedPickup(farmName: string, option: PickupOption, accountId = ''): string {
  const base = pickupSpotNote(option, confirmFor(farmName, option, accountId));
  const extra = plainTimeCopy((option as PickupOption & { note?: string }).note || '');
  return [base, extra].filter(Boolean).join(' · ');
}

type SpotBook = { spots: SavedPickupSpot[]; hidden: string[] };

function shares87Demo(farmName: string, accountId: string, forceSample: string): boolean {
  const sample = forceSample.trim().toLowerCase();
  const name = farmName.trim().toLowerCase();
  const id = accountId.trim().toLowerCase();
  return sample === '87' || sample.includes('87') || sample.includes('anderson')
    || id === DEMO_87_LISTING
    || name.includes('87') || name.includes('anderson');
}

function demoSpotAliases(farmName: string, accountId: string, forceSample = ''): string[] {
  const keys: string[] = [];
  if (shares87Demo(farmName, accountId, forceSample)) keys.push(DEMO_87_LISTING);
  if (accountId.trim()) keys.push(accountKey(farmName, accountId));
  if (farmName.trim()) keys.push(accountKey(farmName));
  return [...new Set(keys)];
}

function readSpotBooks(): Record<string, SpotBook> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(SPOT_KEY) || '{}') as Record<string, unknown>;
    const next: Record<string, SpotBook> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const book = readSavedBook(value);
      if (book) next[key] = book;
    }
    return next;
  } catch {
    return {};
  }
}

function readSavedBook(raw: unknown): SpotBook | null {
  const book = raw && typeof raw === 'object' ? raw as { spots?: unknown; hidden?: unknown } : null;
  if (!book || !Array.isArray(book.spots)) return null;
  const spots = book.spots.map((item) => {
    const row = item && typeof item === 'object' ? item as Partial<SavedPickupSpot> : {};
    return {
      id: String(row.id || '').slice(0, 80),
      name: String(row.name || ''),
      city: String(row.city || ''),
      address: String(row.address || ''),
      days: Array.isArray(row.days) ? row.days.map((day) => String(day)) : [],
      start: String(row.start || ''),
      end: String(row.end || ''),
      cutoffDay: String(row.cutoffDay || ''),
      cutoffTime: String(row.cutoffTime || ''),
      note: String(row.note || ''),
      zip: String(row.zip || ''),
      when: String(row.when || ''),
    };
  }).filter((spot) => spot.id && spot.name.trim());
  const hidden = Array.isArray(book.hidden) ? book.hidden.map((id) => String(id)).filter(Boolean) : [];
  return { spots, hidden };
}

export function readSpotBook(farmName = '', accountId = '', forceSample = ''): SpotBook | null {
  const all = readSpotBooks();
  for (const key of demoSpotAliases(farmName, accountId, forceSample)) {
    if (all[key]) return all[key];
  }
  return null;
}

export function hasLocalSpots(farmName = '', accountId = '', forceSample = ''): boolean {
  const book = readSpotBook(farmName, accountId, forceSample);
  return !!book && (book.spots.length > 0 || book.hidden.length > 0);
}

export function withLocalSpots(farmName: string, accountId: string, options: PickupOption[], forceSample = ''): Array<PickupOption & { note?: string }> {
  const book = readSpotBook(farmName, accountId, forceSample);
  if (!book) return options;
  return applyDemoSpots(options, book.spots, book.hidden);
}

/** Demo mode never calls the Worker. Live mode also keeps a phone copy, then posts. */
export async function persistFarmSpots(input: { kind: 'farm' | 'listing'; id: string; farmName: string; spots: SavedPickupSpot[]; hidden?: string[]; forceSample?: string }): Promise<void> {
  const book = { spots: input.spots, hidden: input.hidden || [] };
  if (typeof localStorage !== 'undefined') {
    const all = readSpotBooks();
    for (const key of demoSpotAliases(input.farmName, input.id, input.forceSample || '')) all[key] = book;
    localStorage.setItem(SPOT_KEY, JSON.stringify(all));
  }
  if (PICKUP_TIMES_DEMO || !input.id) return;
  const body = JSON.stringify({
    stops: input.spots.map((spot) => {
      const built = buildPickupStop(spot);
      return { ...built.option, note: built.note };
    }),
    hidden: book.hidden,
  });
  if (input.kind === 'farm') {
    await api('/api/farm/pickup-spots', { method: 'POST', headers: { 'x-farm-token': input.id }, body });
    return;
  }
  await api(`/api/listings/${input.id}/pickup-spots`, { method: 'POST', body });
}

export function demoStops(farmName: string, apiStops?: PickupStopRow[] | null, forceSample = '', matchName = false): { stops: PickupStopRow[]; fromSample: boolean } {
  return chooseDemoStops({
    farmName,
    apiStops,
    forceSample,
    matchName,
    samples: SAMPLES,
    demoMode: PICKUP_TIMES_DEMO,
  });
}

export function stopsFromPills(pills: string[]): PickupStopRow[] {
  return pills.map((pill) => {
    const parts = pill.split(' · ').map((part) => part.trim()).filter(Boolean);
    const when = (parts[0] || '').toLowerCase();
    const town = (parts[1] || '').toLowerCase();
    const dayMatch = when.match(/^(sun|mon|tue|wed|thu|fri|sat)\b/);
    const rest = dayMatch ? when.slice(dayMatch[0].length).trim() : '';
    const time = /\d/.test(rest) ? rest : '';
    const day = dayMatch?.[1] || '';
    const name = town || when || 'pickup';
    return {
      key: pickupStopKey({ name, schedule: day, address: town }),
      name,
      town,
      schedule: day,
      day,
      time,
      cutoff: '',
      windows: time ? [time] : [],
      zip: '',
      address: town,
    };
  }).filter((stop) => stop.name);
}

export function readPickupFlags(): PickupFlag[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(FLAG_KEY) || '[]') as Array<Partial<PickupFlag> & { farm?: string; spot?: string }>;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 40).map((item) => ({
      name: String(item.name || item.farm || '').toLowerCase(),
      town: String(item.town || '').toLowerCase(),
      at: String(item.at || ''),
    })).filter((item) => item.name);
  } catch {
    return [];
  }
}

export function flagUnconfirmedPickup(name: string, town: string): void {
  if (typeof localStorage === 'undefined') return;
  const next = { name: name.toLowerCase(), town: town.toLowerCase(), at: new Date().toISOString() };
  const flags = readPickupFlags().filter((item) => !(item.name === next.name && item.town === next.town));
  flags.unshift(next);
  localStorage.setItem(FLAG_KEY, JSON.stringify(flags.slice(0, 40)));
}

export function optionFromStop(stop: PickupStopRow): PickupOption {
  return {
    name: stop.name,
    address: stop.address || stop.town,
    zip: stop.zip,
    lat: null,
    lng: null,
    schedule: stop.schedule || stop.day,
    windows: stop.windows,
    cutoff: stop.cutoff,
    feeCents: 0,
    minimumCents: null,
  };
}

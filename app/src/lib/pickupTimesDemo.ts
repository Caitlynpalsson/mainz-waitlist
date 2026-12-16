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
import { lookupPickupTime, parseFulfillment, pickupSpotNote, pickupStopKey, pickupStopView, readPickupTimes, type ConfirmedPickup, type PickupOption, type PickupTimeSave } from '../../../api/src/fulfillment';
import { api } from './api';

/** Preview shares the live database. Confirmations stay on this phone unless this is set to 1. */
export const PICKUP_TIMES_DEMO = process.env.EXPO_PUBLIC_PICKUP_TIMES_LIVE !== '1';

const SAVE_KEY = 'mainz.pickupTimes.v1';
const FLAG_KEY = 'mainz.pickupFlags.v1';

export type PickupFlag = { name: string; town: string; at: string };

export function pickupFlagLine(flag: PickupFlag): string {
  return [flag.name, flag.town, 'needs time'].filter(Boolean).join(' · ');
}

const SAMPLES: { test: (name: string) => boolean; raw: unknown }[] = [
  { test: (name) => name.includes('87') || name.includes('anderson'), raw: farms87 },
  { test: (name) => name.includes('bar w') || name.includes('bar-w'), raw: barW },
  { test: (name) => name.includes('hidden hillside'), raw: hillside },
  { test: (name) => name.includes('homer'), raw: homer },
  { test: (name) => name.includes('knight'), raw: knight },
  { test: (name) => name.includes('mcarthur'), raw: mcarthur },
  { test: (name) => name.includes('mosida'), raw: mosida },
  { test: (name) => name.includes('papa bear'), raw: papa },
  { test: (name) => name.includes('poor boy'), raw: poorBoy },
  { test: (name) => name.includes('utah natural'), raw: utahMeat },
];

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
  return pickupSpotNote(option, confirmFor(farmName, option, accountId));
}

export function demoStops(farmName: string, apiStops?: PickupStopRow[] | null, forceSample = ''): { stops: PickupStopRow[]; fromSample: boolean } {
  if (apiStops && apiStops.length) return { stops: apiStops, fromSample: false };
  if (!PICKUP_TIMES_DEMO) return { stops: [], fromSample: false };
  const forced = forceSample.toLowerCase();
  const sample = SAMPLES.find((item) => forced ? item.test(forced) : item.test(farmName.toLowerCase()));
  if (!sample) return { stops: [], fromSample: false };
  return { stops: parseFulfillment(sample.raw).options.map(pickupStopView), fromSample: true };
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

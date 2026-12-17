// A farm's own pickup options. Phone numbers are never kept or shown.
// Nearest-stop ranking uses the bundled Utah ZIP centroids. No outside map service.
import places from '../data/utah-places.json' with { type: 'json' };

type LatLng = { lat: number; lng: number };
const zipRows = (places as { zips: { n: string; lat: number; lng: number }[] }).zips;

export type PickupOption = {
  name: string;
  address: string;
  /** ZIP centroid used to rank the stop. Optional lat/lng overrides it. */
  zip: string;
  lat: number | null;
  lng: number | null;
  schedule: string;
  windows: string[];
  cutoff: string;
  feeCents: number;
  minimumCents: number | null;
};

export type FarmFulfillment = {
  offersDelivery: boolean;
  options: PickupOption[];
};

const PHONE = /\b(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}\b/g;

export function stripPhone(raw: string): string {
  return raw.replace(PHONE, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
}

export function parseFulfillment(raw: unknown): FarmFulfillment {
  if (raw == null || raw === '') return { offersDelivery: false, options: [] };
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { offersDelivery: false, options: [] };
    }
  }
  if (!value || typeof value !== 'object') return { offersDelivery: false, options: [] };
  const record = value as { offersDelivery?: unknown; options?: unknown };
  const options = Array.isArray(record.options) ? record.options.map(readOption).filter((option) => option.name) : [];
  return { offersDelivery: record.offersDelivery === true, options };
}

const DAY = {
  sunday: 'sun',
  monday: 'mon',
  tuesday: 'tue',
  wednesday: 'wed',
  thursday: 'thu',
  friday: 'fri',
  saturday: 'sat',
  sun: 'sun',
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
} as Record<string, string>;

export function pickupDayShort(raw: string): string {
  const text = plainTimeCopy(raw);
  if (!text) return '';
  if (DAY[text]) return DAY[text];
  const first = text.split(' ')[0];
  return DAY[first] || '';
}

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** Cream zip pill. Empty reads "near · add zip"; five digits read "near 84601". */
export function zipPillLabel(zip: string, delivering = false): string {
  const clean = digitsZip(zip);
  if (clean.length === 5) return delivering ? `deliver to ${clean}` : `near ${clean}`;
  return delivering ? 'deliver to · add zip' : 'near · add zip';
}

export function digitsZip(raw: string): string {
  const found = raw.match(/\b(\d{5})\b/);
  if (found) return found[1];
  return raw.replace(/\D/g, '').slice(0, 5);
}

/** The day and window the shopper will actually get. A delivery label that is not a route day uses the route day. */
export function shownWhen(input: {
  fulfillment: string;
  windowLabel?: string;
  routeSlots?: { label: string }[];
}): string {
  const mode = input.fulfillment === 'delivery' ? 'delivery' : 'pickup';
  const slots = input.routeSlots || [];
  let label = String(input.windowLabel || '').trim();
  if (mode === 'delivery' && slots.length) {
    const match = slots.find((slot) => slot.label === label);
    label = match ? match.label : slots[0].label;
  }
  return plainTimeCopy(`${mode} ${label}`);
}

export function pickupChoiceLabel(option: PickupOption): string {
  const when = option.windows.length ? option.windows.join(', ') : option.schedule;
  return [option.name, when].filter(Boolean).join(' · ').toLowerCase();
}

const DAY_WORD: Record<string, string> = {
  sun: 'sun', sunday: 'sun',
  mon: 'mon', monday: 'mon',
  tue: 'tue', tues: 'tue', tuesday: 'tue',
  wed: 'wed', wednesday: 'wed',
  thu: 'thu', thur: 'thu', thurs: 'thu', thursday: 'thu',
  fri: 'fri', friday: 'fri',
  sat: 'sat', saturday: 'sat',
};

const DAY_TOKEN = 'sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|tues|wed(?:nesday)?|thu(?:rs(?:day)?)?|thur|thurs|fri(?:day)?|sat(?:urday)?';

/** Weekdays named in a schedule, including lists, "and", slashes, and ranges like Mon-Fri. */
export function daysInSchedule(schedule: string): string[] {
  const text = schedule.toLowerCase();
  const found = new Set<string>();
  const range = new RegExp(`\\b(${DAY_TOKEN})\\s*[-–—]\\s*(${DAY_TOKEN})\\b`, 'g');
  for (const match of text.matchAll(range)) {
    const start = DAY_WORD[match[1]] || '';
    const end = DAY_WORD[match[2]] || '';
    const from = DAY_ORDER.indexOf(start);
    const to = DAY_ORDER.indexOf(end);
    if (from < 0 || to < 0) continue;
    if (from <= to) {
      for (let i = from; i <= to; i += 1) found.add(DAY_ORDER[i]);
    } else {
      for (let i = from; i < DAY_ORDER.length; i += 1) found.add(DAY_ORDER[i]);
      for (let i = 0; i <= to; i += 1) found.add(DAY_ORDER[i]);
    }
  }
  const single = new RegExp(`\\b(${DAY_TOKEN})\\b`, 'g');
  for (const match of text.matchAll(single)) {
    const day = DAY_WORD[match[1]];
    if (day) found.add(day);
  }
  return DAY_ORDER.filter((day) => found.has(day));
}

/** Days for the farm-page pill, like "wed, sun". "by appointment" when no weekday is published. */
export function pickupDayLabel(options: PickupOption[]): string {
  if (!options.length) return '';
  const found = new Set<string>();
  let appointment = false;
  for (const option of options) {
    const days = daysInSchedule(option.schedule);
    for (const day of days) found.add(day);
    if (!days.length && option.schedule.toLowerCase().includes('appointment')) appointment = true;
  }
  const days = DAY_ORDER.filter((day) => found.has(day));
  if (days.length > 4) return 'most days';
  if (days.length) return days.join(', ');
  return appointment ? 'by appointment' : '';
}

export function shortTown(address: string): string {
  return townFromAddress(address).toLowerCase().replace(/ city$/, '');
}

const CADENCE = ['1st of the month', '15th of the month', 'last day of the month', 'every other week'];

/** Shopper-facing day phrase. Plain weekdays stay short. "every wed" and monthly phrases stay whole. */
export function schedulePhrase(schedule: string): string {
  const text = plainTimeCopy(schedule);
  if (!text) return '';
  const cadence = CADENCE.find((phrase) => text === phrase || text.includes(phrase));
  if (cadence) return cadence;
  if (text.startsWith('every ')) {
    const days = daysInSchedule(text);
    if (days.length) return days.map((day) => `every ${day}`).join(', ');
    return text;
  }
  return pickupDayShort(text);
}

/** Checkout pill, like "wed 3:30-5:30 pm · riverton". */
export function pickupSpotPill(option: PickupOption): string {
  const schedule = option.schedule.toLowerCase();
  const day = schedulePhrase(schedule);
  const time = plainTimeCopy(option.windows[0] || '');
  const when = [day, time].filter(Boolean).join(' ') || (schedule.includes('appointment') ? 'by appointment' : schedule);
  const town = shortTown(option.address);
  return [when, town].filter(Boolean).join(' · ');
}

/** When nearby pills would read the same, add the short spot name. Unique pills stay short. */
export function checkoutPillLabels(options: PickupOption[]): string[] {
  const base = options.map((option) => pickupSpotPill(option));
  const counts = new Map<string, number>();
  for (const label of base) counts.set(label, (counts.get(label) || 0) + 1);
  return options.map((option, index) => {
    const label = base[index];
    if ((counts.get(label) || 0) < 2) return label;
    const name = option.name.toLowerCase().replace(/^the /, '');
    return `${label} · ${name}`;
  });
}

const MISSING_HOURS = 'time confirmed by text';

/** Visible copy: lowercase, ascii hyphen, no en or em dash. */
export function plainTimeCopy(raw: string): string {
  return String(raw || '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/(\d)(am|pm)\b/g, '$1 $2');
}

/** Clock time on file for one stop. Windows first, then a schedule that already states a time. Empty when neither does. */
export function pickupHoursText(option: PickupOption): string {
  const windows = option.windows.map((window) => plainTimeCopy(window)).filter(Boolean);
  if (windows.length) return windows.join(', ');
  const schedule = plainTimeCopy(option.schedule);
  if (/\d{1,2}(?::\d{2})?/.test(schedule) && /am|pm|-/.test(schedule)) return schedule;
  return '';
}

export type ConfirmedPickup = { day?: string; time?: string; confirmed?: boolean };

/** Town, day and hours, then the cutoff. A farm-confirmed time wins. Otherwise known windows. Otherwise "time confirmed by text". */
export function pickupSpotNote(option: PickupOption, saved?: ConfirmedPickup | null): string {
  const cutoffRaw = plainTimeCopy(option.cutoff);
  const cutoff = !cutoffRaw ? '' : cutoffRaw.startsWith('order by') ? cutoffRaw : `order by ${cutoffRaw}`;
  const town = shortTown(option.address);
  const confirmedTime = saved?.confirmed ? plainTimeCopy(saved.time || '') : '';
  const when = confirmedTime
    ? [schedulePhrase(saved?.day || '') || pickupDayShort(saved?.day || ''), confirmedTime].filter(Boolean).join(' ')
    : (() => {
      const hours = pickupHoursText(option);
      if (!hours) return MISSING_HOURS;
      return [schedulePhrase(option.schedule), hours].filter(Boolean).join(' ');
    })();
  return [town, when, cutoff].filter(Boolean).join(' · ');
}

/** One line for the selected stop. Same text as the bag note. */
export function pickupCardLine(option: PickupOption): string {
  return pickupSpotNote(option);
}

const SALT_LAKE_VALLEY = new Set([
  'west valley', 'salt lake', 'west jordan', 'riverton', 'taylorsville', 'murray', 'sandy',
  'draper', 'south jordan', 'holladay', 'kearns', 'magna', 'midvale', 'cottonwood heights',
  'south salt lake', 'millcreek', 'woods cross', 'bountiful', 'north salt lake', 'centerville',
  'herriman', 'bluffdale',
]);

/** One quiet line for the farm page. Empty when the farm has no pickup options. */
export function pickupTownLine(options: PickupOption[], override = ''): string {
  if (!options.length) return '';
  const custom = override.trim().toLowerCase();
  if (custom) return custom;
  const places: string[] = [];
  for (const option of options) {
    const town = townFromAddress(option.address).toLowerCase().replace(/ city$/, '');
    if (!town) continue;
    const place = SALT_LAKE_VALLEY.has(town) ? 'the salt lake valley' : town;
    if (!places.includes(place)) places.push(place);
  }
  if (!places.length) return '';
  if (places.length === 1) return `pickup in ${places[0]}`;
  if (places.length === 2) return `pickup in ${places[0]} and ${places[1]}`;
  return `pickup in ${places.slice(0, -1).join(', ')}, and ${places[places.length - 1]}`;
}

/** Nearest first. Same distance keeps the original order. Stops with no zip stay at the end so a new spot is still listed. */
export function orderPickupOptions(options: PickupOption[], shopperZip: string): PickupOption[] {
  const shopper = zipPoint(digitsZip(shopperZip));
  if (!shopper) return options.slice();
  const ranked = options
    .map((option, index) => {
      const point = optionPoint(option);
      return { option, index, miles: point ? haversineMiles(shopper, point) : Number.POSITIVE_INFINITY };
    })
    .filter((row) => row.miles < Number.POSITIVE_INFINITY)
    .sort((a, b) => a.miles - b.miles || a.index - b.index)
    .map((row) => row.option);
  const placed = new Set(ranked);
  return [...ranked, ...options.filter((option) => !placed.has(option))];
}

/** The nearest stop, plus one quieter alternative. Not the full list. */
export function nearestPickupChoices(options: PickupOption[], shopperZip: string, limit = 2): PickupOption[] {
  return orderPickupOptions(options, shopperZip).slice(0, Math.max(0, limit));
}

export const PICKUP_COMING_SOON = 'pickup details coming soon';

/** Nearest stop is the card. `others` is only the next two, so at most three stops are visible. */
export function checkoutSpots(options: PickupOption[], shopperZip: string): {
  nearest: PickupOption | null;
  alternative: PickupOption | null;
  others: PickupOption[];
  visible: PickupOption[];
} {
  const ordered = orderPickupOptions(options, shopperZip);
  const placed = ordered.filter((option) => optionPoint(option));
  const unplaced = ordered.filter((option) => !optionPoint(option));
  const visible = [...placed.slice(0, 3), ...unplaced];
  return {
    nearest: visible[0] || null,
    alternative: visible[1] || null,
    others: visible.slice(1),
    visible,
  };
}

/** Pickup with no stops cannot continue. Delivery can, once a route covers the zip and a street is entered. */
export function canContinueWhere(input: { hasPickupOptions: boolean; delivering: boolean; streetReady: boolean; spotChosen: boolean }): boolean {
  if (input.delivering) return input.streetReady;
  if (!input.hasPickupOptions) return false;
  return input.spotChosen;
}

export function defaultFulfillment(hasPickupOptions: boolean, offersDelivery: boolean): 'pickup' | 'delivery' {
  if (hasPickupOptions) return 'pickup';
  return offersDelivery ? 'delivery' : 'pickup';
}

/** The delivery fee is shown only after the shopper has chosen delivery and a route covers the zip. */
export function showDeliveryFee(fulfillment: 'pickup' | 'delivery', routeMatched: boolean): boolean {
  return fulfillment === 'delivery' && routeMatched;
}

export function townFromAddress(address: string): string {
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 2];
  if (parts.length === 2) return parts[1].replace(/\b[A-Za-z]{2}\b/, '').replace(/\d{5}(?:-\d{4})?/, '').trim();
  return '';
}

/** What checkout shows for one pickup stop: name, day, windows, town, cutoff. */
export function describePickupChoice(option: PickupOption): { label: string; lines: string[] } {
  const when = [option.schedule, option.windows.join(' and '), townFromAddress(option.address)].filter(Boolean).join(' · ');
  const lines = [option.name.toLowerCase()];
  if (when) lines.push(when.toLowerCase());
  if (option.cutoff) lines.push(option.cutoff.toLowerCase());
  return { label: pickupChoiceLabel(option), lines };
}

/**
 * Address and the delivery fee belong to delivery.
 * Delivery itself is offered only after a route covers the zip.
 */
export function checkoutVisibility(input: { fulfillment: 'pickup' | 'delivery'; routeMatched: boolean; zipEntered: boolean }) {
  const delivering = showDeliveryFee(input.fulfillment, input.routeMatched);
  return {
    showZip: true,
    showToggle: input.routeMatched,
    showStreet: delivering,
    showDeliveryFee: delivering,
    showPickupCard: input.fulfillment === 'pickup' && input.zipEntered,
    offerDelivery: input.routeMatched,
  };
}

export function shownCheckoutTotals<T extends { deliveryFeeCents: number; totalCents: number }>(money: T, showDeliveryFee: boolean): T {
  if (showDeliveryFee) return money;
  return { ...money, deliveryFeeCents: 0, totalCents: money.totalCents - money.deliveryFeeCents };
}

export function renderPickupOption(option: PickupOption): string[] {
  const lines = [option.name];
  if (option.address) lines.push(option.address);
  if (option.schedule) lines.push(option.schedule);
  if (option.windows.length) lines.push(option.windows.join(', '));
  if (option.cutoff) lines.push(option.cutoff);
  lines.push(option.feeCents > 0 ? `$${(option.feeCents / 100).toFixed(2)}` : 'free');
  if (option.minimumCents && option.minimumCents > 0) lines.push(`minimum $${(option.minimumCents / 100).toFixed(2)}`);
  return lines.map((line) => line.toLowerCase());
}

/** Delivery is offered only when a route covers the shopper's zip. */
export function deliveryOffered(routeMatched: boolean): boolean {
  return routeMatched === true;
}

export function checkoutChoices(options: PickupOption[], routeMatched: boolean): { pickup: string[]; delivery: boolean } {
  return {
    pickup: options.map(pickupChoiceLabel),
    delivery: deliveryOffered(routeMatched),
  };
}

function readOption(raw: unknown): PickupOption {
  const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const windows = Array.isArray(item.windows) ? item.windows.map((window) => stripPhone(String(window))).filter(Boolean) : [];
  const fee = Number(item.feeCents);
  const minimum = item.minimumCents == null || item.minimumCents === '' ? null : Number(item.minimumCents);
  const address = stripPhone(String(item.address ?? ''));
  const lat = finiteCoord(item.lat);
  const lng = finiteCoord(item.lng);
  return {
    name: stripPhone(String(item.name ?? '')),
    address,
    zip: digitsZip(String(item.zip ?? '')) || digitsZip(address),
    lat,
    lng,
    schedule: stripPhone(String(item.schedule ?? '')),
    windows,
    cutoff: stripPhone(String(item.cutoff ?? '')),
    feeCents: Number.isFinite(fee) && fee > 0 ? Math.round(fee) : 0,
    minimumCents: minimum != null && Number.isFinite(minimum) && minimum > 0 ? Math.round(minimum) : null,
  };
}

function finiteCoord(value: unknown): number | null {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function zipPoint(zip: string): LatLng | null {
  if (!/^\d{5}$/.test(zip)) return null;
  const row = zipRows.find((item) => item.n === zip);
  return row ? { lat: row.lat, lng: row.lng } : null;
}

function haversineMiles(a: LatLng, b: LatLng): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 3958.7613 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function optionPoint(option: PickupOption): LatLng | null {
  if (option.lat != null && option.lng != null && (option.lat !== 0 || option.lng !== 0)) {
    return { lat: option.lat, lng: option.lng };
  }
  return zipPoint(option.zip || digitsZip(option.address));
}

export type PickupTimeSave = {
  key: string;
  day: string;
  time: string;
  confirmed: boolean;
};

export function pickupStopKey(option: { name: string; schedule: string; zip?: string; address?: string }): string {
  return [option.name, option.schedule, option.zip || option.address || '']
    .join('|')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 180);
}

export function prefillPickupTime(option: PickupOption): { day: string; time: string } {
  const day = pickupDayShort(option.schedule);
  const hours = pickupHoursText(option);
  if (!option.windows.length && hours) return { day: '', time: hours };
  const time = option.windows.map((window) => plainTimeCopy(window)).filter(Boolean).join(', ');
  return { day, time };
}

export function readPickupTimes(raw: unknown): PickupTimeSave[] {
  let value: unknown = raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { value = JSON.parse(raw); } catch { value = []; }
  }
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    return {
      key: String(row.key || '').slice(0, 180),
      day: plainTimeCopy(String(row.day || '')).slice(0, 40),
      time: plainTimeCopy(String(row.time || '')).slice(0, 80),
      confirmed: row.confirmed === true,
    };
  }).filter((row) => row.key);
}

export function findPickupTime(saved: PickupTimeSave[], option: PickupOption): PickupTimeSave | null {
  const key = pickupStopKey(option);
  return saved.find((row) => row.key === key) || null;
}

/** One stop id matches across setup, the dashboard, and every bag, even if each screen stored it under a different farm name. */
export function lookupPickupTime(stores: Record<string, PickupTimeSave[]>, option: PickupOption): PickupTimeSave | null {
  const key = pickupStopKey(option);
  for (const list of Object.values(stores)) {
    const hit = list.find((row) => row.key === key);
    if (hit) return hit;
  }
  return null;
}

/** An order needs the team to ask the farm when that stop has no confirmed clock time. */
export function orderNeedsPickupTime(options: PickupOption[], windowLabel: string, saved: PickupTimeSave[]): boolean {
  const label = windowLabel.trim();
  if (!options.length || !label) return false;
  const option = options.find((item) => pickupChoiceLabel(item) === label);
  if (!option) return false;
  const row = findPickupTime(saved, option);
  return !(row?.confirmed && plainTimeCopy(row.time));
}

/** What the add-a-spot form collects. It becomes one fulfillment stop. */
export type PickupSpotInput = {
  name: string;
  city: string;
  address: string;
  days: string[];
  start: string;
  end: string;
  cutoffDay: string;
  cutoffTime: string;
  note: string;
  /** Kept when a stop already has one. A city can fill it in when this is blank. */
  zip?: string;
  /** Monthly or repeating phrase, used instead of weekdays. */
  when?: string;
};

export type BuiltPickupStop = {
  option: PickupOption;
  note: string;
};

export function emptyPickupSpot(): PickupSpotInput {
  return { name: '', city: '', address: '', days: [], start: '', end: '', cutoffDay: '', cutoffTime: '', note: '', zip: '', when: '' };
}

/** One fulfillment stop: name, address with city, weekday schedule, one window, cutoff, optional shopper note. */
export function buildPickupStop(input: PickupSpotInput): BuiltPickupStop {
  const name = plainTimeCopy(input.name);
  const city = plainTimeCopy(input.city);
  const street = plainTimeCopy(input.address);
  const address = [street, city].filter(Boolean).join(', ');
  const zip = digitsZip(input.zip || '') || digitsZip(street) || digitsZip(address) || zipForCity(city);
  const days: string[] = [];
  for (const raw of input.days) {
    const day = daysInSchedule(raw)[0];
    if (day && !days.includes(day)) days.push(day);
  }
  const start = plainTimeCopy(input.start);
  const end = plainTimeCopy(input.end);
  const window = end ? [start, end].filter(Boolean).join('-') : start;
  const when = plainTimeCopy(input.when || '');
  const schedule = when || days.map((day) => `every ${day}`).join(', ');
  const cutoffDay = daysInSchedule(input.cutoffDay)[0] || '';
  const cutoffTime = plainTimeCopy(input.cutoffTime);
  const cutoffCore = [cutoffDay, cutoffTime].filter(Boolean).join(' ');
  const cutoff = cutoffCore ? (cutoffCore.startsWith('order by') ? cutoffCore : `order by ${cutoffCore}`) : '';
  return {
    option: {
      name,
      address,
      zip,
      lat: null,
      lng: null,
      schedule,
      windows: window ? [window] : [],
      cutoff,
      feeCents: 0,
      minimumCents: null,
    },
    note: plainTimeCopy(input.note),
  };
}

/** Fill the form from a stop already on the list. */
export function inputFromOption(option: PickupOption, note = ''): PickupSpotInput {
  const parts = option.address.split(',').map((part) => part.trim()).filter(Boolean);
  let street = option.address;
  if (parts.length >= 3) street = parts.slice(0, -2).join(', ');
  else if (parts.length === 2) street = parts[0];
  const windowText = option.windows.length > 1 ? option.windows.join(', ') : (option.windows[0] || '');
  const split = splitWindow(windowText);
  const cutoff = plainTimeCopy(option.cutoff).replace(/^order by\s+/, '');
  const cutoffDay = daysInSchedule(cutoff)[0] || '';
  const cutoffTime = cutoffDay ? cutoff.replace(new RegExp(`\\b${cutoffDay}\\b`), '').replace(/\s+/g, ' ').trim() : cutoff;
  const schedule = plainTimeCopy(option.schedule);
  const when = CADENCE.find((phrase) => schedule === phrase || schedule.includes(phrase)) || '';
  return {
    name: plainTimeCopy(option.name),
    city: shortTown(option.address),
    address: plainTimeCopy(street),
    days: when ? [] : daysInSchedule(option.schedule),
    start: split.start,
    end: split.end,
    cutoffDay,
    cutoffTime,
    note: plainTimeCopy(note),
    zip: option.zip || digitsZip(option.address),
    when,
  };
}

/** Shopper list: keep every existing stop and its zip, then apply edits, removals, and new spots. */
export function applyDemoSpots(
  existing: PickupOption[],
  spots: Array<PickupSpotInput & { id: string }>,
  hidden: string[] = [],
): Array<PickupOption & { note?: string; id: string }> {
  const gone = new Set(hidden);
  const savedById = new Map(spots.map((spot) => [spot.id, spot]));
  const used = new Set<string>();
  const kept = existing.filter((option) => !gone.has(pickupStopKey(option))).map((option) => {
    const key = pickupStopKey(option);
    const saved = savedById.get(key);
    if (!saved) return { ...option, id: key };
    used.add(saved.id);
    const built = buildPickupStop({ ...saved, zip: saved.zip || option.zip });
    return {
      ...built.option,
      zip: built.option.zip || option.zip,
      lat: option.lat,
      lng: option.lng,
      note: built.note,
      id: key,
    };
  });
  const added = spots.filter((spot) => !used.has(spot.id) && !gone.has(spot.id)).map((spot) => {
    const built = buildPickupStop(spot);
    return { ...built.option, note: built.note, id: spot.id };
  });
  return [...kept, ...added];
}

function zipForCity(city: string): string {
  const query = city.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim().replace(/ city$/, '');
  if (!query) return '';
  const towns = (places as { towns?: { n: string; lat: number; lng: number }[] }).towns || [];
  const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim().replace(/ city$/, '');
  const town = towns.find((row) => norm(row.n) === query) || towns.find((row) => norm(row.n).startsWith(query));
  if (!town) return '';
  let best = '';
  let bestMiles = Number.POSITIVE_INFINITY;
  for (const zip of zipRows) {
    const miles = haversineMiles(town, zip);
    if (miles < bestMiles) {
      best = zip.n;
      bestMiles = miles;
    }
  }
  return best;
}

function splitWindow(raw: string): { start: string; end: string } {
  const text = plainTimeCopy(raw);
  if (!text || text.includes(',')) return { start: text, end: '' };
  const at = text.search(/-(?=\d)/);
  if (at < 0) return { start: text, end: '' };
  return { start: text.slice(0, at).trim(), end: text.slice(at + 1).trim() };
}

export function pickupStopView(option: PickupOption) {
  const prefill = prefillPickupTime(option);
  return {
    key: pickupStopKey(option),
    name: option.name,
    town: shortTown(option.address),
    schedule: option.schedule,
    day: prefill.day,
    time: prefill.time,
    cutoff: option.cutoff,
    windows: option.windows,
    zip: option.zip,
    address: option.address,
  };
}

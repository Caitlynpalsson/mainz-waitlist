/** Requests for food a shopper cannot find, rolled up for farms nearby. */

export function digitsZip(raw: string): string {
  const found = raw.match(/\b(\d{5})\b/);
  if (found) return found[1];
  return raw.replace(/\D/g, '').slice(0, 5);
}

export function sampleFarmKey(farm: { slug?: string; name?: string }): '87' | 'east-bench' | '' {
  const hay = `${farm.slug || ''} ${farm.name || ''}`.toLowerCase();
  if (hay.includes('87')) return '87';
  if (hay.includes('east bench') || hay.includes('east-bench')) return 'east-bench';
  return '';
}

export function farmKeyOf(farm: { slug?: string; name?: string }): string {
  return sampleFarmKey(farm) || (farm.slug || farm.name || 'farm').trim().toLowerCase();
}

export function sampleRequests(): FoodRequest[] {
  const createdAt = '2026-12-01T00:00:00Z';
  const rows: FoodRequest[] = [];
  for (let i = 0; i < 14; i += 1) {
    rows.push({
      id: i + 1,
      food: 'duck eggs',
      amount: 'a dozen',
      cadence: 'every week',
      area: 'provo',
      zip: '84601',
      email: `duck${i + 1}@example.com`,
      wouldSubscribe: i < 9,
      status: 'open',
      createdAt,
    });
  }
  rows.push({
    id: 15,
    food: 'raw honey',
    amount: 'a pint',
    cadence: 'every 2 weeks',
    area: 'santaquin',
    zip: '84655',
    email: 'honey.sample@example.com',
    wouldSubscribe: true,
    status: 'open',
    createdAt,
  });
  rows.push({
    id: 16,
    food: 'peaches',
    amount: '5 lb',
    cadence: 'when they are ripe',
    area: 'santaquin',
    zip: '84655',
    email: 'peach.sample@example.com',
    wouldSubscribe: false,
    status: 'open',
    createdAt,
  });
  return rows;
}

export type FoodRequest = {
  id: number;
  food: string;
  amount: string;
  cadence: string;
  area: string;
  zip: string;
  email: string;
  wouldSubscribe: boolean;
  status: 'open' | 'offered';
  createdAt: string;
};

export type Demand = {
  food: string;
  area: string;
  zip: string;
  people: number;
  wouldSubscribe: number;
  amount: string;
  cadence: string;
};

export function normalizeFood(food: string): string {
  return food.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function foodsMatch(offerItem: string, requestFood: string): boolean {
  const offer = normalizeFood(offerItem);
  const ask = normalizeFood(requestFood);
  return !!offer && offer === ask;
}

export function demandLine(row: Pick<Demand, 'people' | 'area' | 'food' | 'wouldSubscribe'>): string {
  const people = row.people === 1 ? '1 person' : `${row.people} people`;
  const verb = row.people === 1 ? 'wants' : 'want';
  const subscribe = row.wouldSubscribe === 1 ? '1 would subscribe' : `${row.wouldSubscribe} would subscribe`;
  return `${people} near ${row.area} ${verb} ${row.food}, ${subscribe}`;
}

export function validateFoodRequest(input: Record<string, unknown>): { ok: true; value: Omit<FoodRequest, 'id' | 'status' | 'createdAt'> } | { ok: false; error: string } {
  const food = normalizeFood(String(input.food ?? '').replace(/\s+/g, ' ').trim()).slice(0, 80);
  const amount = String(input.amount ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const cadence = String(input.cadence ?? input.howOften ?? '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80);
  const area = String(input.area ?? '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80);
  const zip = digitsZip(String(input.zip ?? input.area ?? ''));
  const email = String(input.email ?? '').trim().toLowerCase();
  const would = input.wouldSubscribe === true || input.wouldSubscribe === 'true' || input.wouldSubscribe === 1 || input.wouldSubscribe === '1';
  if (!food) return { ok: false, error: 'tell us the food.' };
  if (!amount) return { ok: false, error: 'tell us how much.' };
  if (!cadence) return { ok: false, error: 'tell us how often.' };
  if (!area && zip.length !== 5) return { ok: false, error: 'add a pickup area or zip.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'add an email.' };
  return { ok: true, value: { food, amount, cadence, area: area || zip, zip, email, wouldSubscribe: would } };
}

export function aggregateDemand(rows: FoodRequest[]): Demand[] {
  const map = new Map<string, Demand>();
  for (const row of rows) {
    if (row.status !== 'open') continue;
    const food = normalizeFood(row.food);
    const area = (row.area || row.zip || 'nearby').toLowerCase();
    const key = `${food}|${area}`;
    const current = map.get(key) || {
      food,
      area,
      zip: row.zip,
      people: 0,
      wouldSubscribe: 0,
      amount: row.amount,
      cadence: row.cadence,
    };
    current.people += 1;
    if (row.wouldSubscribe) current.wouldSubscribe += 1;
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => b.people - a.people || a.food.localeCompare(b.food));
}

export function requestNearFarm(row: Pick<FoodRequest, 'zip' | 'area'>, farm: { city?: string; zip?: string }): boolean {
  const farmZip = digitsZip(farm.zip || '');
  const askZip = digitsZip(row.zip || '');
  if (askZip.length === 5 && farmZip.length === 5 && askZip.slice(0, 3) === farmZip.slice(0, 3)) return true;
  const area = row.area.toLowerCase();
  const city = (farm.city || '').toLowerCase();
  if (area && city && (area.includes(city) || city.includes(area))) return true;
  return false;
}

export function demandForFarm(farm: { slug?: string; name?: string; city?: string; zip?: string }, rows: FoodRequest[]): Demand[] {
  const key = sampleFarmKey(farm);
  const filtered = rows.filter((row) => {
    if (row.status !== 'open') return false;
    if (key === '87') return row.zip.startsWith('846') || /provo|salt lake|utah county/.test(row.area.toLowerCase());
    if (key === 'east-bench') return row.zip.startsWith('846') || /santaquin|spanish fork|provo|payson/.test(row.area.toLowerCase());
    return requestNearFarm(row, farm);
  });
  return aggregateDemand(filtered);
}

export function offerPrefill(demand: Demand): { item: string; description: string; unit: string; cadence: 'weekly'; spotCap: number } {
  return {
    item: demand.food,
    description: `${demand.wouldSubscribe} people near ${demand.area} said they would subscribe.`,
    unit: /egg/.test(demand.food) ? 'dozen' : /honey/.test(demand.food) ? 'pint' : 'each',
    cadence: 'weekly',
    spotCap: Math.min(100, Math.max(demand.wouldSubscribe, 1)),
  };
}

export function matchingOpenRequests(rows: FoodRequest[], item: string): FoodRequest[] {
  return rows.filter((row) => row.status === 'open' && foodsMatch(item, row.food));
}

export function farmDemandKey(farm: { slug?: string; name?: string }): string {
  return farmKeyOf(farm);
}

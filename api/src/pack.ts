const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export type PackBag = {
  id: number;
  shopper: string;
  fulfillment: string;
  windowLabel: string;
  packed: boolean;
  items: string;
  createdAt: string;
};

export type PackDay = {
  label: string;
  bags: number;
  packed: number;
  orders: { id: number; shopper: string; fulfillment: string; packed: boolean; items: string }[];
};

export function packItemLine(items: { qty: number; name: string }[]): string {
  return items
    .filter((item) => item.qty > 0 && item.name.trim())
    .map((item) => `${item.qty}x ${item.name.trim().toLowerCase()}`)
    .join(', ');
}

/** A dated window stays on the list through the day after it, and a january date booked in december counts as next year. */
export function packWindowUpcoming(label: string, now = new Date()): boolean {
  const match = label.toLowerCase().match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})\b/);
  if (!match) return true;
  const month = MONTHS.indexOf(match[1]);
  const day = Number(match[2]);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let when = Date.UTC(now.getUTCFullYear(), month, day);
  if (when < today - 30 * 86400000) when = Date.UTC(now.getUTCFullYear() + 1, month, day);
  return when >= today - 86400000;
}

export function includePackBag(bag: { windowLabel: string; createdAt: string }, now = new Date()): boolean {
  if (packWindowUpcoming(bag.windowLabel, now)) return true;
  const created = new Date(bag.createdAt.includes('T') ? bag.createdAt : `${bag.createdAt.replace(' ', 'T')}Z`);
  if (Number.isNaN(created.getTime())) return false;
  return now.getTime() - created.getTime() < 21 * 86400000;
}

export function groupPackDays(bags: PackBag[], now = new Date()): PackDay[] {
  const order: string[] = [];
  const map = new Map<string, PackBag[]>();
  for (const bag of bags) {
    if (!includePackBag(bag, now)) continue;
    const label = (bag.windowLabel || bag.fulfillment || 'upcoming').trim().toLowerCase();
    if (!map.has(label)) {
      map.set(label, []);
      order.push(label);
    }
    map.get(label)!.push(bag);
  }
  return order.map((label) => {
    const rows = map.get(label)!.slice().sort((a, b) => a.fulfillment.localeCompare(b.fulfillment) || a.id - b.id);
    const packed = rows.filter((row) => row.packed).length;
    return {
      label,
      bags: rows.length,
      packed,
      orders: rows.map((row) => ({
        id: row.id,
        shopper: row.shopper,
        fulfillment: row.fulfillment,
        packed: row.packed,
        items: row.items,
      })),
    };
  });
}

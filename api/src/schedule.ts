const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export type ParsedCutoff = { weekday: string; time: string } | { text: string };

/** "6pm", "6:00 pm", and "6 pm" all become "6 pm". Unparsed text is kept. */
export function normalizeTime(raw: string): string {
  const match = raw.toLowerCase().replace(/\./g, '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/);
  if (!match) return raw.replace(/\s+/g, ' ').trim();
  const hour = String(Number(match[1]));
  const minutes = match[2] && match[2] !== '00' ? `:${match[2]}` : '';
  return `${hour}${minutes} ${match[3]}`;
}

/** Reads "sun 6 pm", "order by wed 6pm", or a free sentence. */
export function parseCutoff(raw: string | null | undefined): ParsedCutoff | null {
  const text = String(raw || '').replace(/^order by\s+/i, '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const match = text.match(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s+(.+)$/i);
  if (!match) return { text };
  const weekday = WEEKDAYS.find((day) => match[1].toLowerCase().startsWith(day)) || match[1].slice(0, 3).toLowerCase();
  return { weekday, time: normalizeTime(match[2]) };
}

export function cutoffPhrase(raw: string | null | undefined): string {
  const parsed = parseCutoff(raw);
  if (!parsed) return '';
  if ('text' in parsed) return `order by ${parsed.text}`;
  return `order by ${parsed.weekday} ${parsed.time}`;
}

export function storeCutoff(weekday: string, time: string): string {
  const day = WEEKDAYS.find((item) => weekday.toLowerCase().startsWith(item)) || 'sun';
  return `${day} ${normalizeTime(time) || '6 pm'}`;
}

/** One line for bag, checkout, and the stand. Same cutoff string, always "6 pm" with a space. */
export function formatFulfillment(input: {
  kind?: 'delivery' | 'pickup';
  when?: string;
  cutoff?: string;
  now?: Date;
}): { line: string; cutoff: string; countdown: string } {
  const kind = input.kind === 'pickup' ? 'pickup' : 'delivery';
  const when = String(input.when || '').replace(/^(delivery|delivers|pickup)\s+/i, '').replace(/\s+/g, ' ').trim();
  const cutoff = cutoffPhrase(input.cutoff);
  const verb = kind === 'delivery' ? 'delivers' : 'pickup';
  const schedule = when ? `${verb} ${when}` : '';
  const countdown = countdownFor(input.cutoff, input.now || new Date());
  const line = [schedule, cutoff].filter(Boolean).join(' · ');
  return { line, cutoff, countdown };
}

function countdownFor(raw: string | null | undefined, now: Date): string {
  const parsed = parseCutoff(raw);
  if (!parsed || !('weekday' in parsed)) return '';
  const match = parsed.time.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (!match) return '';
  let hour = Number(match[1]) % 12;
  if (match[3] === 'pm') hour += 12;
  const minute = Number(match[2] || 0);
  const day = WEEKDAYS.indexOf(parsed.weekday as (typeof WEEKDAYS)[number]);
  if (day < 0) return '';
  const denver = new Date(now.getTime() - 7 * 60 * 60 * 1000);
  const currentDay = denver.getUTCDay();
  let add = (day - currentDay + 7) % 7;
  const target = Date.UTC(denver.getUTCFullYear(), denver.getUTCMonth(), denver.getUTCDate() + add, hour, minute);
  let delta = target - Date.UTC(denver.getUTCFullYear(), denver.getUTCMonth(), denver.getUTCDate(), denver.getUTCHours(), denver.getUTCMinutes());
  if (delta < 0) delta += 7 * 24 * 60 * 60 * 1000;
  if (delta >= 24 * 60 * 60 * 1000) return '';
  const hours = Math.floor(delta / (60 * 60 * 1000));
  const minutes = Math.floor((delta % (60 * 60 * 1000)) / (60 * 1000));
  return `closes in ${hours}h ${minutes}m`;
}

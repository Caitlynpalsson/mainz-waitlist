/** Which bundled pickup file belongs to which farm. A name match is that farm's own data, not a substitute for someone else. */
export const SAMPLE_MATCHERS: { id: string; test: (name: string) => boolean }[] = [
  { id: '87', test: (name) => name.includes('87') || name.includes('anderson') },
  { id: 'bar-w', test: (name) => name.includes('bar w') || name.includes('bar-w') },
  { id: 'hidden-hillside', test: (name) => name.includes('hidden hillside') },
  { id: 'homer', test: (name) => name.includes('homer') },
  { id: 'knight', test: (name) => name.includes('knight') },
  { id: 'mcarthur', test: (name) => name.includes('mcarthur') },
  { id: 'mosida', test: (name) => name.includes('mosida') },
  { id: 'papa-bear', test: (name) => name.includes('papa bear') },
  { id: 'poor-boy', test: (name) => name.includes('poor boy') },
  { id: 'utah-natural', test: (name) => name.includes('utah natural') },
];

export function chooseDemoStops<T>(input: {
  farmName: string;
  apiStops?: T[] | null;
  forceSample?: string;
  /** Listing pages may use the file that belongs to this farm. The dashboard never does. */
  matchName?: boolean;
  samples: { test: (name: string) => boolean; stops: T[] }[];
  demoMode?: boolean;
}): { stops: T[]; fromSample: boolean } {
  const apiStops = input.apiStops || [];
  const demoMode = input.demoMode !== false;
  const forced = (input.forceSample || '').trim().toLowerCase();
  if (!demoMode) return { stops: apiStops, fromSample: false };
  if (forced) {
    const sample = input.samples.find((item) => item.test(forced));
    if (sample) return { stops: sample.stops, fromSample: true };
    return { stops: apiStops, fromSample: false };
  }
  if (apiStops.length) return { stops: apiStops, fromSample: false };
  if (!input.matchName) return { stops: [], fromSample: false };
  const own = input.samples.find((item) => item.test(input.farmName.toLowerCase()));
  if (!own) return { stops: [], fromSample: false };
  return { stops: own.stops, fromSample: true };
}

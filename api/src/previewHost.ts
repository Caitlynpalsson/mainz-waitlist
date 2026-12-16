/** Preview demo is only for Cloudflare Pages previews of this project. */

const PRODUCTION = new Set(['themaincoursemarket.com', 'www.themaincoursemarket.com']);

export function previewDemoHost(hostname: string | null | undefined): boolean {
  const host = String(hostname || '').trim().toLowerCase().split(':')[0].replace(/\.$/, '');
  if (!host || PRODUCTION.has(host)) return false;
  if (host === 'mainz-j4b.pages.dev') return true;
  return host.endsWith('.mainz-j4b.pages.dev');
}

/** Demo turns on only after the new routes 404. Any other result stays on the API. */
export function demoFromProbe(hostname: string | null | undefined, status: number | null): boolean {
  if (!previewDemoHost(hostname)) return false;
  return status === 404;
}

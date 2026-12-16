/**
 * Stripe test-mode subscription checkout.
 * Live keys are refused. The platform test account is acct_1UfvZHPs5RkCGIws.
 * A connected farm is paid by destination charge when its account can take one,
 * otherwise by the same transfer used for bag checkout.
 */
import { assertStripeTestKey, readConnectFee } from './stripe';
import type { Cadence } from './subscriptions';
import {
  pauseCollectionFields,
  portalFields,
  resumeCollectionFields,
  skipCollectionFields,
  stripePriceFields,
  stripeProductFields,
  subscriptionCheckoutFields,
} from './subscriptionFields';

export {
  pauseCollectionFields,
  portalFields,
  resumeCollectionFields,
  skipCollectionFields,
  stripePriceFields,
  stripeProductFields,
  subscriptionCheckoutFields,
  subscriptionPayoutMode,
  STRIPE_TEST_PLATFORM,
} from './subscriptionFields';

export function feePercent(env: { PLATFORM_FEE_PERCENT?: string; PLATFORM_FEE_FLAT_CENTS?: string }): number {
  return readConnectFee(env).percent;
}

type StripeFetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Response>;

export async function stripeForm(
  secret: string,
  method: string,
  path: string,
  fields?: Record<string, string>,
  fetchImpl: StripeFetch = fetch,
): Promise<Record<string, unknown>> {
  const key = assertStripeTestKey(secret);
  const headers: Record<string, string> = { authorization: `Bearer ${key}` };
  if (fields) headers['content-type'] = 'application/x-www-form-urlencoded';
  const response = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method,
    headers,
    body: fields ? new URLSearchParams(fields).toString() : undefined,
  });
  const data = await response.json().catch(() => ({})) as { error?: { message?: string } };
  if (!response.ok) {
    const message = String(data.error?.message || 'stripe refused the test call');
    if (/sk_(test|live)_|whsec_|rk_/.test(message)) throw new Error('stripe refused the test call');
    throw new Error(message.slice(0, 180));
  }
  return data as Record<string, unknown>;
}

export async function createRecurringPrice(
  secret: string,
  input: { name: string; offerId: number; priceCents: number; cadence: Cadence },
  fetchImpl?: StripeFetch,
): Promise<{ productId: string; priceId: string }> {
  const product = await stripeForm(secret, 'POST', 'products', stripeProductFields(input.name, input.offerId), fetchImpl);
  const productId = String(product.id || '');
  if (!productId.startsWith('prod_')) throw new Error('stripe refused the test call');
  const price = await stripeForm(secret, 'POST', 'prices', stripePriceFields({ productId, priceCents: input.priceCents, cadence: input.cadence }), fetchImpl);
  const priceId = String(price.id || '');
  if (!priceId.startsWith('price_')) throw new Error('stripe refused the test call');
  return { productId, priceId };
}

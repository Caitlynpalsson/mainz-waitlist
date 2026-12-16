/** Stripe subscription form fields. Test mode only. No network calls in this file. */

type Cadence = 'weekly' | 'biweekly';

export const STRIPE_TEST_PLATFORM = 'acct_1UfvZHPs5RkCGIws';

export type FeeBits = { percent: number; flatCents: number };
export type PayoutMode = 'destination' | 'transfer' | 'pending';

function httpsUrl(value: string): string {
  const url = new URL(value);
  if (url.username || url.password) throw new Error('return url required');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'))) {
    throw new Error('return url required');
  }
  return url.toString();
}

export function subscriptionPayoutMode(
  farm: { accountId: string; chargesEnabled: boolean; payoutsEnabled: boolean },
  fee: FeeBits = { percent: 0, flatCents: 0 },
): PayoutMode {
  const ready = farm.accountId.startsWith('acct_') && farm.accountId !== STRIPE_TEST_PLATFORM && farm.chargesEnabled && farm.payoutsEnabled;
  if (!ready) return 'pending';
  if (fee.flatCents > 0) return 'transfer';
  return 'destination';
}

export function subscriptionCheckoutFields(input: {
  priceId: string;
  quantity: number;
  email: string;
  successUrl: string;
  cancelUrl: string;
  publicId: string;
  offerId: number;
  farmId: number;
  destinationAccountId?: string;
  applicationFeePercent?: number;
}): Record<string, string> {
  if (!input.priceId.startsWith('price_')) throw new Error('stripe price required');
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 12) throw new Error('pick a quantity between 1 and 12.');
  const fields: Record<string, string> = {
    mode: 'subscription',
    customer_email: input.email,
    'line_items[0][price]': input.priceId,
    'line_items[0][quantity]': String(input.quantity),
    success_url: httpsUrl(input.successUrl),
    cancel_url: httpsUrl(input.cancelUrl),
    'metadata[subscription_id]': input.publicId,
    'metadata[offer_id]': String(input.offerId),
    'metadata[farm_id]': String(input.farmId),
    'subscription_data[metadata][subscription_id]': input.publicId,
    'subscription_data[metadata][offer_id]': String(input.offerId),
    'subscription_data[metadata][farm_id]': String(input.farmId),
  };
  const destination = (input.destinationAccountId || '').trim();
  if (destination) {
    if (!destination.startsWith('acct_') || destination === STRIPE_TEST_PLATFORM) throw new Error('farm account required');
    fields['subscription_data[transfer_data][destination]'] = destination;
    const percent = input.applicationFeePercent || 0;
    if (percent > 0) fields['subscription_data[application_fee_percent]'] = String(percent);
  }
  return fields;
}

export function stripeProductFields(name: string, offerId: number): Record<string, string> {
  return { name: name.slice(0, 120), 'metadata[offer_id]': String(offerId) };
}

export function stripePriceFields(input: { productId: string; priceCents: number; cadence: Cadence }): Record<string, string> {
  if (!input.productId.startsWith('prod_')) throw new Error('stripe product required');
  if (!Number.isInteger(input.priceCents) || input.priceCents < 50) throw new Error('amount too small');
  return {
    product: input.productId,
    currency: 'usd',
    unit_amount: String(input.priceCents),
    'recurring[interval]': 'week',
    'recurring[interval_count]': input.cadence === 'biweekly' ? '2' : '1',
  };
}

export function portalFields(customerId: string, returnUrl: string): Record<string, string> {
  if (!customerId.startsWith('cus_')) throw new Error('stripe customer required');
  return { customer: customerId, return_url: httpsUrl(returnUrl) };
}

export function pauseCollectionFields(): Record<string, string> {
  return { 'pause_collection[behavior]': 'void' };
}

export function skipCollectionFields(resumesAt: number): Record<string, string> {
  return { 'pause_collection[behavior]': 'void', 'pause_collection[resumes_at]': String(resumesAt) };
}

export function resumeCollectionFields(): Record<string, string> {
  return { pause_collection: '' };
}

import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { loadStripe, type Stripe, type StripeElements } from '@stripe/stripe-js';
import { Shell } from '../src/components/chrome';
import { Wrap } from '../src/components/ui';
import { api } from '../src/lib/api';
import { dollars } from '../src/lib/money';
import { isNativeShell, shopOrigin } from '../../api/src/nativeLinks';
import { openUrl } from '../src/lib/nativeShell';
import { colors, useLayout } from '../src/theme';

const CHECKOUT_KEY = 'mainz.checkout';

type SummaryRow = { line: string; name?: string; farm?: string; when?: string; note?: string };

type Saved = {
  orderId: string;
  clientSecret: string;
  checkoutUrl: string;
  totalCents: number;
  merchandiseCents?: number;
  deliveryFeeCents?: number;
  platformFeeCents?: number;
  summary: SummaryRow[];
};

const appearance = {
  theme: 'stripe' as const,
  variables: {
    colorPrimary: '#14213D',
    colorBackground: '#FFFFFF',
    colorText: '#14213D',
    colorDanger: '#FF1E1E',
    colorTextSecondary: '#4A5164',
    colorTextPlaceholder: '#8A8F9C',
    fontFamily: 'Inter, sans-serif',
    borderRadius: '12px',
    spacingUnit: '4px',
  },
  rules: {
    '.Input': {
      border: '1px solid rgba(20,33,61,0.16)',
      boxShadow: 'none',
      backgroundColor: '#FFFFFF',
    },
    '.Input:focus': {
      border: '1px solid #14213D',
      boxShadow: 'none',
    },
    '.Tab': {
      border: '1px solid rgba(20,33,61,0.12)',
      boxShadow: 'none',
      backgroundColor: '#FFFFFF',
    },
    '.Tab--selected': {
      borderColor: '#14213D',
      boxShadow: 'none',
    },
    '.Label': { fontWeight: '500' },
  },
};

export default function CheckoutPage() {
  const { desktop } = useLayout();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [ready, setReady] = useState(false);
  const [expressOn, setExpressOn] = useState(false);
  const [paying, setPaying] = useState(false);
  const [note, setNote] = useState('');
  const payRef = useRef<{ stripe: Stripe; elements: StripeElements } | null>(null);
  const confirmRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let raw = '';
    try { raw = sessionStorage.getItem(CHECKOUT_KEY) || ''; } catch { raw = ''; }
    if (!raw) {
      router.replace('/bag');
      return;
    }
    let parsed: Saved | null = null;
    try { parsed = JSON.parse(raw) as Saved; } catch { parsed = null; }
    if (!parsed?.orderId) {
      router.replace('/bag');
      return;
    }
    const session = parsed;
    setSaved(session);
    let dead = false;
    const mounted: { destroy: () => void }[] = [];
    (async () => {
      try {
        const config = await api<{ stripePublishableKey?: string }>('/api/config');
        const key = config.stripePublishableKey || '';
        if (!key.startsWith('pk_test_') || !session.clientSecret) throw new Error('payment form is not ready');
        const stripe = await loadStripe(key);
        if (!stripe || dead) throw new Error('stripe.js did not load');
        const elements = stripe.elements({ clientSecret: session.clientSecret, appearance });
        const express = elements.create('expressCheckout', {
          buttonType: { applePay: 'buy', googlePay: 'buy' },
          paymentMethods: { applePay: 'always', googlePay: 'auto', link: 'auto' },
        });
        express.on('ready', (event) => {
          const methods = event.availablePaymentMethods;
          const any = !!methods && Object.values(methods).some(Boolean);
          if (!dead) setExpressOn(any);
        });
        express.on('confirm', () => { void confirmRef.current(); });
        express.mount('#express-checkout');
        mounted.push(express);
        const payment = elements.create('payment', { layout: 'tabs' });
        payment.mount('#payment-element');
        payment.on('ready', () => { if (!dead) setReady(true); });
        if (dead) {
          mounted.forEach((element) => element.destroy());
          payment.destroy();
          return;
        }
        mounted.push(payment);
        payRef.current = { stripe, elements };
        setNote('');
      } catch {
        if (!dead) await fallback(session);
      }
    })();
    return () => {
      dead = true;
      mounted.forEach((element) => element.destroy());
      payRef.current = null;
    };
  }, []);

  confirmRef.current = async () => {
    const current = payRef.current;
    if (!current || !saved || paying) return;
    setPaying(true);
    setNote('');
    const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://themaincoursemarket.com';
    const returnUrl = `${shopOrigin(webOrigin)}/order/${encodeURIComponent(saved.orderId)}?paid=1`;
    const result = await current.stripe.confirmPayment({
      elements: current.elements,
      confirmParams: { return_url: returnUrl },
      redirect: 'if_required',
    });
    if (result.error) {
      setPaying(false);
      setNote(result.error.message || 'that payment did not go through.');
      return;
    }
    const intentId = result.paymentIntent?.id || '';
    router.replace(`/order/${saved.orderId}?paid=1${intentId ? `&payment_intent=${encodeURIComponent(intentId)}` : ''}`);
  };

  async function pay() {
    await confirmRef.current();
  }

  async function fallback(session: Saved) {
    if (session.checkoutUrl) {
      if (Platform.OS === 'web' && !isNativeShell()) {
        window.location.assign(session.checkoutUrl);
        return;
      }
      await openUrl(session.checkoutUrl);
      return;
    }
    try {
      const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://themaincoursemarket.com';
      const hosted = await api<{ checkoutUrl?: string }>('/api/checkout/hosted', {
        method: 'POST',
        body: JSON.stringify({ orderId: session.orderId, returnOrigin: shopOrigin(webOrigin) }),
      });
      if (!hosted.checkoutUrl) throw new Error('no url');
      if (Platform.OS === 'web' && !isNativeShell()) window.location.assign(hosted.checkoutUrl);
      else await openUrl(hosted.checkoutUrl);
    } catch {
      setNote('checkout did not open. head back to your bag and try again.');
    }
  }

  const rows = saved?.summary || [];
  const showFees = saved?.merchandiseCents != null;

  return (
    <Shell top="bar" title="checkout">
      <Wrap style={{ paddingTop: desktop ? 36 : 8 }}>
        <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center' }}>
          {rows.map((row) => (
            <View key={row.line} style={{ marginTop: 14 }}>
              <Text style={item}>{row.name || row.line}</Text>
              {row.farm || row.when ? <Text style={meta}>{[row.farm, row.when].filter(Boolean).join(' · ').toLowerCase()}</Text> : null}
              {row.note ? <Text style={meta}>{row.note}</Text> : null}
            </View>
          ))}
          {saved && showFees ? (
            <View style={{ marginTop: 18 }}>
              <Fee label="food" value={dollars(saved.merchandiseCents || 0)} />
              {(saved.deliveryFeeCents || 0) > 0 ? <Fee label="delivery" value={dollars(saved.deliveryFeeCents || 0)} /> : null}
              <Fee label="service fee" value={dollars(saved.platformFeeCents || 0)} />
              <View style={hair} />
              <Fee label="total" value={dollars(saved.totalCents)} strong />
            </View>
          ) : saved ? <Fee label="total" value={dollars(saved.totalCents)} strong /> : null}
          <View nativeID="express-checkout" style={{ marginTop: 18, minHeight: expressOn ? 48 : 0 }} />
          {expressOn ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.hair }} />
              <Text style={meta}>or pay with card</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.hair }} />
            </View>
          ) : null}
          <View nativeID="payment-element" style={{ marginTop: expressOn ? 8 : 22, minHeight: 180 }} />
          {note ? <Text style={errorText}>{note}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={!ready || paying}
            onPress={() => { void pay(); }}
            style={{
              marginTop: 18,
              minHeight: 52,
              borderRadius: 12,
              backgroundColor: colors.navy,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: !ready || paying ? 0.45 : 1,
            }}
          >
            <Text style={buttonText}>{paying ? 'paying...' : `pay ${saved ? dollars(saved.totalCents) : ''}`}</Text>
          </Pressable>
          <Text style={secure}>secured by stripe</Text>
        </View>
      </Wrap>
    </Shell>
  );
}

function Fee({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
      <Text style={strong ? item : meta}>{label}</Text>
      <Text style={strong ? item : meta}>{value}</Text>
    </View>
  );
}

const item = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, textAlign: 'left' as const };
const meta = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'left' as const, marginTop: 2 };
const hair = { height: 1, backgroundColor: colors.hair, marginTop: 12 };
const buttonText = { fontFamily: 'Inter' as const, color: colors.white, fontSize: 15, fontWeight: '600' as const };
const secure = { fontFamily: 'Inter' as const, fontSize: 12, color: colors.gray, textAlign: 'center' as const, marginTop: 12 };
const errorText = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 12 };

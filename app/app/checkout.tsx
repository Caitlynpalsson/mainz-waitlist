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
import { useOverlay } from '../src/lib/overlay';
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
  theme: 'flat' as const,
  variables: {
    colorPrimary: '#14213D',
    colorBackground: '#FFFDF8',
    colorText: '#14213D',
    colorDanger: '#B3261E',
    colorTextSecondary: '#4A5568',
    colorTextPlaceholder: '#6B7280',
    fontFamily: 'Inter, sans-serif',
    borderRadius: '12px',
    spacingUnit: '4px',
    fontSizeBase: '16px',
  },
  rules: {
    '.Label': { fontWeight: '600', fontSize: '13px' },
    '.Input': { border: '1px solid #E3DBC8', padding: '14px 12px', boxShadow: 'none' },
    '.Input:focus': { border: '1px solid #14213D', boxShadow: '0 0 0 1px #14213D' },
    '.Tab': { border: '1px solid #E3DBC8', boxShadow: 'none' },
    '.Tab--selected': { borderColor: '#14213D', boxShadow: 'none' },
  },
};

export default function CheckoutPage() {
  const { desktop } = useLayout();
  useOverlay(true);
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
          buttonHeight: 48,
          buttonType: { applePay: 'buy', googlePay: 'buy' },
          layout: { maxColumns: 1, maxRows: 3 },
          paymentMethods: { applePay: 'always', googlePay: 'auto', link: 'auto', klarna: 'never' },
        });
        express.on('ready', (event) => {
          const methods = event.availablePaymentMethods;
          const any = !!methods && Object.values(methods).some(Boolean);
          if (!dead) setExpressOn(any);
        });
        express.on('confirm', () => { void confirmRef.current(); });
        express.mount('#express-checkout');
        mounted.push(express);
        const payment = elements.create('payment', {
          layout: 'tabs',
          paymentMethodOrder: ['card', 'us_bank_account', 'cashapp'],
        });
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
    <Shell
      top="bar"
      title="checkout"
      dock={desktop ? undefined : <PayButton ready={ready} paying={paying} total={saved ? dollars(saved.totalCents) : ''} onPress={() => { void pay(); }} />}
    >
      <Wrap style={{ paddingTop: desktop ? 36 : 8, paddingBottom: 88 }}>
        <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center' }}>
          <View style={recap}>
            {rows.map((row) => (
              <View key={row.line} style={{ marginTop: 8 }}>
                <Text style={item}>{row.name || row.line}</Text>
                {row.farm || row.when ? <Text style={meta}>{[row.farm, row.when].filter(Boolean).join(' · ').toLowerCase()}</Text> : null}
                {row.note ? <Text style={meta}>{row.note}</Text> : null}
              </View>
            ))}
            {saved && showFees ? (
              <View style={{ marginTop: 16 }}>
                <Fee label="food" value={dollars(saved.merchandiseCents || 0)} />
                {(saved.deliveryFeeCents || 0) > 0 ? <Fee label="delivery" value={dollars(saved.deliveryFeeCents || 0)} /> : null}
                <Fee label="service fee" value={dollars(saved.platformFeeCents || 0)} />
                <View style={hair} />
                <Fee label="total" value={dollars(saved.totalCents)} strong />
              </View>
            ) : saved ? <Fee label="total" value={dollars(saved.totalCents)} strong /> : null}
          </View>
          {expressOn ? <Text style={eyebrow}>express checkout</Text> : null}
          <View nativeID="express-checkout" style={{ marginTop: expressOn ? 8 : 0, minHeight: expressOn ? 48 : 0 }} />
          {expressOn ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 24, marginBottom: 24 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: '#E3DBC8' }} />
              <Text style={meta}>or pay with card</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: '#E3DBC8' }} />
            </View>
          ) : null}
          <View style={recap}>
            <View nativeID="payment-element" style={{ minHeight: 180 }} />
          </View>
          {note ? <Text accessibilityLiveRegion="polite" style={errorText}>{note}</Text> : null}
          <Text style={secure}>payments by stripe. your farmer gets paid directly.</Text>
          {desktop ? <View style={{ marginTop: 16 }}><PayButton ready={ready} paying={paying} total={saved ? dollars(saved.totalCents) : ''} onPress={() => { void pay(); }} /></View> : null}
        </View>
      </Wrap>
    </Shell>
  );
}

function PayButton({ ready, paying, total, onPress }: { ready: boolean; paying: boolean; total: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={!ready || paying}
      onPress={onPress}
      style={{
        minHeight: 52,
        borderRadius: 14,
        backgroundColor: !ready || paying ? '#EFE8D6' : colors.navy,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={[buttonText, !ready || paying ? { color: '#6B7280' } : null]}>{paying ? 'processing…' : `pay ${total}`}</Text>
    </Pressable>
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

const recap = { backgroundColor: '#FFFDF8', borderWidth: 1, borderColor: '#E3DBC8', borderRadius: 16, padding: 16, marginTop: 16 };
const eyebrow = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, letterSpacing: 1.2, textTransform: 'uppercase' as const, color: '#4A5568', marginTop: 24 };
const item = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, textAlign: 'left' as const };
const meta = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'left' as const, marginTop: 2 };
const hair = { height: 1, backgroundColor: colors.hair, marginTop: 12 };
const buttonText = { fontFamily: 'Inter' as const, color: colors.white, fontSize: 15, fontWeight: '600' as const };
const secure = { fontFamily: 'Inter' as const, fontSize: 12, color: colors.gray, textAlign: 'center' as const, marginTop: 12 };
const errorText = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 12 };

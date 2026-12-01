import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import { loadStripe } from '@stripe/stripe-js';
import { Shell } from '../src/components/chrome';
import { Wrap } from '../src/components/ui';
import { api } from '../src/lib/api';
import { dollars } from '../src/lib/money';
import { isNativeShell, shopOrigin } from '../../api/src/nativeLinks';
import { openUrl } from '../src/lib/nativeShell';
import { colors, useLayout } from '../src/theme';

const CHECKOUT_KEY = 'mainz.checkout';

type Saved = {
  orderId: string;
  clientSecret: string;
  checkoutUrl: string;
  totalCents: number;
  summary: { line: string }[];
};

export default function CheckoutPage() {
  const { desktop } = useLayout();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [note, setNote] = useState('opening checkout.');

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
    let mounted: { destroy: () => void } | null = null;
    (async () => {
      try {
        const config = await api<{ stripePublishableKey?: string }>('/api/config');
        const key = config.stripePublishableKey || '';
        if (!key.startsWith('pk_test_') || !session.clientSecret) throw new Error('embedded checkout is not ready');
        const stripe = await loadStripe(key);
        if (!stripe || dead) throw new Error('stripe.js did not load');
        const embedded = stripe as typeof stripe & {
          initEmbeddedCheckout?: (options: { clientSecret: string }) => Promise<{ mount: (location: string) => void; destroy: () => void }>;
        };
        const start = stripe.createEmbeddedCheckoutPage
          ? stripe.createEmbeddedCheckoutPage.bind(stripe)
          : embedded.initEmbeddedCheckout?.bind(embedded);
        if (!start) throw new Error('embedded checkout is not ready');
        const checkout = await start({ clientSecret: session.clientSecret });
        if (dead) {
          checkout.destroy();
          return;
        }
        checkout.mount('#checkout-mount');
        mounted = checkout;
        setNote('');
      } catch {
        if (!dead) await fallback(session);
      }
    })();
    return () => {
      dead = true;
      mounted?.destroy();
    };
  }, []);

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

  return (
    <Shell top="bar" title="checkout">
      <Wrap style={{ paddingTop: desktop ? 48 : 16 }}>
        <View style={{ maxWidth: 520, width: '100%', alignSelf: 'center' }}>
          <View style={card}>
            {(saved?.summary || []).map((row) => (
              <Text key={row.line} style={line}>{row.line}</Text>
            ))}
            {saved ? <Text style={total}>{dollars(saved.totalCents)}</Text> : null}
          </View>
          {note ? <Text style={quiet}>{note}</Text> : null}
          <View nativeID="checkout-mount" style={{ minHeight: 420, marginTop: 18 }} />
          <Text style={quiet}>secured by stripe</Text>
        </View>
      </Wrap>
    </Shell>
  );
}

const card = { backgroundColor: colors.cream, borderRadius: 24, padding: 18 };
const line = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.navy, textAlign: 'center' as const };
const total = { fontFamily: 'Inter' as const, fontSize: 22, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const, marginTop: 8 };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray, textAlign: 'center' as const, marginTop: 14 };

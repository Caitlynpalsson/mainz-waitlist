import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { loadStripe, type Stripe, type StripeElements } from '@stripe/stripe-js';
import { Shell } from '../src/components/chrome';
import { Wrap } from '../src/components/ui';
import { TurnstileField } from '../src/components/SiteExtras';
import { api } from '../src/lib/api';
import { dollars } from '../src/lib/money';
import { revealField, type FieldFocus } from '../src/lib/revealField';
import { useStore } from '../src/lib/store';
import type { Quote } from '../src/lib/types';
import { isNativeShell, shopOrigin } from '../../api/src/nativeLinks';
import { plainTimeCopy } from '../../api/src/fulfillment';
import { openUrl } from '../src/lib/nativeShell';
import { useOverlay } from '../src/lib/overlay';
import { colors, useLayout } from '../src/theme';

const CHECKOUT_KEY = 'mainz.checkout';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SummaryRow = { line: string; name?: string; farm?: string; when?: string; note?: string };

type CartBody = {
  items?: { productId?: number; optionId?: number | null; qty?: number }[];
  groups?: { farmId?: number; fulfillment?: string; windowLabel?: string; method?: string }[];
  address?: { line1?: string; cityZip?: string };
};

type Draft = {
  cart: CartBody;
  totalCents: number;
  merchandiseCents?: number;
  deliveryFeeCents?: number;
  platformFeeCents?: number;
  summary: SummaryRow[];
};

type Contact = { name: string; email: string; phone: string };

type WalletContact = { name?: string; email?: string; phone?: string };

type OpenOrder = { orderId: string; clientSecret: string; name: string; email: string; phone: string; cartKey: string };

const appearance = {
  theme: 'flat' as const,
  variables: {
    colorPrimary: '#14213D',
    colorBackground: '#FFFFFF',
    colorText: '#14213D',
    colorDanger: '#FF1E1E',
    colorTextSecondary: '#5C6570',
    colorTextPlaceholder: '#5C6570',
    fontFamily: 'Inter, sans-serif',
    borderRadius: '16px',
    spacingUnit: '4px',
    fontSizeBase: '16px',
  },
  rules: {
    '.Label': { fontWeight: '600', fontSize: '13px', textTransform: 'lowercase', color: '#14213D' },
    '.Error': { textTransform: 'lowercase' },
    '.Input': { border: '1px solid #8A909E', borderRadius: '999px', padding: '14px 16px', boxShadow: 'none' },
    '.Input:focus': { border: '2px solid #14213D', boxShadow: 'none' },
    '.Tab': { border: '1px solid #E3DBC8', boxShadow: 'none' },
    '.Tab--selected': { borderColor: '#14213D', boxShadow: 'none' },
  },
};

export default function CheckoutPage() {
  const { desktop } = useLayout();
  const store = useStore();
  useOverlay(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [totals, setTotals] = useState({ totalCents: 0, merchandiseCents: 0, deliveryFeeCents: 0, platformFeeCents: 0 });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const [stripeDown, setStripeDown] = useState(false);
  const [linkDown, setLinkDown] = useState(false);
  const [expressOn, setExpressOn] = useState(false);
  const [paying, setPaying] = useState(false);
  const [turnstile, setTurnstile] = useState('');
  const [note, setNote] = useState('');
  const [keyboard, setKeyboard] = useState(false);
  const payRef = useRef<{ stripe: Stripe; elements: StripeElements } | null>(null);
  const confirmRef = useRef<(wallet?: WalletContact) => Promise<string | void>>(async () => undefined);
  const contactRef = useRef<Contact & { turnstile: string }>({ name: '', email: '', phone: '', turnstile: '' });
  const payingRef = useRef(false);
  const nameRef = useRef<FieldFocus | null>(null);
  const emailRef = useRef<FieldFocus | null>(null);
  const linkRef = useRef<FieldFocus | null>(null);
  const amountRef = useRef(0);
  const quoteRef = useRef<Promise<number>>(Promise.resolve(0));
  const prefilled = useRef(false);
  const setNameInput = useCallback((node: FieldFocus | null) => { nameRef.current = node; }, []);
  const setEmailInput = useCallback((node: FieldFocus | null) => { emailRef.current = node; }, []);

  contactRef.current = { name, email, phone, turnstile };
  const nameMissing = name.trim().length < 2;
  const emailMissing = !EMAIL.test(email.trim());
  const nameError = showFieldErrors && nameMissing ? 'add your name' : '';
  const emailError = showFieldErrors && emailMissing ? 'add an email' : '';
  const fieldMessage = !showFieldErrors ? '' : nameMissing && emailMissing
    ? 'add your name and an email so the farm can reach you'
    : nameMissing
      ? 'add your name'
      : emailMissing
        ? 'add an email so the farm can reach you'
        : '';

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return undefined;
    const vv = window.visualViewport;
    const onResize = () => setKeyboard(window.innerHeight - vv.height > 80);
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!store.ready || prefilled.current) return;
    prefilled.current = true;
    setName((current) => current || store.customerName);
    setEmail((current) => current || store.customerEmail);
    setPhone((current) => current || store.customerPhone);
  }, [store.ready]);

  useEffect(() => {
    const session = readDraft();
    if (publicHost()) {
      setCheckoutOpen(false);
      if (session) {
        setDraft(session);
        setTotals({
          totalCents: session.totalCents,
          merchandiseCents: session.merchandiseCents || 0,
          deliveryFeeCents: session.deliveryFeeCents || 0,
          platformFeeCents: session.platformFeeCents || 0,
        });
      }
      return undefined;
    }
    if (!session?.cart) {
      router.replace('/bag');
      return undefined;
    }
    setDraft(session);
    setTotals({
      totalCents: session.totalCents,
      merchandiseCents: session.merchandiseCents || 0,
      deliveryFeeCents: session.deliveryFeeCents || 0,
      platformFeeCents: session.platformFeeCents || 0,
    });
    amountRef.current = session.totalCents;
    let dead = false;
    quoteRef.current = api<Quote>('/api/quote', { method: 'POST', body: JSON.stringify(session.cart) })
      .then((quoted) => {
        if (dead || !quoted?.totalCents) return quoted?.totalCents || session.totalCents;
        setTotals({
          totalCents: quoted.totalCents,
          merchandiseCents: quoted.merchandiseCents,
          deliveryFeeCents: quoted.deliveryFeeCents,
          platformFeeCents: quoted.platformFeeCents,
        });
        amountRef.current = quoted.totalCents;
        payRef.current?.elements.update({ amount: quoted.totalCents });
        return quoted.totalCents;
      })
      .catch(() => session.totalCents);
    const mounted: { destroy: () => void }[] = [];
    (async () => {
      try {
        const config = await api<{ checkoutOpen?: boolean; stripePublishableKey?: string }>('/api/config');
        if (dead) return;
        const open = config.checkoutOpen !== false && !publicHost();
        setCheckoutOpen(open);
        if (!open) return;
        const key = config.stripePublishableKey || '';
        const amount = amountRef.current;
        if (!key.startsWith('pk_test_') || amount < 50) throw new Error('payment form is not ready');
        const stripe = await loadStripe(key, { developerTools: { assistant: { enabled: false } } });
        if (!stripe || dead) throw new Error('stripe.js did not load');
        const elements = stripe.elements({
          mode: 'payment',
          amount,
          currency: 'usd',
          appearance,
          loader: 'never',
          // This Stripe.js release rejects paymentMethodTypes, and rejects allowed types combined with excluded types. Card keeps express wallets.
          allowedPaymentMethodTypes: ['card'],
          paymentMethodOptions: {
            link: { setup_future_usage: 'none' },
          },
        });
        const express = elements.create('expressCheckout', {
          buttonHeight: 48,
          buttonType: { applePay: 'buy', googlePay: 'buy' },
          layout: { maxColumns: 1, maxRows: 3 },
          paymentMethods: { applePay: 'always', googlePay: 'auto', link: 'auto', amazonPay: 'never', klarna: 'never' },
          emailRequired: true,
          phoneNumberRequired: true,
          billingAddressRequired: true,
        });
        express.on('ready', (event) => {
          if (!dead) setExpressOn(hasWallet(event.availablePaymentMethods));
        });
        express.on('confirm', (event) => {
          void (async () => {
            const message = await confirmRef.current(event.billingDetails);
            if (message) event.paymentFailed({ message });
          })();
        });
        express.mount('#express-checkout');
        mounted.push(express);
        const link = elements.create('linkAuthentication', {
          defaultValues: { email: contactRef.current.email },
        });
        let linkEdited = false;
        link.on('change', (event) => {
          if (!linkEdited && event.empty) return;
          linkEdited = true;
          if (dead) return;
          const next = event.value.email;
          setEmail(next);
          const current = contactRef.current;
          store.setCustomer(current.name, next, current.phone);
        });
        link.on('loaderror', () => { if (!dead) setLinkDown(true); });
        link.on('focus', () => revealField('checkout-email', null, window.innerWidth < 960));
        link.mount('#link-authentication');
        linkRef.current = link;
        mounted.push(link);
        const payment = elements.create('payment', {
          layout: { type: 'accordion', defaultCollapsed: false, radios: 'if_multiple', spacedAccordionItems: false },
          paymentMethodOrder: ['card'],
          wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
          walletOptions: { phoneNumberRequired: false },
          fields: { billingDetails: { name: 'never', email: 'never', phone: 'never' } },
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
        if (amountRef.current !== amount) elements.update({ amount: amountRef.current });
        setNote('');
      } catch {
        if (!dead) setStripeDown(true);
      }
    })();
    return () => {
      dead = true;
      mounted.forEach((element) => element.destroy());
      payRef.current = null;
      linkRef.current = null;
    };
  }, []);

  function remember(next: Contact) {
    setName(next.name);
    setEmail(next.email);
    setPhone(next.phone);
    store.setCustomer(next.name, next.email, next.phone);
  }

  confirmRef.current = async (wallet) => {
    if (payingRef.current || publicHost()) return 'checkout opens soon';
    const current = contactRef.current;
    const contact: Contact = {
      name: (wallet?.name || current.name).trim(),
      email: (wallet?.email || current.email).trim(),
      phone: (wallet?.phone || current.phone).trim(),
    };
    if (wallet) remember({ ...contact, phone: wallet.phone || current.phone });
    const missingName = contact.name.length < 2;
    const missingEmail = !EMAIL.test(contact.email);
    if (missingName || missingEmail) {
      setShowFieldErrors(true);
      setNote('');
      const phoneDock = typeof window !== 'undefined' && window.innerWidth < 960;
      if (missingName) revealField('checkout-name', nameRef.current, phoneDock);
      else revealField('checkout-email', linkDown ? emailRef.current : linkRef.current, phoneDock);
      return missingName && missingEmail
        ? 'add your name and an email so the farm can reach you'
        : missingName
          ? 'add your name'
          : 'add an email so the farm can reach you';
    }
    setShowFieldErrors(false);
    if (!draft) return 'head back to your bag and try again.';
    payingRef.current = true;
    setPaying(true);
    setNote('');
    try {
      const pay = payRef.current;
      if (pay && !stripeDown) {
        const amount = await quoteRef.current;
        if (amount >= 50) pay.elements.update({ amount });
        const submitted = await pay.elements.submit();
        if (submitted.error) {
          const message = shopperNote(submitted.error.message || 'check the card and try again.');
          setNote(message);
          return message;
        }
      }
      const order = await ensureOrder(draft.cart, contact, contactRef.current.turnstile);
      if (!pay || stripeDown) {
        await openHosted(order.orderId);
        return;
      }
      const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://themaincoursemarket.com';
      const returnUrl = `${shopOrigin(webOrigin)}/order/${encodeURIComponent(order.orderId)}?paid=1`;
      const result = await pay.stripe.confirmPayment({
        elements: pay.elements,
        clientSecret: order.clientSecret,
        confirmParams: {
          return_url: returnUrl,
          payment_method_data: {
            billing_details: {
              name: contact.name,
              email: contact.email,
              phone: contact.phone || undefined,
            },
          },
        },
        redirect: 'if_required',
      });
      if (result.error) {
        const message = shopperNote(result.error.message || 'that payment did not go through.');
        setNote(message);
        return message;
      }
      const intentId = result.paymentIntent?.id || '';
      router.replace(`/order/${order.orderId}?paid=1${intentId ? `&payment_intent=${encodeURIComponent(intentId)}` : ''}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'could not start payment.';
      setNote(message);
      return message;
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
  };

  async function pay() {
    await confirmRef.current();
  }

  const rows = draft?.summary || [];
  const showFees = draft?.merchandiseCents != null;
  const canPay = (ready || stripeDown) && !paying && checkoutOpen;
  const phoneDock = !desktop && checkoutOpen && !!draft && !keyboard;
  const banner = fieldMessage || note;

  return (
    <Shell
      top="bar"
      title="checkout"
      dock={phoneDock ? (
        <View>
          {banner ? <Text style={dockHint} accessibilityLiveRegion="polite">{banner}</Text> : null}
          <PayButton ready={canPay} paying={paying} total={dollars(totals.totalCents)} onPress={() => { void pay(); }} />
        </View>
      ) : null}
    >
      <Wrap style={{ paddingTop: desktop ? 36 : 8, paddingBottom: keyboard ? 280 : 24 }}>
        <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center' }}>
          <View style={recap}>
            {rows.map((row) => (
              <View key={row.line} style={{ marginTop: 8 }}>
                <Text style={item}>{row.name || row.line}</Text>
                {row.farm || row.when ? <Text style={meta}>{plainTimeCopy([row.farm, row.when].filter(Boolean).join(' · '))}</Text> : null}
                {row.note ? <Text style={meta}>{plainTimeCopy(row.note)}</Text> : null}
              </View>
            ))}
            {draft && showFees ? (
              <View style={{ marginTop: 16 }}>
                <Fee label="food" value={dollars(totals.merchandiseCents)} />
                {totals.deliveryFeeCents > 0 ? <Fee label="delivery" value={dollars(totals.deliveryFeeCents)} /> : null}
                <Fee label="service fee" value={dollars(totals.platformFeeCents)} />
                <View style={hair} />
                <Fee label="total" value={dollars(totals.totalCents)} strong />
              </View>
            ) : draft ? <Fee label="total" value={dollars(totals.totalCents)} strong /> : null}
          </View>
          {checkoutOpen ? (
            <>
              {expressOn ? <Text style={eyebrow}>express checkout</Text> : null}
              <View nativeID="express-checkout" style={{ marginTop: expressOn ? 8 : 0 }} />
              {expressOn ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 24, marginBottom: 8 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#E3DBC8' }} />
                  <Text style={meta}>or pay with card</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#E3DBC8' }} />
                </View>
              ) : null}
              <View style={recap}>
                <Text style={heading}>who's this order for?</Text>
                <Label>name</Label>
                <View nativeID="checkout-name" collapsable={false}>
                  <TextInput
                    ref={setNameInput}
                    value={name}
                    onChangeText={(value) => { setName(value); store.setCustomer(value, email, phone); }}
                    onFocus={() => revealField('checkout-name', nameRef.current, !desktop)}
                    autoComplete="name"
                    autoCapitalize="words"
                    textContentType="name"
                    accessibilityLabel={nameError ? `name. ${nameError}` : 'name'}
                    {...(nameError ? { accessibilityInvalid: true } : {})}
                    style={[field, nameError ? fieldBad : null]}
                  />
                  {nameError ? <Text style={fieldErr}>{nameError}</Text> : null}
                </View>
                <View nativeID="checkout-email" collapsable={false} style={{ marginTop: 14 }}>
                  {linkDown ? <Text style={labelText}>email</Text> : null}
                  {linkDown ? (
                    <TextInput
                      ref={setEmailInput}
                      value={email}
                      onChangeText={(value) => { setEmail(value); store.setCustomer(name, value, phone); }}
                      onFocus={() => revealField('checkout-email', emailRef.current, !desktop)}
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      accessibilityLabel={emailError ? `email. ${emailError}` : 'email'}
                      {...(emailError ? { accessibilityInvalid: true } : {})}
                      style={[field, emailError ? fieldBad : null]}
                    />
                  ) : (
                    <View style={[linkFrame, emailError ? fieldBad : null]}>
                      <View nativeID="link-authentication" style={{ minHeight: 56 }} />
                    </View>
                  )}
                  {emailError ? <Text style={fieldErr}>{emailError}</Text> : null}
                </View>
                <Label optional>phone</Label>
                <TextInput
                  value={phone}
                  onChangeText={(value) => { setPhone(value); store.setCustomer(name, email, value); }}
                  onFocus={() => revealField('checkout-phone', null, !desktop)}
                  autoComplete="tel"
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  accessibilityLabel="phone, optional"
                  style={field}
                  nativeID="checkout-phone"
                />
              </View>
              <View style={recap}>
                <View style={{ minHeight: 180 }}>
                  <View nativeID="payment-element" style={{ opacity: ready ? 1 : 0, minHeight: 180 }} />
                  {!ready && !stripeDown ? <CardSkeleton /> : null}
                </View>
              </View>
              <TurnstileField onToken={setTurnstile} />
              {banner ? <Text accessibilityLiveRegion="polite" style={errorText}>{banner}</Text> : null}
              <Text style={secure}>payments by stripe. your farmer gets paid directly.</Text>
              {desktop ? <View style={{ marginTop: 16 }}><PayButton ready={canPay} paying={paying} total={dollars(totals.totalCents)} onPress={() => { void pay(); }} /></View> : null}
            </>
          ) : <Text style={[meta, { marginTop: 18 }]}>checkout opens soon 🌱 add what you love and we'll let you know.</Text>}
        </View>
      </Wrap>
    </Shell>
  );
}

let heldOrder: OpenOrder | null = null;

async function ensureOrder(cart: CartBody, contact: Contact, turnstile: string): Promise<OpenOrder> {
  const cartKey = JSON.stringify(cart);
  if (
    heldOrder
    && heldOrder.cartKey === cartKey
    && heldOrder.name === contact.name
    && heldOrder.email === contact.email
    && heldOrder.phone === contact.phone
  ) return heldOrder;
  const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://themaincoursemarket.com';
  const saved = await api<{ clientSecret?: string; order: { publicId: string } }>('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      ...cart,
      customer: contact,
      returnOrigin: shopOrigin(webOrigin),
      turnstile,
    }),
  });
  if (!saved.clientSecret || !saved.order?.publicId) throw new Error('payment form is not ready');
  heldOrder = {
    orderId: saved.order.publicId,
    clientSecret: saved.clientSecret,
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    cartKey,
  };
  return heldOrder;
}

async function openHosted(orderId: string) {
  const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://themaincoursemarket.com';
  const hosted = await api<{ checkoutUrl?: string }>('/api/checkout/hosted', {
    method: 'POST',
    body: JSON.stringify({ orderId, returnOrigin: shopOrigin(webOrigin) }),
  });
  if (!hosted.checkoutUrl) throw new Error('checkout did not open. head back to your bag and try again.');
  if (Platform.OS === 'web' && typeof window !== 'undefined' && !isNativeShell()) {
    window.location.assign(hosted.checkoutUrl);
    return;
  }
  await openUrl(hosted.checkoutUrl);
}

function readDraft(): Draft | null {
  let raw = '';
  try { raw = sessionStorage.getItem(CHECKOUT_KEY) || ''; } catch { raw = ''; }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Draft;
    if (!parsed?.cart?.items?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hasWallet(methods: unknown): boolean {
  if (!methods || typeof methods !== 'object') return false;
  return Object.values(methods as Record<string, unknown>).some((value) => {
    if (value === true) return true;
    return !!value && typeof value === 'object' && (value as { available?: boolean }).available === true;
  });
}

function CardSkeleton() {
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, gap: 14 }}>
      <View style={boneLabel} />
      <View style={boneField} />
      <View style={boneLabel} />
      <View style={boneField} />
      <View style={boneLabel} />
      <View style={boneField} />
    </View>
  );
}

function shopperNote(message: string): string {
  return message.trim().toLowerCase();
}

function publicHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'themaincoursemarket.com' || host === 'www.themaincoursemarket.com';
}

function Label({ children, optional = false }: { children: string; optional?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 14 }}>
      <Text style={labelText}>{children}</Text>
      {optional ? <Text style={optionalText}>optional</Text> : null}
    </View>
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

const fieldErrorColor = '#9B1C1C';
const recap = { backgroundColor: '#FFFDF8', borderWidth: 1, borderColor: '#E3DBC8', borderRadius: 16, padding: 16, marginTop: 16 };
const heading = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy };
const labelText = { fontFamily: 'Inter' as const, fontSize: 13, fontWeight: '600' as const, color: colors.navy };
const optionalText = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray };
const field = {
  fontFamily: 'Inter' as const,
  fontSize: 16,
  color: colors.navy,
  backgroundColor: '#FFFDF8',
  borderWidth: 1,
  borderColor: '#E3DBC8',
  borderRadius: 999,
  minHeight: 48,
  paddingVertical: 14,
  paddingHorizontal: 16,
  marginTop: 6,
};
const fieldBad = { borderWidth: 2, borderColor: fieldErrorColor };
const linkFrame = { marginTop: 6, borderRadius: 12, borderWidth: 0, borderColor: 'transparent' as const };
const fieldErr = { fontFamily: 'Inter' as const, color: fieldErrorColor, fontSize: 13, lineHeight: 18, marginTop: 4, textTransform: 'lowercase' as const };
const boneLabel = { height: 10, width: 88, borderRadius: 6, backgroundColor: '#E7E1D2' };
const boneField = { height: 48, borderRadius: 12, backgroundColor: '#F6F1E4' };
const dockHint = { fontFamily: 'Inter' as const, color: fieldErrorColor, fontSize: 13, lineHeight: 18, textAlign: 'center' as const, marginBottom: 8, textTransform: 'lowercase' as const };
const eyebrow = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, color: '#4A5568', marginTop: 24 };
const item = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, textAlign: 'left' as const };
const meta = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'left' as const, marginTop: 2 };
const hair = { height: 1, backgroundColor: colors.hair, marginTop: 12 };
const buttonText = { fontFamily: 'Inter' as const, color: colors.white, fontSize: 15, fontWeight: '600' as const };
const secure = { fontFamily: 'Inter' as const, fontSize: 12, color: colors.gray, textAlign: 'center' as const, marginTop: 12 };
const errorText = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: fieldErrorColor, marginTop: 12, textTransform: 'lowercase' as const };

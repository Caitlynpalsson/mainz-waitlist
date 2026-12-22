import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Shell } from '../../src/components/chrome';
import { Cap, Hair, PrimaryButton, Wrap } from '../../src/components/ui';
import { api } from '../../src/lib/api';
import { useApi } from '../../src/lib/useApi';
import { useStore } from '../../src/lib/store';
import { dollars } from '../../src/lib/money';
import { deliveryFeeLabel } from '../../../api/src/delivery';
import { handoffPill, isHandoffId } from '../../../api/src/handoff';
import { plainTimeCopy } from '../../../api/src/fulfillment';
import { colors, useLayout } from '../../src/theme';

type Order = {
  order: {
    publicId: string;
    paymentStatus: string;
    customerName: string;
    deliveryAddress: string;
    merchandiseCents: number;
    deliveryFeeCents: number;
    platformFeeCents: number;
    totalCents: number;
    route?: {
      name: string;
      runDate: string;
      status: string;
      line: string;
      feeState: string;
      notes: string[];
      choiceOpen: boolean;
    };
    groups: {
      farmName: string;
      farmCity: string;
      fulfillment: string;
      windowLabel: string;
      method?: string;
      methodNote?: string;
      lines: { name: string; optionLabel: string; qty: number; lineCents: number }[];
    }[];
  };
};

function rememberedPickup(farmName: string): string {
  if (typeof sessionStorage === 'undefined') return '';
  try {
    const raw = sessionStorage.getItem('mainz.checkout');
    const draft = raw ? JSON.parse(raw) as { summary?: { farm?: string; when?: string }[] } : null;
    const row = draft?.summary?.find((item) => (item.farm || '') === farmName);
    return plainTimeCopy(row?.when || '');
  } catch {
    return '';
  }
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

export default function OrderPage() {
  const params = useLocalSearchParams<{ id: string; paid?: string; payment_intent?: string; redirect_status?: string }>();
  const id = one(params.id);
  const paidFlag = one(params.paid) === '1';
  const paymentIntent = one(params.payment_intent);
  const redirectStatus = one(params.redirect_status);
  const store = useStore();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (paidFlag && store.ready) store.clearLines();
  }, [paidFlag, store.ready]);
  const [choiceError, setChoiceError] = useState('');
  const intentQuery = paymentIntent ? `&payment_intent=${encodeURIComponent(paymentIntent)}` : '';
  const { data, error } = useApi<Order>(id ? `/api/orders/${id}?t=${tick}${intentQuery}` : null);
  const { desktop } = useLayout();
  const order = data?.order;
  const foods = order?.groups.map((group) => group.lines.map((line) => line.name).join(', ')).filter(Boolean).join(', ') || 'your food';
  const farm = order?.groups[0]?.farmName?.toLowerCase() || 'the farm';
  const remembered = rememberedPickup(farm);
  const when = remembered || (order?.groups[0]?.windowLabel ? plainTimeCopy(`${order.groups[0].fulfillment} ${order.groups[0].windowLabel}`) : 'on the way');
  const readyLine = `you're all set. ${foods.toLowerCase()} from ${farm}, ${when}. questions? text 972-510-3326.`;
  const paid = order?.paymentStatus === 'paid_test' || (paidFlag && !paymentIntent);
  const failed = redirectStatus === 'failed' && order?.paymentStatus !== 'paid_test';
  useEffect(() => {
    if (!paymentIntent || !order || order.paymentStatus === 'paid_test' || tick >= 4) return undefined;
    const timer = setTimeout(() => setTick((current) => current + 1), 1500);
    return () => clearTimeout(timer);
  }, [paymentIntent, order?.paymentStatus, tick]);

  async function choose(choice: 'pickup' | 'next') {
    if (!id) return;
    setChoiceError('');
    try {
      await api(`/api/orders/${id}/choice`, { method: 'POST', body: JSON.stringify({ choice }) });
      setTick((current) => current + 1);
    } catch (err) {
      setChoiceError(err instanceof Error ? err.message : 'try again.');
    }
  }
  return (
    <Shell top="bar" title="order">
      <Wrap style={{ paddingTop: desktop ? 64 : 16 }}>
        <View style={{ maxWidth: 560, alignSelf: 'center', width: '100%' }}>
          {error ? <Text style={{ fontFamily: 'Inter', color: colors.gray, textAlign: 'center' }}>{error}</Text> : null}
          {order ? (
            <>
              <Cap>order placed</Cap>
              <Text style={{ fontFamily: 'Inter', fontSize: 16, fontWeight: '600', color: colors.navy, marginTop: 12, textAlign: 'center' }}>
                {paid ? readyLine : failed ? 'that payment did not go through. head back to your bag and try again.' : paymentIntent ? "checking your payment. we'll text if we need you." : "waiting on the payment. we'll text if we need you."}
              </Text>
              {order.deliveryAddress ? <Text style={{ fontFamily: 'Inter', marginTop: 8, color: colors.ink }}>{order.deliveryAddress}</Text> : null}
              {order.route?.line ? <Text style={quiet}>{order.route.line}</Text> : null}
              {order.route?.status ? <Text style={quiet}>{order.route.status.replace(/_/g, ' ')}</Text> : null}
              {order.route?.notes?.map((note) => <Text key={note} style={quiet}>{note}</Text>)}
              {order.route?.choiceOpen ? (
                <View style={{ marginTop: 16, alignItems: 'center' }}>
                  <Pressable onPress={() => choose('pickup')} style={{ padding: 8 }}>
                    <Text style={choice}>switch to pickup</Text>
                  </Pressable>
                  <Pressable onPress={() => choose('next')} style={{ padding: 8 }}>
                    <Text style={choice}>move to next run</Text>
                  </Pressable>
                  {choiceError ? <Text style={[quiet, { color: colors.red }]}>{choiceError}</Text> : null}
                </View>
              ) : null}
              {order.groups.map((group) => (
                <View key={group.farmName} style={{ marginTop: 28 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.gray }}>
                    {group.farmName.toLowerCase()} · {rememberedPickup(group.farmName.toLowerCase()) || plainTimeCopy(group.method && isHandoffId(group.method) ? `${handoffPill(group.method)} ${group.windowLabel}` : `${group.fulfillment} ${group.windowLabel}`)}
                  </Text>
                  {group.methodNote ? <Text style={{ fontFamily: 'Inter', fontSize: 13, lineHeight: 18, color: colors.ink, marginTop: 4 }}>{group.methodNote}</Text> : null}
                  {group.lines.map((line) => (
                    <View key={line.name + line.optionLabel} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 }}>
                      <Text style={{ fontFamily: 'Inter', color: colors.navy }}>{line.qty} {line.name}{line.optionLabel ? ` · ${line.optionLabel}` : ''}</Text>
                      <Text style={{ fontFamily: 'Inter', fontWeight: '600', color: colors.navy }}>{dollars(line.lineCents)}</Text>
                    </View>
                  ))}
                </View>
              ))}
              <View style={{ marginTop: 12 }}><Hair /></View>
              <Row k="to the farmers" v={dollars(order.merchandiseCents)} />
              <Row k={deliveryFeeLabel(order.route?.feeState || '', order.deliveryFeeCents)} v={dollars(order.deliveryFeeCents)} />
              <Row k="service fee" v={dollars(order.platformFeeCents)} />
              <Row k="total" v={dollars(order.totalCents)} />
              <Text style={{ fontFamily: 'Inter', color: colors.gray, marginTop: 18, textAlign: 'center' }}>
                if something's off, we'll make it right with you, then settle with that farm.
              </Text>
              <View style={{ marginTop: 24 }}>
                <PrimaryButton label="back to browse" onPress={() => router.replace('/')} />
              </View>
            </>
          ) : null}
        </View>
      </Wrap>
    </Shell>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
      <Text style={{ fontFamily: 'Inter', color: colors.gray }}>{k}</Text>
      <Text style={{ fontFamily: 'Inter', color: colors.navy }}>{v}</Text>
    </View>
  );
}

const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 10 };
const choice = { fontFamily: 'Inter' as const, fontSize: 14, fontWeight: '600' as const, color: colors.navy };

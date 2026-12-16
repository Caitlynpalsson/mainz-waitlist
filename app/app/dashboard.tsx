import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Shell } from '../src/components/chrome';
import { FoodImage, PrimaryButton, Wrap } from '../src/components/ui';
import { api } from '../src/lib/api';
import { dollars } from '../src/lib/money';
import { prepareFarmerPhoto } from '../src/lib/uploadPhoto';
import type { CatalogFood, Windows } from '../src/lib/types';
import { udafType } from '../../api/src/review';
import { FARM_STEPS, farmGuideFacts } from '../../api/src/guide';
import { PayEmpty, PayRow, PaySummary, nextMondayLabel } from '../src/components/payFeed';
import { emptyHandoff, type Handoff, type HandoffId } from '../../api/src/handoff';
import { parseCutoff, storeCutoff } from '../../api/src/schedule';
import { LabeledField, ProgressBar, SwitchRow, polish } from '../src/components/polish';
import { colors, space, useLayout } from '../src/theme';
import { SubscriptionDesk } from '../src/components/subscriptionDesk';
import { pickupChoices } from '../../api/src/subscriptions';
import { usePreviewDemo } from '../src/lib/previewDemo';
import { previewDemoHost } from '../../api/src/previewHost';

type PackOrder = { id: number; shopper: string; fulfillment: string; packed: boolean; items: string };
type PackDay = { label: string; bags: number; packed: number; orders: PackOrder[] };

const TOKEN_KEY = 'mainz.farmToken';

type Owned = {
  id: number;
  name: string;
  headline: string;
  note: string;
  priceCents: number;
  unit: string;
  stockQty: number;
  active: boolean;
  farmPickupOnly?: boolean;
  needsUdaf?: boolean;
  udafOn?: boolean;
  udafLabel?: string;
  photo: string;
  photos: { role: string; photo: string; isStock: boolean }[];
};

type Me = {
  farm: {
    name: string;
    status: string;
    active: boolean;
    offersPickup: boolean;
    offersDelivery: boolean;
    pickupSummary: string;
    deliverySummary: string;
    bio: string;
    city?: string;
    profilePhoto?: string;
    bankConnected?: boolean;
    handoffs?: Handoff;
    orderCutoffRaw?: string;
    windows: Windows;
  };
  products: Owned[];
};

export default function Dashboard() {
  const params = useLocalSearchParams<{ token?: string; guide?: string }>();
  const { desktop } = useLayout();
  const [token, setToken] = useState('');
  const [draft, setDraft] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<CatalogFood[]>([]);
  const [picked, setPicked] = useState<CatalogFood | null>(null);
  const [price, setPrice] = useState('6');
  const [stock, setStock] = useState('10');
  const [varieties, setVarieties] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [orders, setOrders] = useState<{ foods: string; keepCents: number; line: string; when?: string; status?: string }[]>([]);
  const [orderNote, setOrderNote] = useState('');
  const [packDays, setPackDays] = useState<PackDay[]>([]);
  const [handoff, setHandoff] = useState<Handoff>(emptyHandoff());
  const [cutoff, setCutoff] = useState('');
  const [standTab, setStandTab] = useState<'orders' | 'payouts' | 'setup'>('orders');
  const [savingWays, setSavingWays] = useState<'idle' | 'saving' | 'saved'>('idle');
  const demo = usePreviewDemo();
  const previewHost = typeof window !== 'undefined' && previewDemoHost(window.location.hostname);

  useEffect(() => {
    const fromLink = typeof params.token === 'string' ? params.token : '';
    if (fromLink) {
      setToken(fromLink);
      setDraft(fromLink);
      AsyncStorage.setItem(TOKEN_KEY, fromLink).catch(() => undefined);
      return;
    }
    AsyncStorage.getItem(TOKEN_KEY).then((saved) => {
      if (saved) {
        setToken(saved);
        setDraft(saved);
      }
    }).catch(() => undefined);
  }, [params.token]);

  useEffect(() => {
    if (!token) return;
    api<{ orders: { foods: string; keepCents: number; line: string; when?: string; status?: string }[]; note: string }>('/api/farm/orders', { headers: { 'x-farm-token': token } })
      .then((next) => { setOrders(next.orders); setOrderNote(next.note); })
      .catch(() => setOrders([]));
    api<{ days: PackDay[] }>('/api/farm/pack', { headers: { 'x-farm-token': token } })
      .then((next) => setPackDays(next.days || []))
      .catch(() => setPackDays([]));
    api<Me>('/api/farm/me', { headers: { 'x-farm-token': token } })
      .then((data) => {
        setMe(data);
        if (data.farm.handoffs) setHandoff(data.farm.handoffs);
        setCutoff(data.farm.orderCutoffRaw || '');
        setError('');
      })
      .catch((err: Error) => {
        setMe(null);
        setError(err.message);
      });
  }, [token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api<{ foods: CatalogFood[] }>(`/api/catalog?q=${encodeURIComponent(query)}`)
        .then((data) => setFoods(data.foods))
        .catch(() => undefined);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  async function saveHandoff() {
    setMessage('');
    setSavingWays('saving');
    try {
      await api('/api/farm/me', {
        method: 'PATCH',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({ handoffs: handoff, orderCutoff: cutoff }),
      });
      setSavingWays('saved');
      setMessage('ways saved. shoppers can see them now.');
      await refresh();
      setTimeout(() => setSavingWays('idle'), 1500);
    } catch (err) {
      setSavingWays('idle');
      setMessage(err instanceof Error ? err.message : 'could not save. try again.');
    }
  }

  async function setPickupOnly(product: Owned) {
    try {
      await api(`/api/farm/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({ farmPickupOnly: !product.farmPickupOnly }),
      });
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not save.');
    }
  }

  async function togglePacked(order: PackOrder) {
    const nextPacked = !order.packed;
    setPackDays((days) => days.map((day) => {
      const orders = day.orders.map((row) => row.id === order.id ? { ...row, packed: nextPacked } : row);
      return { ...day, orders, packed: orders.filter((row) => row.packed).length };
    }));
    try {
      const next = await api<{ days: PackDay[] }>('/api/farm/pack', {
        method: 'POST',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({ orderFarmId: order.id, packed: nextPacked }),
      });
      setPackDays(next.days || []);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not save that bag.');
      const next = await api<{ days: PackDay[] }>('/api/farm/pack', { headers: { 'x-farm-token': token } }).catch(() => null);
      if (next) setPackDays(next.days || []);
    }
  }

  async function refresh() {
    const data = await api<Me>('/api/farm/me', { headers: { 'x-farm-token': token } });
    setMe(data);
  }

  async function saveFarm(patch: Record<string, unknown>) {
    setMessage('');
    try {
      await api('/api/farm/me', { method: 'PATCH', headers: { 'x-farm-token': token }, body: JSON.stringify(patch) });
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not save.');
    }
  }

  async function addFood() {
    if (!picked) return;
    const cents = Math.round(Number(price) * 100);
    setMessage('');
    try {
      await api('/api/farm/products', {
        method: 'POST',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({
          foodId: picked.id,
          priceCents: cents,
          unit: picked.unit,
          stockQty: Number(stock) || 0,
          varietyNames: varieties,
          note: '',
        }),
      });
      setPicked(null);
      setVarieties([]);
      setMessage(`${picked.name} is on your stand.`);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not add that.');
    }
  }

  async function savePrice(product: Owned, dollarsText: string, stockText: string) {
    const cents = Math.round(Number(dollarsText) * 100);
    try {
      await api(`/api/farm/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({ priceCents: cents, stockQty: Number(stockText) || 0 }),
      });
      setMessage('saved.');
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not save.');
    }
  }

  async function replacePhoto(product: Owned, role: string) {
    const prepared = await prepareFarmerPhoto();
    if (!prepared.ok) {
      if (prepared.reason) setMessage(prepared.reason);
      return;
    }
    try {
      const result = await api<{ accepted: boolean; reason?: string }>('/api/farm/products/' + product.id + '/photo', {
        method: 'POST',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({ ...prepared, role }),
      });
      setMessage(result.accepted ? 'photo updated.' : (result.reason || 'stock photo kept.'));
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not upload.');
    }
  }

  const facts = me ? farmGuideFacts({
    name: me.farm.name,
    town: me.farm.city,
    story: me.farm.bio,
    photo: me.products.some((product) => product.photos.some((photo) => !photo.isStock)) || me.farm.profilePhoto ? 'yours' : '',
    pricedProducts: me.products.filter((product) => product.priceCents > 0).length,
    bankConnected: !!me.farm.bankConnected,
    approvalStarted: me.farm.status === 'approved' || me.farm.active,
  }) : null;
  const done = facts ? Object.values(facts).filter(Boolean).length : 0;
  const nextStep = facts ? FARM_STEPS.find((step) => !facts[step.id as keyof typeof facts]) : null;
  const unpacked = packDays.reduce((sum, day) => sum + Math.max(0, day.bags - day.packed), 0);
  const pendingPay = orders.filter((order) => order.status !== 'paid').reduce((sum, order) => sum + order.keepCents, 0);
  const paidPay = orders.filter((order) => order.status === 'paid').reduce((sum, order) => sum + order.keepCents, 0);
  const schedule = !me ? '' : [
    me.farm.offersPickup && me.farm.pickupSummary ? `${me.farm.pickupSummary} pickup` : '',
    me.farm.offersDelivery && me.farm.deliverySummary ? `${me.farm.deliverySummary} delivery` : '',
  ].filter(Boolean).join(', ');
  const how = me
    ? (me.farm.offersPickup && me.farm.offersDelivery ? 'pickup and delivery' : me.farm.offersPickup ? 'pickup' : me.farm.offersDelivery ? 'delivery' : 'pickup or delivery')
    : '';

  if (demo === true || (demo === null && previewHost)) {
    return (
      <Shell top="bar" title="your farm desk">
        <View style={{ paddingHorizontal: space.l, paddingTop: desktop ? space.xl : space.l, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <SubscriptionDesk
            standalone
            token={token}
            farmName={me?.farm.name || ''}
            farmCity={me?.farm.city || ''}
            choices={me ? pickupChoices({ handoffs: handoff, windows: me.farm.windows, pickupSummary: me.farm.pickupSummary, deliverySummary: me.farm.deliverySummary }) : []}
          />
        </View>
      </Shell>
    );
  }

  return (
    <Shell top="bar" title="your stand">
      <Wrap style={{ paddingTop: desktop ? 56 : 20, paddingBottom: 120 }}>
        <View style={{ maxWidth: 420, alignSelf: 'center', width: '100%', alignItems: 'center' }}>
          {me ? (
            <>
              <Text style={farmName}>{me.farm.name.toLowerCase()}</Text>
              <View style={{ marginTop: 8, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: me.farm.active ? polish.sageBg : polish.sand }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 12, fontWeight: '600', color: me.farm.active ? polish.sage : polish.ink2 }}>
                  {me.farm.status === 'approved' ? (me.farm.active ? 'live' : 'approved, still hidden') : 'in review'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', marginTop: 16, backgroundColor: polish.sand, borderRadius: 12, padding: 4, width: '100%' }}>
                {(['orders', 'payouts', 'setup'] as const).map((item) => (
                  <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: standTab === item }} onPress={() => setStandTab(item)} style={{ flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: standTab === item ? polish.card : 'transparent' }}>
                    <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: polish.ink }}>
                      {item}{item === 'orders' && unpacked ? ` · ${unpacked}` : ''}{item === 'setup' && done < 5 ? ` ${done}/5` : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {standTab === 'orders' && done < 5 ? (
                <View style={progressCard}>
                  <Text style={packKicker}>finish setup · {done} of 5</Text>
                  <ProgressBar value={done} max={5} />
                  <Text style={packName}>{(nextStep?.action || 'you are set').toLowerCase()}</Text>
                  <Text style={packMeta}>you keep 100% of your food price.</Text>
                  <Pressable onPress={() => setStandTab('setup')} style={{ marginTop: 12, minHeight: 44, justifyContent: 'center' }}>
                    <Text style={{ fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: polish.ink }}>see all steps</Text>
                  </Pressable>
                </View>
              ) : null}
              {standTab === 'setup' ? (
              <View style={{ width: '100%', marginTop: 32, alignItems: 'stretch' }}>
                <Text style={packKicker}>how shoppers get it</Text>
                <Text style={packMeta}>turn on the ways you already do it. details can wait.</Text>
                {HANDOFF_ROWS.map((row) => {
                  const on = handoff[row.id].on;
                  return (
                    <View key={row.id} style={[methodCard, on ? { borderColor: polish.ink, borderWidth: 1.5 } : null]}>
                      <SwitchRow title={row.title} subtitle={row.subtitle} on={on} onPress={() => setHandoff(toggleOn(handoff, row.id))} />
                      {on ? row.fields.map((field) => (
                        <LabeledField
                          key={field.key}
                          label={field.label}
                          value={field.value(handoff)}
                          placeholder={field.placeholder}
                          onChangeText={(value) => setHandoff(setField(handoff, row.id, field.key, value))}
                          keyboardType={field.key === 'fee' || field.key === 'minimum' ? 'decimal-pad' : 'default'}
                        />
                      )) : null}
                      {on && row.id === 'home_delivery' ? (
                        <SwitchRow title="shoppers can leave a cooler out" subtitle="shown when the bag has cold food." on={handoff.home_delivery.cooler} onPress={() => setHandoff({ ...handoff, home_delivery: { ...handoff.home_delivery, cooler: !handoff.home_delivery.cooler } })} />
                      ) : null}
                    </View>
                  );
                })}
                <View style={methodCard}>
                  <Text style={packKicker}>order cutoff</Text>
                  <Text style={packMeta}>shoppers see this as "order by …". it applies to every day.</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                    {['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => (
                      <Pressable key={day} onPress={() => setCutoff(storeCutoff(day, cutoffTime(cutoff)))} style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: cutoffDay(cutoff) === day ? polish.ink : polish.card, borderWidth: 1, borderColor: polish.hairline }}>
                        <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: cutoffDay(cutoff) === day ? '#fff' : polish.ink }}>{day}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <LabeledField label="time" value={cutoffTime(cutoff)} placeholder="6:00 pm" onChangeText={(value) => setCutoff(storeCutoff(cutoffDay(cutoff), value))} />
                  <Text style={{ fontFamily: 'Inter', fontSize: 13, color: polish.sage, marginTop: 8 }}>shoppers will see: "{cutoff ? `order by ${cutoff}` : 'order by sun 6 pm'}"</Text>
                </View>
                {me.products.some((product) => product.farmPickupOnly) && (handoff.home_delivery.on || handoff.host_drop.on) ? (
                  <Text style={packMeta}>raw milk stays farm pickup only even with delivery on.</Text>
                ) : null}
                <View style={{ marginTop: 16 }}>
                  <PrimaryButton label={savingWays === 'saving' ? 'saving…' : savingWays === 'saved' ? 'saved' : 'save ways'} onPress={() => { void saveHandoff(); }} disabled={savingWays === 'saving'} />
                </View>
              </View>
              ) : null}
              {standTab === 'orders' ? (
              <View style={{ width: '100%', marginTop: 32, alignItems: 'stretch' }}>
                <Text style={packKicker}>pack list</Text>
                {packDays.length === 0 ? <PayEmpty text="no bags to pack yet." /> : null}
                {packDays.map((day) => (
                  <View key={day.label} style={{ marginTop: 16 }}>
                    <Text style={packDay}>{day.label} · {day.bags} bag{day.bags === 1 ? '' : 's'}</Text>
                    <View style={{ alignSelf: 'flex-start', marginTop: 8, backgroundColor: day.packed === day.bags && day.bags > 0 ? polish.sageBg : polish.ink, borderRadius: 999, paddingHorizontal: 8, minHeight: 24, justifyContent: 'center' }}>
                      <Text style={{ fontFamily: 'Inter', fontSize: 12, fontWeight: '600', color: day.packed === day.bags && day.bags > 0 ? polish.sage : '#fff' }}>{day.packed === day.bags && day.bags > 0 ? 'all packed' : `${day.packed} of ${day.bags} packed`}</Text>
                    </View>
                    <ProgressBar value={day.packed} max={day.bags} />
                    {day.orders.map((order, index) => (
                      <View key={order.id}>
                      {index === 0 || day.orders[index - 1].fulfillment !== order.fulfillment ? <Text style={[packMeta, { marginTop: 8 }]}>{order.fulfillment}</Text> : null}
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: order.packed }}
                        accessibilityLabel={`${order.packed ? 'packed' : 'not packed'}, ${order.shopper}, ${order.items}`}
                        onPress={() => { void togglePacked(order); }}
                        style={packRow}
                      >
                        <View style={[box, order.packed ? boxOn : null]}>
                          {order.packed ? <Text style={check}>✓</Text> : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[packName, order.packed ? { color: polish.ink2 } : null]}>{order.shopper}</Text>
                          <Text style={packMeta}>{order.items || 'items coming'}</Text>
                        </View>
                      </Pressable>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
              ) : null}
              {standTab === 'payouts' ? (
              <View nativeID="guide-bank" style={{ width: '100%', marginTop: 32, alignItems: 'stretch' }}>
                <PaySummary
                  label={orders.length === 0 || pendingPay > 0 ? 'coming monday' : 'paid'}
                  figure={orders.length ? dollars(pendingPay > 0 ? pendingPay : paidPay) : nextMondayLabel()}
                  money={orders.length > 0}
                  pill={me.farm.bankConnected ? 'ready' : 'bank not connected'}
                  line={orderNote || "you keep 100% of your food price. your rep's 3% comes from our cut."}
                />
                {orders.length === 0 ? <PayEmpty text="no orders yet. your first monday will show up here." /> : null}
                {orders.map((order) => (
                  <PayRow
                    key={`${order.foods}-${order.line}`}
                    initial={order.foods}
                    title={order.foods}
                    meta={`${order.when || 'monday'} · ${order.status === 'paid' ? 'paid' : 'pending'}`}
                    cents={order.keepCents}
                    pending={order.status !== 'paid'}
                  />
                ))}
              </View>
              ) : null}
              {standTab === 'setup' ? (
              <>
              <Text nativeID="guide-products" style={[kicker, { marginTop: 48 }]}>your food</Text>
              {me.products.map((product) => (
                <ProductEditor key={product.id} product={product} onSave={savePrice} onPhoto={replacePhoto} onPickupOnly={setPickupOnly} />
              ))}
              <Text style={[kicker, { marginTop: 36 }]}>add a food</Text>
              <TextInput value={query} onChangeText={setQuery} placeholder="peaches, honey, eggs" placeholderTextColor={colors.gray} style={input} />
              {foods.slice(0, 6).map((food) => (
                <Pressable key={food.id} onPress={() => { setPicked(food); setVarieties([]); }} style={{ paddingVertical: 8 }}>
                  <Text style={{ fontFamily: 'Inter', color: colors.navy, fontWeight: picked?.id === food.id ? '600' : '400', textAlign: 'center' }}>{food.name}</Text>
                  {udafType(`${food.name} ${food.category}`) ? <Text style={quiet}>needs UDAF check · stays off until the main course verifies it</Text> : null}
                </Pressable>
              ))}
              {picked ? (
                <View style={{ marginTop: 8, width: '100%', alignItems: 'center' }}>
                  <Text style={{ fontFamily: 'Inter', color: colors.navy }}>adding {picked.name}</Text>
                  <TextInput value={price} onChangeText={setPrice} placeholder="price in dollars" placeholderTextColor={colors.gray} style={input} keyboardType="decimal-pad" />
                  <TextInput value={stock} onChangeText={setStock} placeholder="how many" placeholderTextColor={colors.gray} style={input} keyboardType="number-pad" />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginTop: 16 }}>
                    {picked.varieties.map((name) => (
                      <Pressable key={name} onPress={() => setVarieties((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name])}>
                        <Text style={{ fontFamily: 'Inter', fontSize: 14, color: varieties.includes(name) ? colors.navy : colors.gray, fontWeight: varieties.includes(name) ? '600' : '400' }}>{name}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={{ marginTop: 18, width: '100%', maxWidth: 220 }}>
                    <PrimaryButton label="add it" onPress={addFood} />
                  </View>
                </View>
              ) : null}
              </>
              ) : null}
            </>
          ) : (
            <>
              <Text style={quiet}>a token from the main course opens this.</Text>
              <TextInput value={draft} onChangeText={setDraft} placeholder="farm token" placeholderTextColor={colors.gray} autoCapitalize="none" autoCorrect={false} style={input} />
              <View style={{ marginTop: 18, width: '100%', maxWidth: 220 }}>
                <PrimaryButton label="open" onPress={async () => {
                  const next = draft.trim();
                  await AsyncStorage.setItem(TOKEN_KEY, next);
                  setToken(next);
                }} />
              </View>
            </>
          )}
          {error ? <Text style={[quiet, { color: colors.red, marginTop: 16 }]}>{error}</Text> : null}
          {message ? <Text style={[quiet, { color: colors.navy, marginTop: 16 }]}>{message}</Text> : null}
          <SubscriptionDesk
            token={token}
            farmName={me?.farm.name || ''}
            farmCity={me?.farm.city || ''}
            choices={me ? pickupChoices({ handoffs: handoff, windows: me.farm.windows, pickupSummary: me.farm.pickupSummary, deliverySummary: me.farm.deliverySummary }) : []}
          />
        </View>
      </Wrap>
    </Shell>
  );
}

function ProductEditor({
  product,
  onSave,
  onPhoto,
  onPickupOnly,
}: {
  product: Owned;
  onSave: (product: Owned, price: string, stock: string) => void;
  onPhoto: (product: Owned, role: string) => void;
  onPickupOnly: (product: Owned) => void;
}) {
  const [price, setPrice] = useState((product.priceCents / 100).toFixed(2));
  const [stock, setStock] = useState(String(product.stockQty));
  return (
    <View style={{ alignItems: 'center', marginTop: 36, width: '100%' }}>
      <View style={frame}>
        <FoodImage photo={product.photo} name={product.name} width={168} height={168} />
      </View>
      <Text style={foodName}>{product.name}</Text>
      <Text style={quiet}>
        {dollars(product.priceCents, 'auto')} / {product.unit} · {product.stockQty} left{product.active ? '' : ' · off'}
      </Text>
      {product.needsUdaf ? (
        <Text style={[quiet, { color: colors.red }]}>
          {product.udafLabel || 'needs UDAF check'}{product.udafOn ? ' · on the shop' : ' · hidden until the main course verifies the document'}
        </Text>
      ) : null}
      <TextInput value={price} onChangeText={setPrice} placeholder="price" placeholderTextColor={colors.gray} style={input} keyboardType="decimal-pad" />
      <TextInput value={stock} onChangeText={setStock} placeholder="how many left" placeholderTextColor={colors.gray} style={input} keyboardType="number-pad" />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: !!product.farmPickupOnly }} onPress={() => onPickupOnly(product)} style={{ marginTop: 8 }}>
        <Text style={quiet}>{product.farmPickupOnly ? 'farm pickup only · on' : 'farm pickup only'}</Text>
        <Text style={quiet}>required for raw milk. blocks delivery and porch drops.</Text>
      </Pressable>
      <Pressable onPress={() => onSave(product, price, stock)} style={{ marginTop: 12 }}>
        <Text style={{ fontFamily: 'Inter', fontSize: 13, color: colors.navy, fontWeight: '600' }}>save</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
        {product.photos.map((photo) => (
          <Pressable key={photo.role} onPress={() => onPhoto(product, photo.role)}>
            <Text style={{ fontFamily: 'Inter', fontSize: 13, color: colors.gray }}>{photo.role}{photo.isStock ? '' : ' · yours'}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const farmName = { fontFamily: 'Inter' as const, fontSize: 28, fontWeight: '600' as const, letterSpacing: -0.6, color: colors.navy, textAlign: 'center' as const };
const statusLine = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.peri, marginTop: 10, textAlign: 'center' as const };
const kicker = { fontFamily: 'Inter' as const, fontSize: 11, fontWeight: '600' as const, letterSpacing: 1.6, textTransform: 'uppercase' as const, color: colors.navy, textAlign: 'center' as const };
const packKicker = { fontFamily: 'Inter' as const, fontSize: 11, fontWeight: '600' as const, letterSpacing: 1.6, textTransform: 'uppercase' as const, color: colors.navy, textAlign: 'left' as const };
const packDay = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy, textAlign: 'left' as const };
const packName = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy, textAlign: 'left' as const };
const packMeta = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, marginTop: 2, textAlign: 'left' as const };
const packRow = { minHeight: 64, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.hair };
const box = { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const };
const boxOn = { backgroundColor: colors.navy };
const check = { color: colors.cream, fontSize: 13, fontWeight: '700' as const, lineHeight: 16 };
const pill = { fontFamily: 'Inter' as const, fontSize: 11, color: colors.navy, backgroundColor: colors.cream, borderRadius: 999, overflow: 'hidden' as const, paddingVertical: 3, paddingHorizontal: 8 };
const foodName = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, marginTop: 14, textAlign: 'center' as const };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 4 };
const frame = { width: 168, height: 168, borderRadius: 22, overflow: 'hidden' as const, backgroundColor: colors.cream };
const input = { fontFamily: 'Inter' as const, fontSize: 15, color: colors.navy, textAlign: 'center' as const, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 10, marginTop: 8, width: '100%' as const };
const methodCard = { marginTop: 12, backgroundColor: polish.card, borderWidth: 1, borderColor: polish.hairline, borderRadius: 16, padding: 16 };
const progressCard = { width: '100%' as const, marginTop: 24, backgroundColor: polish.card, borderWidth: 1, borderColor: polish.hairline, borderRadius: 16, padding: 16, alignItems: 'flex-start' as const };

const HANDOFF_ROWS: { id: HandoffId; title: string; subtitle: string; fields: { key: string; label: string; placeholder: string; value: (handoff: Handoff) => string }[] }[] = [
  { id: 'farm_stand', title: 'farm stand', subtitle: 'shoppers stop by during set hours', fields: [
    { key: 'hours', label: 'open days and hours', placeholder: 'sat 9am–1pm', value: (row) => row.farm_stand.hours },
    { key: 'address', label: 'farm address', placeholder: '4100 S 1700 W, Spanish Fork', value: (row) => row.farm_stand.address },
    { key: 'note', label: 'directions for shoppers', placeholder: 'end of the lane, past the red barn', value: (row) => row.farm_stand.note },
  ] },
  { id: 'self_serve', title: 'self-serve fridge', subtitle: 'grab-and-go, honor system', fields: [
    { key: 'spot', label: 'where is it?', placeholder: 'porch fridge by the gate', value: (row) => row.self_serve.spot },
    { key: 'note', label: 'how do shoppers get in?', placeholder: 'code is on the lid', value: (row) => row.self_serve.note },
  ] },
  { id: 'host_drop', title: 'porch drop', subtitle: 'a neighbor host, in a set window', fields: [
    { key: 'window', label: 'drop day and window', placeholder: 'wed 2–6 pm', value: (row) => row.host_drop.window },
    { key: 'site', label: 'host area', placeholder: 'Orem, Lakeview', value: (row) => row.host_drop.site },
    { key: 'address', label: 'address, hidden until they order', placeholder: 'shown after the order', value: (row) => row.host_drop.address },
  ] },
  { id: 'market_hub', title: 'market or lot', subtitle: 'a booth or a parking-lot meetup', fields: [
    { key: 'name', label: 'where', placeholder: 'Provo Farmers Market, booth 12', value: (row) => row.market_hub.name },
    { key: 'hours', label: 'day and time', placeholder: 'sat 9am–1pm', value: (row) => row.market_hub.hours },
    { key: 'note', label: 'booth or truck', placeholder: 'look for the white tent', value: (row) => row.market_hub.note },
  ] },
  { id: 'home_delivery', title: 'home delivery', subtitle: 'you bring it to their door', fields: [
    { key: 'day', label: 'delivery day', placeholder: 'thu', value: (row) => row.home_delivery.day },
    { key: 'window', label: 'areas you deliver', placeholder: 'Spanish Fork, Payson', value: (row) => row.home_delivery.window },
    { key: 'fee', label: 'delivery fee', placeholder: '5.00', value: (row) => row.home_delivery.feeCents == null ? '' : (row.home_delivery.feeCents / 100).toFixed(2) },
    { key: 'minimum', label: 'minimum order', placeholder: 'optional', value: (row) => row.home_delivery.minimumCents == null ? '' : (row.home_delivery.minimumCents / 100).toFixed(2) },
  ] },
  { id: 'meetup', title: 'meet-up', subtitle: 'a quick handoff. you text a time.', fields: [
    { key: 'window', label: 'meet-up window or note', placeholder: "we'll text you a time", value: (row) => row.meetup.window },
  ] },
];

function cutoffDay(raw: string): string {
  const parsed = parseCutoff(raw);
  return parsed && 'weekday' in parsed ? parsed.weekday : 'sun';
}

function cutoffTime(raw: string): string {
  const parsed = parseCutoff(raw);
  return parsed && 'time' in parsed ? parsed.time : '6 pm';
}

function toggleOn(handoff: Handoff, id: HandoffId): Handoff {
  const current = handoff[id];
  return { ...handoff, [id]: { ...current, on: !current.on } };
}

function setField(handoff: Handoff, id: HandoffId, key: string, value: string): Handoff {
  if (id === 'home_delivery' && (key === 'fee' || key === 'minimum')) {
    const cents = value.trim() ? Math.round(Number(value) * 100) : null;
    const field = key === 'fee' ? 'feeCents' : 'minimumCents';
    return { ...handoff, home_delivery: { ...handoff.home_delivery, [field]: Number.isFinite(cents as number) ? cents : null } };
  }
  if (id === 'home_delivery' && key === 'cooler') return handoff;
  return { ...handoff, [id]: { ...handoff[id], [key]: value } };
}

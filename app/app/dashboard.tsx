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
import { farmGuideFacts } from '../../api/src/guide';
import { SetupGuide } from '../src/components/SetupGuide';
import { PayEmpty, PayRow, PaySummary, nextMondayLabel } from '../src/components/payFeed';
import { emptyHandoff, type Handoff, type HandoffId } from '../../api/src/handoff';
import { colors, useLayout } from '../src/theme';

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
    try {
      await api('/api/farm/me', {
        method: 'PATCH',
        headers: { 'x-farm-token': token },
        body: JSON.stringify({ handoffs: handoff, orderCutoff: cutoff }),
      });
      setMessage('saved.');
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'could not save.');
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

  const pendingPay = orders.filter((order) => order.status !== 'paid').reduce((sum, order) => sum + order.keepCents, 0);
  const paidPay = orders.filter((order) => order.status === 'paid').reduce((sum, order) => sum + order.keepCents, 0);
  const schedule = !me ? '' : [
    me.farm.offersPickup && me.farm.pickupSummary ? `${me.farm.pickupSummary} pickup` : '',
    me.farm.offersDelivery && me.farm.deliverySummary ? `${me.farm.deliverySummary} delivery` : '',
  ].filter(Boolean).join(', ');
  const how = me
    ? (me.farm.offersPickup && me.farm.offersDelivery ? 'pickup and delivery' : me.farm.offersPickup ? 'pickup' : me.farm.offersDelivery ? 'delivery' : 'pickup or delivery')
    : '';

  return (
    <Shell top="bar" title="your stand">
      <Wrap style={{ paddingTop: desktop ? 56 : 20, paddingBottom: 120 }}>
        <View style={{ maxWidth: 420, alignSelf: 'center', width: '100%', alignItems: 'center' }}>
          {me ? (
            <>
              <Text style={farmName}>{me.farm.name.toLowerCase()}</Text>
              <Text style={statusLine}>{me.farm.status === 'approved' ? (me.farm.active ? 'on the shop' : 'approved, still hidden') : 'in review'}</Text>
              {(!me.products.length || !(me.farm.offersPickup || me.farm.offersDelivery) || !me.farm.bankConnected) ? (
                <View style={{ width: '100%', marginTop: 22, padding: 16, borderRadius: 18, backgroundColor: colors.cream }}>
                  <Text style={farmName}>let's finish your stand</Text>
                  {!me.products.length ? <Text style={quiet}>add the foods and prices you sell.</Text> : null}
                  {!(me.farm.offersPickup || me.farm.offersDelivery) ? <Text style={quiet}>pick pickup days, delivery days, or both.</Text> : null}
                  {!me.farm.bankConnected ? <Text style={quiet}>connect your bank when you're ready. or ask for a check.</Text> : null}
                </View>
              ) : null}
              <View style={{ width: '100%', marginTop: 28, alignItems: 'stretch' }}>
                <Text style={packKicker}>how shoppers get it</Text>
                <Text style={packMeta}>turn on one or more. details can wait.</Text>
                {HANDOFF_ROWS.map((row) => {
                  const on = handoff[row.id].on;
                  return (
                    <View key={row.id} style={{ marginTop: 12 }}>
                      <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} onPress={() => setHandoff(toggleOn(handoff, row.id))}>
                        <Text style={{ fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: on ? colors.navy : colors.gray, textAlign: 'left' }}>{on ? 'on · ' : ''}{row.title}</Text>
                      </Pressable>
                      {on && row.id === 'home_delivery' ? (
                        <Pressable onPress={() => setHandoff({ ...handoff, home_delivery: { ...handoff.home_delivery, cooler: !handoff.home_delivery.cooler } })}>
                          <Text style={packMeta}>{handoff.home_delivery.cooler ? 'on · leave a cooler in a shady spot' : 'remind them to leave a cooler out'}</Text>
                        </Pressable>
                      ) : null}
                      {on ? row.fields.map((field) => (
                        <TextInput
                          key={field.key}
                          value={field.value(handoff)}
                          onChangeText={(value) => setHandoff(setField(handoff, row.id, field.key, value))}
                          placeholder={field.placeholder}
                          placeholderTextColor={colors.gray}
                          style={fieldInput}
                        />
                      )) : null}
                    </View>
                  );
                })}
                <TextInput value={cutoff} onChangeText={setCutoff} placeholder="order cutoff, like sun 6 pm" placeholderTextColor={colors.gray} style={fieldInput} />
                <View style={{ marginTop: 12 }}>
                  <PrimaryButton label="save ways" onPress={() => { void saveHandoff(); }} />
                </View>
              </View>
              <View style={{ width: '100%', marginTop: 28, alignItems: 'stretch' }}>
                <Text style={packKicker}>pack list</Text>
                {packDays.length === 0 ? <PayEmpty text="no bags to pack yet." /> : null}
                {packDays.map((day) => (
                  <View key={day.label} style={{ marginTop: 16 }}>
                    <Text style={packDay}>{day.label} · {day.bags} bag{day.bags === 1 ? '' : 's'}</Text>
                    <Text style={packMeta}>{day.packed} of {day.bags} packed</Text>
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
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={packName}>{order.shopper}</Text>
                            <Text style={pill}>{order.fulfillment}</Text>
                          </View>
                          <Text style={packMeta}>{order.items || 'items coming'}</Text>
                        </View>
                      </Pressable>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
              <View nativeID="guide-bank" style={{ width: '100%', marginTop: 36, alignItems: 'stretch' }}>
                <PaySummary
                  label={orders.length === 0 || pendingPay > 0 ? 'coming monday' : 'paid'}
                  figure={orders.length ? dollars(pendingPay > 0 ? pendingPay : paidPay) : nextMondayLabel()}
                  money={orders.length > 0}
                  pill={me.farm.bankConnected ? 'every monday' : 'connect bank'}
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
              <Pressable onPress={() => saveFarm({ offersPickup: !me.farm.offersPickup })}>
                <Text style={[quiet, { marginTop: 22 }]}>{how}</Text>
              </Pressable>
              <Pressable onPress={() => saveFarm({ offersDelivery: !me.farm.offersDelivery })}>
                {schedule ? <Text style={quiet}>{schedule}</Text> : null}
              </Pressable>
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
        </View>
      </Wrap>
      {me && token ? (
        <SetupGuide
          audience="farm"
          accountId={token}
          facts={farmGuideFacts({
            name: me.farm.name,
            town: me.farm.city,
            story: me.farm.bio,
            photo: me.products.some((product) => product.photos.some((photo) => !photo.isStock)) || me.farm.profilePhoto ? 'yours' : '',
            pricedProducts: me.products.filter((product) => product.priceCents > 0).length,
            bankConnected: !!me.farm.bankConnected,
            approvalStarted: me.farm.status === 'approved' || me.farm.active,
          })}
          hrefFor={(stepId) => `/dashboard?guide=${stepId}`}
        />
      ) : null}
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
const packRow = { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.hair };
const box = { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, marginTop: 1 };
const boxOn = { backgroundColor: colors.navy };
const check = { color: colors.cream, fontSize: 13, fontWeight: '700' as const, lineHeight: 16 };
const pill = { fontFamily: 'Inter' as const, fontSize: 11, color: colors.navy, backgroundColor: colors.cream, borderRadius: 999, overflow: 'hidden' as const, paddingVertical: 3, paddingHorizontal: 8 };
const foodName = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, marginTop: 14, textAlign: 'center' as const };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 4 };
const frame = { width: 168, height: 168, borderRadius: 22, overflow: 'hidden' as const, backgroundColor: colors.cream };
const input = { fontFamily: 'Inter' as const, fontSize: 15, color: colors.navy, textAlign: 'center' as const, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 10, marginTop: 8, width: '100%' as const };
const fieldInput = { fontFamily: 'Inter' as const, fontSize: 14, color: colors.navy, textAlign: 'left' as const, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 8, marginTop: 4, width: '100%' as const };

const HANDOFF_ROWS: { id: HandoffId; title: string; fields: { key: string; placeholder: string; value: (handoff: Handoff) => string }[] }[] = [
  { id: 'farm_stand', title: 'farm stand', fields: [
    { key: 'hours', placeholder: 'hours, like wed-sat 10-6', value: (row) => row.farm_stand.hours },
    { key: 'address', placeholder: 'address', value: (row) => row.farm_stand.address },
    { key: 'note', placeholder: 'where to go', value: (row) => row.farm_stand.note },
  ] },
  { id: 'self_serve', title: 'self-serve fridge', fields: [
    { key: 'spot', placeholder: 'spot', value: (row) => row.self_serve.spot },
    { key: 'note', placeholder: 'how to open it', value: (row) => row.self_serve.note },
  ] },
  { id: 'host_drop', title: 'porch drop', fields: [
    { key: 'site', placeholder: 'host name', value: (row) => row.host_drop.site },
    { key: 'window', placeholder: 'wed 2-6 pm', value: (row) => row.host_drop.window },
    { key: 'address', placeholder: 'address, shown after they order', value: (row) => row.host_drop.address },
  ] },
  { id: 'market_hub', title: 'market or lot', fields: [
    { key: 'name', placeholder: 'market or lot', value: (row) => row.market_hub.name },
    { key: 'hours', placeholder: 'day and hours', value: (row) => row.market_hub.hours },
    { key: 'note', placeholder: 'booth or truck', value: (row) => row.market_hub.note },
  ] },
  { id: 'home_delivery', title: 'home delivery', fields: [
    { key: 'day', placeholder: 'zone day', value: (row) => row.home_delivery.day },
    { key: 'window', placeholder: 'window', value: (row) => row.home_delivery.window },
    { key: 'fee', placeholder: 'delivery fee in dollars, blank keeps $5', value: (row) => row.home_delivery.feeCents == null ? '' : (row.home_delivery.feeCents / 100).toFixed(2) },
    { key: 'minimum', placeholder: 'minimum in dollars, optional', value: (row) => row.home_delivery.minimumCents == null ? '' : (row.home_delivery.minimumCents / 100).toFixed(2) },
  ] },
  { id: 'meetup', title: 'meet-up', fields: [
    { key: 'window', placeholder: "short window, or we'll text a time", value: (row) => row.meetup.window },
  ] },
];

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

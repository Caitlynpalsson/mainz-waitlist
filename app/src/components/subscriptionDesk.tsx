import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PrimaryButton, Segment } from './ui';
import { DemoChip, PillField, useScrollForm } from './pillField';
import { usePreviewDemo } from '../lib/previewDemo';
import {
  loadFarmer,
  prefillFromDemand,
  saveOffer,
  setOfferPaused,
  type FarmerView,
  type OfferCard,
} from '../lib/subscriptionClient';
import { countsTowardShare, subscribeLine, type PickupChoice, type PickupGroup } from '../../../api/src/subscriptions';
import { color, radius, space, type as typeScale } from '../theme';

const EMPTY = { item: '', description: '', unit: 'dozen', price: '', cadence: 'weekly', spotCap: '20', choice: 0 };

export function SubscriptionDesk({
  token,
  farmName,
  farmCity = '',
  choices,
  standalone = false,
}: {
  token: string;
  farmName: string;
  farmCity?: string;
  choices: PickupChoice[];
  standalone?: boolean;
}) {
  const demo = usePreviewDemo();
  const [view, setView] = useState<FarmerView | null>(null);
  const [hidden, setHidden] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const farm = { name: farmName || (demo ? '87 Farms' : ''), city: farmCity, slug: farmName ? '' : '87-farms' };
  const spots = choices.length ? choices : [
    { id: 'farm_stand', day: 'sat', label: 'sat · the farm' },
    { id: 'home_delivery', day: 'wed', label: 'wed · delivery' },
  ];
  useScrollForm(open, 'subscription-offer-submit');

  async function refresh() {
    if (demo === null) return;
    if (!demo && !token) return;
    try {
      const next = await loadFarmer(!!demo, { name: farm.name, city: farm.city, slug: farm.slug }, token);
      setView(next);
      setHidden(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/404|not found/i.test(message)) setHidden(true);
      else setNote(message || 'could not load subscriptions.');
    }
  }

  useEffect(() => {
    if (demo === null) return undefined;
    if (!demo && !token) return undefined;
    let cancel = false;
    loadFarmer(!!demo, { name: farm.name, city: farm.city, slug: farm.slug }, token)
      .then((next) => { if (!cancel) setView(next); })
      .catch((error: Error) => {
        if (cancel) return;
        if (/404|not found/i.test(error.message)) setHidden(true);
      });
    return () => { cancel = true; };
  }, [demo, token, farm.name, farm.city, farm.slug]);

  if (demo === null || hidden) return null;
  if (!demo && !token) return null;

  const choice = spots[Math.min(form.choice, spots.length - 1)];
  const shownName = (farm.name || '87 farms').toLowerCase();

  async function publish() {
    setBusy(true);
    setNote('');
    try {
      const dollars = Math.round(Number(form.price) * 100);
      const message = await saveOffer(!!demo, { name: farm.name, city: farm.city, slug: farm.slug }, token, {
        item: form.item,
        description: form.description,
        unit: form.unit,
        priceCents: dollars,
        cadence: form.cadence,
        handoffId: choice.id,
        pickupDay: choice.day,
        pickupLabel: choice.label,
        spotCap: Number(form.spotCap),
      });
      setNote(message);
      setOpen(false);
      setForm(EMPTY);
      await refresh();
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'could not save.');
    } finally {
      setBusy(false);
    }
  }

  async function pause(offer: OfferCard) {
    try {
      await setOfferPaused(!!demo, { name: farm.name, slug: farm.slug }, token, offer.id, !offer.paused);
      await refresh();
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'could not save.');
    }
  }

  function openOffer(prefill?: ReturnType<typeof prefillFromDemand>) {
    setForm(prefill ? { ...EMPTY, ...prefill, price: '' } : EMPTY);
    setOpen(true);
  }

  return (
    <View style={{ width: '100%', paddingBottom: space.l }}>
      {standalone ? (
        <View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={title}>your farm desk</Text>
            {demo ? <DemoChip /> : null}
          </View>
          <Text style={farmLine}>{shownName}</Text>
          <Text style={intro}>see your subscribers, what to pack, and what people near you want.</Text>
        </View>
      ) : demo ? <DemoChip /> : null}

      <Text style={section}>your subscriptions</Text>
      <Text style={helper}>shoppers pay automatically each week. you just pack and hand off.</Text>
      {(view?.offers || []).map((offer) => {
        const packing = packingFor(view?.pickups || [], offer.id);
        const filled = packing.length;
        const left = Math.max(0, offer.spotCap - filled);
        const width = offer.spotCap > 0 ? Math.min(100, (filled / offer.spotCap) * 100) : 0;
        const shareLine = subscribeLine({ ...offer, spotsLeft: left });
        return (
          <View key={offer.id} style={card}>
            <Text style={foodName}>{offer.item}</Text>
            <Text style={helperLeft}>{shareLine}</Text>
            <Text style={helperLeft}>{offer.pickupLabel}{offer.paused ? ' · paused' : ''}</Text>
            <View style={barTrack}>
              <View style={{ width: `${width}%`, height: 8, borderRadius: radius.control, backgroundColor: color.navy }} />
            </View>
            <Text style={helperLeft}>{filled} of {offer.spotCap} spots filled</Text>
            <Pressable accessibilityRole="button" onPress={() => { void pause(offer); }} style={textPill}>
              <Text style={textPillLabel}>{offer.paused ? 'resume offer' : 'pause offer'}</Text>
            </Pressable>
          </View>
        );
      })}
      {open ? (
        <View nativeID="subscription-offer-form" style={card}>
          <PillField label="item" value={form.item} onChangeText={(item) => setForm({ ...form, item })} placeholder="eggs" />
          <PillField label="description" value={form.description} onChangeText={(description) => setForm({ ...form, description })} placeholder="eggs from the farm" />
          <PillField label="size or unit" value={form.unit} onChangeText={(unit) => setForm({ ...form, unit })} placeholder="dozen" />
          <PillField label="price per delivery" value={form.price} onChangeText={(price) => setForm({ ...form, price })} placeholder="7" keyboardType="decimal-pad" />
          <View style={{ marginTop: space.m }}>
            <Segment value={form.cadence} onChange={(cadence) => setForm({ ...form, cadence })} options={[{ value: 'weekly', label: 'weekly' }, { value: 'biweekly', label: 'every 2 weeks' }]} />
          </View>
          <Text style={[helperLeft, { marginTop: space.m }]}>pickup or delivery</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.s }}>
            {spots.map((spot, index) => (
              <Pressable key={spot.label} accessibilityRole="button" onPress={() => setForm({ ...form, choice: index })} style={[chip, form.choice === index ? chipOn : null]}>
                <Text style={{ fontFamily: 'Inter', fontSize: 14, lineHeight: 20, fontWeight: '600', color: form.choice === index ? color.white : color.navy }}>{spot.label}</Text>
              </Pressable>
            ))}
          </View>
          <PillField label="spot cap" value={form.spotCap} onChangeText={(spotCap) => setForm({ ...form, spotCap })} placeholder="20" keyboardType="number-pad" />
          <View nativeID="subscription-offer-submit" style={{ marginTop: space.m }}>
            <PrimaryButton label={busy ? 'saving…' : 'save subscription'} disabled={busy} onPress={() => { void publish(); }} />
          </View>
        </View>
      ) : (
        <View style={{ marginTop: space.m }}>
          <PrimaryButton label="add a subscription" onPress={() => openOffer()} />
        </View>
      )}

      {(view?.pickups || []).map((pickup) => <PackDay key={pickup.cycle} pickup={pickup} />)}

      <Text style={section}>what people near you want</Text>
      <Text style={helper}>shoppers asked for these. offer one and they'll hear from us first.</Text>
      {(view?.demand || []).length === 0 ? <Text style={helper}>no requests nearby yet.</Text> : null}
      {(view?.demand || []).map((row) => (
        <View key={`${row.food}-${row.area}`} style={card}>
          <Text style={foodName}>{row.food}</Text>
          <Text style={helperLeft}>{demandBlurb(row)}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => openOffer(prefillFromDemand(row))}
            style={offerPill}
          >
            <Text style={offerPillLabel}>offer this</Text>
          </Pressable>
        </View>
      ))}
      {note ? <Text style={helper}>{note}</Text> : null}
    </View>
  );
}

function packingFor(pickups: PickupGroup[], offerId: number) {
  const upcoming = pickups[0];
  return (upcoming?.rows || []).filter((row) => row.offerId === offerId && countsTowardShare(row.status));
}

function PackDay({ pickup }: { pickup: PickupGroup }) {
  const packing = pickup.rows.filter((row) => countsTowardShare(row.status));
  const totals = packTotals(packing);
  return (
    <View style={{ marginTop: space.xl }}>
      <Text style={section}>to pack for {pickup.date}</Text>
      <Text style={helper}>everyone subscribed for this pickup.</Text>
      {totals.length ? <Text style={total}>{totals.join(', ')}</Text> : <Text style={helper}>nothing to pack this pickup.</Text>}
      {packing.map((row) => (
        <View key={row.publicId} style={packRow}>
          <View style={{ flex: 1 }}>
            <Text style={packName}>{row.name}</Text>
            <Text style={helperLeft}>{row.qty} {row.unit} {row.item}</Text>
          </View>
          {row.status !== 'active' ? <Text style={helperLeft}>{row.status}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function packTotals(rows: PickupGroup['rows']): string[] {
  const map = new Map<string, { qty: number; unit: string; item: string }>();
  for (const row of rows) {
    const key = `${row.unit}|${row.item}`;
    const current = map.get(key) || { qty: 0, unit: row.unit, item: row.item };
    current.qty += row.qty;
    map.set(key, current);
  }
  return [...map.values()].map((row) => `${row.qty} ${row.unit} ${row.item}`);
}

function demandBlurb(row: { people: number; area: string; wouldSubscribe: number }): string {
  const people = row.people === 1 ? '1 person' : `${row.people} people`;
  const subscribe = row.wouldSubscribe === 1 ? '1 would subscribe' : `${row.wouldSubscribe} would subscribe`;
  return `${people} near ${row.area}, ${subscribe}`;
}

const title = { fontFamily: 'Inter' as const, ...typeScale.title, color: color.navy };
const farmLine = { fontFamily: 'Inter' as const, ...typeScale.heading, color: color.navy, marginTop: space.s };
const intro = { fontFamily: 'Inter' as const, ...typeScale.body, color: color.slate, marginTop: space.s };
const section = { fontFamily: 'Inter' as const, ...typeScale.heading, color: color.navy, marginTop: space.xl };
const helper = { fontFamily: 'Inter' as const, ...typeScale.small, color: color.slate, marginTop: space.s };
const helperLeft = { fontFamily: 'Inter' as const, ...typeScale.small, color: color.slate, marginTop: 6 };
const foodName = { fontFamily: 'Inter' as const, fontSize: 22, lineHeight: 28, fontWeight: '600' as const, color: color.navy };
const total = { fontFamily: 'Inter' as const, ...typeScale.body, fontWeight: '600' as const, color: color.navy, marginTop: space.m };
const card = { backgroundColor: color.cream, borderRadius: radius.surface, padding: space.m, marginTop: space.m };
const barTrack = { height: 8, borderRadius: radius.control, backgroundColor: color.white, marginTop: space.m, overflow: 'hidden' as const };
const packRow = { flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: 12, borderTopWidth: 1, borderTopColor: color.line, marginTop: space.s };
const packName = { fontFamily: 'Inter' as const, ...typeScale.body, fontWeight: '600' as const, color: color.navy };
const textPill = { alignSelf: 'flex-start' as const, minHeight: 48, marginTop: space.m, paddingHorizontal: 16, borderRadius: radius.control, borderWidth: 1, borderColor: color.navy, justifyContent: 'center' as const };
const textPillLabel = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: color.navy };
const offerPill = { alignSelf: 'flex-start' as const, minHeight: 48, marginTop: space.m, paddingHorizontal: 16, borderRadius: radius.control, backgroundColor: color.navy, justifyContent: 'center' as const };
const offerPillLabel = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: color.white };
const chip = { minHeight: 48, paddingHorizontal: 16, borderRadius: radius.control, borderWidth: 1, borderColor: color.line, backgroundColor: color.white, alignItems: 'center' as const, justifyContent: 'center' as const };
const chipOn = { backgroundColor: color.navy, borderColor: color.navy };

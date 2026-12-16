import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LabeledField } from './polish';
import { PrimaryButton, Segment } from './ui';
import { usePreviewDemo } from '../lib/previewDemo';
import {
  loadFarmer,
  prefillFromDemand,
  saveOffer,
  setOfferPaused,
  type FarmerView,
  type OfferCard,
} from '../lib/subscriptionClient';
import type { PickupChoice } from '../../../api/src/subscriptions';
import { colors } from '../theme';

const EMPTY = { item: '', description: '', unit: 'dozen', price: '', cadence: 'weekly', spotCap: '20', choice: 0 };

export function SubscriptionDesk({
  token,
  farmName,
  farmCity = '',
  choices,
}: {
  token: string;
  farmName: string;
  farmCity?: string;
  choices: PickupChoice[];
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

  return (
    <View style={{ width: '100%', marginTop: 28 }}>
      <Text style={kicker}>subscriptions</Text>
      {demo ? <Text style={quiet}>preview demo. no charge. sample farmer: {(farm.name || '87 farms').toLowerCase()}.</Text> : null}
      {(view?.offers || []).map((offer) => (
        <View key={offer.id} style={card}>
          <Text style={body}>{offer.line}</Text>
          <Text style={quiet}>{offer.pickupLabel}{offer.paused ? ' · paused' : ''}</Text>
          <Pressable accessibilityRole="button" onPress={() => { void pause(offer); }} style={hit}>
            <Text style={action}>{offer.paused ? 'resume offer' : 'pause offer'}</Text>
          </Pressable>
        </View>
      ))}
      {(view?.pickups || []).map((pickup) => (
        <View key={pickup.cycle} style={{ marginTop: 16 }}>
          <Text style={day}>{pickup.date}</Text>
          {pickup.rows.map((row) => (
            <Text key={row.publicId} style={person}>{row.name} · {row.item} · {row.qty} · {row.status}</Text>
          ))}
        </View>
      ))}
      <Text style={[kicker, { marginTop: 28 }]}>requests near you</Text>
      {(view?.demand || []).length === 0 ? <Text style={quiet}>no requests nearby yet.</Text> : null}
      {(view?.demand || []).map((row) => (
        <View key={`${row.food}-${row.area}`} style={card}>
          <Text style={body}>{row.line}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const prefill = prefillFromDemand(row);
              setForm({ ...EMPTY, ...prefill, price: '' });
              setOpen(true);
            }}
            style={hit}
          >
            <Text style={action}>offer this as a subscription</Text>
          </Pressable>
        </View>
      ))}
      {open ? (
        <View style={card}>
          <LabeledField label="item" value={form.item} onChangeText={(item) => setForm({ ...form, item })} placeholder="eggs" />
          <LabeledField label="description" value={form.description} onChangeText={(description) => setForm({ ...form, description })} placeholder="eggs from the farm" />
          <LabeledField label="size or unit" value={form.unit} onChangeText={(unit) => setForm({ ...form, unit })} placeholder="dozen" />
          <LabeledField label="price per delivery" value={form.price} onChangeText={(price) => setForm({ ...form, price })} placeholder="7" keyboardType="decimal-pad" />
          <View style={{ marginTop: 12 }}>
            <Segment value={form.cadence} onChange={(cadence) => setForm({ ...form, cadence })} options={[{ value: 'weekly', label: 'weekly' }, { value: 'biweekly', label: 'every 2 weeks' }]} />
          </View>
          <Text style={[quiet, { textAlign: 'left' }]}>pickup or delivery</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {spots.map((spot, index) => (
              <Pressable key={spot.label} accessibilityRole="button" onPress={() => setForm({ ...form, choice: index })} style={[chip, form.choice === index ? chipOn : null]}>
                <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: form.choice === index ? colors.white : colors.navy }}>{spot.label}</Text>
              </Pressable>
            ))}
          </View>
          <LabeledField label="spot cap" value={form.spotCap} onChangeText={(spotCap) => setForm({ ...form, spotCap })} placeholder="20" keyboardType="number-pad" />
          <View style={{ marginTop: 16 }}>
            <PrimaryButton label={busy ? 'saving…' : 'save subscription'} disabled={busy} onPress={() => { void publish(); }} />
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 16 }}>
          <PrimaryButton label="add a subscription" onPress={() => setOpen(true)} />
        </View>
      )}
      {(view?.notices || []).map((line) => <Text key={line} style={quiet}>{line}</Text>)}
      {note ? <Text style={quiet}>{note}</Text> : null}
    </View>
  );
}

const kicker = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.4, color: colors.navy, textAlign: 'center' as const };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 8 };
const body = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.navy };
const day = { fontFamily: 'Inter' as const, fontSize: 14, fontWeight: '600' as const, color: colors.navy, marginTop: 8 };
const person = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 4 };
const action = { fontFamily: 'Inter' as const, fontSize: 14, fontWeight: '600' as const, color: colors.navy };
const hit = { minHeight: 44, justifyContent: 'center' as const, marginTop: 4 };
const card = { backgroundColor: colors.cream, borderRadius: 22, padding: 16, marginTop: 12 };
const chip = { minHeight: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.hair, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const };
const chipOn = { backgroundColor: colors.navy, borderColor: colors.navy };

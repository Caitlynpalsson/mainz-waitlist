import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PrimaryButton } from './ui';
import { DemoChip, PillField, useScrollForm } from './pillField';
import { usePreviewDemo } from '../lib/previewDemo';
import { sendFoodRequest } from '../lib/subscriptionClient';
import { color, radius, space } from '../theme';

export function RequestFood({ prominent = false }: { prominent?: boolean }) {
  const demo = usePreviewDemo();
  const [open, setOpen] = useState(false);
  const [food, setFood] = useState('');
  const [amount, setAmount] = useState('');
  const [often, setOften] = useState('');
  const [area, setArea] = useState('');
  const [email, setEmail] = useState('');
  const [subscribe, setSubscribe] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const show = open || prominent;
  useScrollForm(show, 'request-food-form');

  async function submit() {
    if (demo === null) return;
    setBusy(true);
    setNote('');
    try {
      await sendFoodRequest(!!demo, { food, amount, cadence: often, area, email, wouldSubscribe: subscribe });
      setNote(demo ? 'saved. farms near you can see the ask.' : 'saved. farms near you can see the ask.');
      setFood('');
      setAmount('');
      setOften('');
      setArea('');
      setEmail('');
      setSubscribe(false);
      setOpen(false);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View nativeID="request-food-form" style={{ width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: space.l }}>
      <Pressable accessibilityRole="button" onPress={() => setOpen((value) => !value)} style={{ minHeight: 48, justifyContent: 'center' }}>
        <Text style={{ fontFamily: 'Inter', fontSize: 16, lineHeight: 24, fontWeight: '600', color: color.navy, textAlign: 'center' }}>can't find it? request it</Text>
      </Pressable>
      {show ? (
        <View style={card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={kicker}>request a food</Text>
            {demo ? <DemoChip /> : null}
          </View>
          <PillField label="what food" value={food} onChangeText={setFood} placeholder="duck eggs" />
          <PillField label="how much" value={amount} onChangeText={setAmount} placeholder="a dozen" />
          <PillField label="how often" value={often} onChangeText={setOften} placeholder="every week" />
          <PillField label="pickup area or zip" value={area} onChangeText={setArea} placeholder="provo or 84601" />
          <PillField label="email" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: subscribe }}
            onPress={() => setSubscribe((value) => !value)}
            style={{ minHeight: 48, marginTop: space.m, flexDirection: 'row', alignItems: 'center', gap: 10 }}
          >
            <View style={[box, subscribe ? boxOn : null]} />
            <Text style={{ flex: 1, fontFamily: 'Inter', fontSize: 16, lineHeight: 24, color: color.navy }}>i'd subscribe if a farm offers this</Text>
          </Pressable>
          <View style={{ marginTop: space.m }}>
            <PrimaryButton label={busy ? 'saving…' : 'send the request'} disabled={busy || demo === null} onPress={() => { void submit(); }} />
          </View>
        </View>
      ) : null}
      {note ? <Text style={quiet}>{note}</Text> : null}
    </View>
  );
}

const card = { backgroundColor: color.cream, borderRadius: radius.surface, padding: space.m, marginTop: space.s };
const kicker = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: color.navy };
const box = { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: color.navy };
const boxOn = { backgroundColor: color.navy };
const quiet = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: color.slate, textAlign: 'center' as const, marginTop: space.s };

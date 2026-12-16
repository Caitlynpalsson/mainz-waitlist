import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LabeledField } from './polish';
import { PrimaryButton } from './ui';
import { usePreviewDemo } from '../lib/previewDemo';
import { sendFoodRequest } from '../lib/subscriptionClient';
import { colors } from '../theme';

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

  async function submit() {
    if (demo === null) return;
    setBusy(true);
    setNote('');
    try {
      await sendFoodRequest(!!demo, { food, amount, cadence: often, area, email, wouldSubscribe: subscribe });
      setNote(demo ? 'saved. farms near you can see the ask. preview demo.' : 'saved. farms near you can see the ask.');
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
    <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: 28 }}>
      <Pressable accessibilityRole="button" onPress={() => setOpen((value) => !value)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: colors.navy, textAlign: 'center' }}>can't find it? request it</Text>
      </Pressable>
      {show ? (
        <View style={card}>
          <LabeledField label="what food" value={food} onChangeText={setFood} placeholder="duck eggs" />
          <LabeledField label="how much" value={amount} onChangeText={setAmount} placeholder="a dozen" />
          <LabeledField label="how often" value={often} onChangeText={setOften} placeholder="every week" />
          <LabeledField label="pickup area or zip" value={area} onChangeText={setArea} placeholder="provo or 84601" />
          <LabeledField label="email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: subscribe }}
            onPress={() => setSubscribe((value) => !value)}
            style={{ minHeight: 44, marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}
          >
            <View style={[box, subscribe ? boxOn : null]} />
            <Text style={{ flex: 1, fontFamily: 'Inter', fontSize: 14, lineHeight: 20, color: colors.navy }}>i'd subscribe if a farm offers this</Text>
          </Pressable>
          <View style={{ marginTop: 16 }}>
            <PrimaryButton label={busy ? 'saving…' : 'send the request'} disabled={busy || demo === null} onPress={() => { void submit(); }} />
          </View>
          {demo ? <Text style={quiet}>preview demo</Text> : null}
        </View>
      ) : null}
      {note ? <Text style={quiet}>{note}</Text> : null}
    </View>
  );
}

const card = { backgroundColor: colors.cream, borderRadius: 22, padding: 18, marginTop: 8 };
const box = { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.navy };
const boxOn = { backgroundColor: colors.navy };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.ink, textAlign: 'center' as const, marginTop: 10 };

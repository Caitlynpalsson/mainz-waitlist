import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Hair } from './ui';
import { DemoChip, PillField } from './pillField';
import { usePreviewDemo } from '../lib/previewDemo';
import { changeSub, demoNotices, loadMine, openPortal, saveShopperEmail, shopperEmail, type MineCard } from '../lib/subscriptionClient';
import { color, radius, space } from '../theme';

export function MySubscriptions() {
  const demo = usePreviewDemo();
  const [email, setEmail] = useState('');
  const [rows, setRows] = useState<MineCard[]>([]);
  const [note, setNote] = useState('');
  const [notices, setNotices] = useState<string[]>([]);

  async function refresh(who: string, isDemo: boolean) {
    const next = await loadMine(isDemo, who);
    setRows(next);
    if (isDemo) setNotices(demoNotices().filter((line) => !line.includes('you are next')));
  }

  useEffect(() => {
    if (demo === null) return undefined;
    const saved = shopperEmail();
    setEmail(saved);
    if (!saved) return undefined;
    let cancel = false;
    loadMine(demo, saved).then((next) => { if (!cancel) setRows(next); }).catch(() => undefined);
    if (demo) setNotices(demoNotices().filter((line) => !line.includes('you are next')));
    return () => { cancel = true; };
  }, [demo]);

  if (demo === null) return null;
  if (!demo && !rows.length && !email) return null;

  async function run(action: 'skip' | 'pause' | 'resume' | 'cancel', row: MineCard) {
    setNote('');
    try {
      const message = await changeSub(!!demo, action, row.publicId, email);
      setNote(message);
      await refresh(email, !!demo);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'try again.');
    }
  }

  return (
    <View style={{ width: '100%', marginBottom: space.l }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={title}>my subscriptions</Text>
        {demo ? <DemoChip /> : null}
      </View>
      <PillField
        label="email"
        value={email}
        onChangeText={setEmail}
        onBlur={() => {
          saveShopperEmail(email);
          void refresh(email.trim().toLowerCase(), !!demo);
        }}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      {rows.length === 0 ? <Text style={quiet}>no subscriptions on this email yet.</Text> : null}
      {rows.map((row) => (
        <View key={row.publicId} style={card}>
          <Text style={name}>{row.farmName.toLowerCase()}</Text>
          <Text style={body}>{row.line}</Text>
          <Text style={quiet}>{row.detail} · qty {row.qty}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.s }}>
            <Mini label="skip next" onPress={() => { void run('skip', row); }} />
            <Mini label={row.status === 'paused' || row.detail === 'paused' ? 'resume' : 'pause'} onPress={() => { void run(row.status === 'paused' || row.detail === 'paused' ? 'resume' : 'pause', row); }} />
            <Mini label="cancel" onPress={() => { void run('cancel', row); }} />
            {demo ? null : <Mini label="billing" onPress={() => { void openPortal(false, row.publicId, email).then((url) => { if (url && typeof window !== 'undefined') window.location.assign(url); }); }} />}
          </View>
        </View>
      ))}
      {notices.map((line) => <Text key={line} style={quiet}>{line}</Text>)}
      {note ? <Text style={noteStyle}>{note}</Text> : null}
      <View style={{ marginTop: space.m }}><Hair /></View>
    </View>
  );
}

function Mini({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={mini}>
      <Text style={{ fontFamily: 'Inter', fontSize: 14, lineHeight: 20, fontWeight: '600', color: color.navy }}>{label}</Text>
    </Pressable>
  );
}

const title = { fontFamily: 'Inter' as const, fontSize: 20, lineHeight: 28, fontWeight: '600' as const, color: color.navy };
const quiet = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: color.slate, marginTop: space.s };
const noteStyle = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: color.navy, textAlign: 'center' as const, marginTop: space.m };
const body = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: color.navy, marginTop: 6 };
const name = { fontFamily: 'Inter' as const, fontSize: 12, lineHeight: 16, fontWeight: '600' as const, color: color.navy };
const card = { backgroundColor: color.cream, borderRadius: radius.surface, padding: space.m, marginTop: space.m };
const mini = { minHeight: 48, paddingHorizontal: 16, borderRadius: radius.control, borderWidth: 1, borderColor: color.line, backgroundColor: color.white, alignItems: 'center' as const, justifyContent: 'center' as const };

import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Hair } from './ui';
import { usePreviewDemo } from '../lib/previewDemo';
import { changeSub, demoNotices, loadMine, openPortal, saveShopperEmail, shopperEmail, type MineCard } from '../lib/subscriptionClient';
import { colors } from '../theme';

export function MySubscriptions() {
  const demo = usePreviewDemo();
  const [email, setEmail] = useState('');
  const [rows, setRows] = useState<MineCard[]>([]);
  const [note, setNote] = useState('');
  const [notices, setNotices] = useState<string[]>([]);

  async function refresh(who: string, isDemo: boolean) {
    const next = await loadMine(isDemo, who);
    setRows(next);
    if (isDemo) setNotices(demoNotices());
  }

  useEffect(() => {
    if (demo === null) return undefined;
    const saved = shopperEmail();
    setEmail(saved);
    if (!saved) return undefined;
    let cancel = false;
    loadMine(demo, saved).then((next) => { if (!cancel) setRows(next); }).catch(() => undefined);
    if (demo) setNotices(demoNotices());
    return () => { cancel = true; };
  }, [demo]);

  if (demo === null) return null;
  if (!demo && !rows.length && !email) return null;

  async function run(action: 'skip' | 'pause' | 'resume' | 'cancel', row: MineCard) {
    setNote('');
    try {
      await changeSub(!!demo, action, row.publicId, email);
      setNote(action === 'cancel' ? 'canceled.' : action === 'skip' ? 'next delivery skipped.' : action === 'pause' ? 'paused.' : 'back on.');
      await refresh(email, !!demo);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'try again.');
    }
  }

  return (
    <View style={{ width: '100%', marginBottom: 28 }}>
      <Text style={title}>my subscriptions</Text>
      {demo ? <Text style={quiet}>preview demo. no charge.</Text> : null}
      <TextInput
        value={email}
        onChangeText={setEmail}
        onBlur={() => {
          saveShopperEmail(email);
          void refresh(email.trim().toLowerCase(), !!demo);
        }}
        placeholder="email"
        placeholderTextColor={colors.gray}
        accessibilityLabel="email for your subscriptions"
        autoCapitalize="none"
        keyboardType="email-address"
        style={field}
      />
      {rows.length === 0 ? <Text style={quiet}>no subscriptions on this email yet.</Text> : null}
      {rows.map((row) => (
        <View key={row.publicId} style={card}>
          <Text style={name}>{row.farmName.toLowerCase()}</Text>
          <Text style={body}>{row.line}</Text>
          <Text style={quiet}>{row.detail} · qty {row.qty}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <Mini label="skip next" onPress={() => { void run('skip', row); }} />
            <Mini label={row.status === 'paused' || row.detail === 'paused' ? 'resume' : 'pause'} onPress={() => { void run(row.status === 'paused' || row.detail === 'paused' ? 'resume' : 'pause', row); }} />
            <Mini label="cancel" onPress={() => { void run('cancel', row); }} />
            {demo ? null : <Mini label="billing" onPress={() => { void openPortal(false, row.publicId, email).then((url) => { if (url && typeof window !== 'undefined') window.location.assign(url); }); }} />}
          </View>
        </View>
      ))}
      {notices.map((line) => <Text key={line} style={quiet}>{line}</Text>)}
      {note ? <Text style={quiet}>{note}</Text> : null}
      <View style={{ marginTop: 16 }}><Hair /></View>
    </View>
  );
}

function Mini({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={mini}>
      <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.navy }}>{label}</Text>
    </Pressable>
  );
}

const title = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 8 };
const body = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.navy, marginTop: 6 };
const name = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, color: colors.navy };
const field = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, textAlign: 'center' as const, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 10, marginTop: 8 };
const card = { backgroundColor: colors.cream, borderRadius: 22, padding: 16, marginTop: 14 };
const mini = { minHeight: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.hair, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const };

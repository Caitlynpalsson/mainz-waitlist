import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { PrimaryButton, Qty } from './ui';
import { usePreviewDemo } from '../lib/previewDemo';
import { joinWaitlist, loadOffers, saveShopperEmail, shopperEmail, subscribeTo, type OfferCard } from '../lib/subscriptionClient';
import { colors } from '../theme';

export function SubscribeOffers({ farmSlug = '', farmName = '' }: { farmSlug?: string; farmName?: string }) {
  const demo = usePreviewDemo();
  const [offers, setOffers] = useState<OfferCard[]>([]);
  const [note, setNote] = useState('');

  async function refresh(isDemo: boolean) {
    const next = await loadOffers(isDemo, { slug: farmSlug, name: farmName });
    setOffers(next);
  }

  useEffect(() => {
    if (demo === null) return undefined;
    if (!farmSlug && !farmName) return undefined;
    let cancel = false;
    loadOffers(demo, { slug: farmSlug, name: farmName })
      .then((next) => { if (!cancel) setOffers(next); })
      .catch(() => { if (!cancel) setOffers([]); });
    return () => { cancel = true; };
  }, [demo, farmSlug, farmName]);

  if (demo === null || !offers.length) return null;
  return (
    <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: 8 }}>
      {offers.map((offer) => (
        <OfferCardView
          key={offer.id}
          offer={offer}
          demo={!!demo}
          onDone={(message) => {
            setNote(message);
            if (demo) void refresh(true);
          }}
        />
      ))}
      {note ? <Text style={noteStyle}>{note}</Text> : null}
    </View>
  );
}

function OfferCardView({ offer, demo, onDone }: { offer: OfferCard; demo: boolean; onDone: (message: string) => void }) {
  const [email, setEmail] = useState(shopperEmail());
  const [name, setName] = useState('');
  const [qty, setQty] = useState(1);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const full = offer.gate === 'full' || (offer.spotsLeft < 1 && offer.gate !== 'offered' && offer.gate !== 'already');
  const label = offer.paused ? 'paused' : offer.gate === 'already' ? 'you have this' : full ? 'join the waitlist' : 'subscribe';

  async function submit() {
    setBusy(true);
    try {
      saveShopperEmail(email);
      if (full) {
        await joinWaitlist(demo, { offerId: offer.id, email, name });
        onDone(demo ? "you're on the waitlist. preview demo, no charge." : "you're on the waitlist.");
      } else {
        const result = await subscribeTo(demo, { offerId: offer.id, email, name, qty });
        if (result.url && typeof window !== 'undefined') {
          window.location.assign(result.url);
          return;
        }
        onDone(demo ? "you're in. preview demo, no charge." : "you're in.");
      }
      setOpen(false);
    } catch (error) {
      onDone(error instanceof Error ? error.message : 'try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={card}>
      <Text style={kicker}>{offer.farmName.toLowerCase()}</Text>
      <Text style={line}>{offer.line}</Text>
      {offer.description ? <Text style={quiet}>{offer.description}</Text> : null}
      <Text style={quiet}>{offer.pickupLabel}. subscribers are first in line each week.</Text>
      {demo ? <Text style={demoNote}>preview demo</Text> : null}
      {offer.paused || offer.gate === 'already' ? <Text style={quiet}>{label}.</Text> : (
        <>
          {open ? (
            <View style={{ marginTop: 12 }}>
              <TextInput value={name} onChangeText={setName} placeholder="your name" placeholderTextColor={colors.gray} accessibilityLabel="your name" autoComplete="name" style={field} />
              <TextInput value={email} onChangeText={setEmail} placeholder="email" placeholderTextColor={colors.gray} accessibilityLabel="email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={field} />
              {full ? null : (
                <View style={{ alignItems: 'center', marginTop: 12 }}>
                  <Qty value={qty} onChange={(next) => setQty(Math.max(1, Math.min(12, next)))} />
                </View>
              )}
              <View style={{ marginTop: 14 }}>
                <PrimaryButton label={busy ? 'saving…' : label} disabled={busy} onPress={() => { void submit(); }} />
              </View>
            </View>
          ) : (
            <View style={{ marginTop: 14 }}>
              <PrimaryButton label={label} onPress={() => setOpen(true)} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

const card = { backgroundColor: colors.cream, borderRadius: 22, padding: 18, marginTop: 16, width: '100%' as const };
const kicker = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.4, color: colors.navy };
const line = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: colors.navy, marginTop: 8 };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.ink, marginTop: 6 };
const demoNote = { fontFamily: 'Inter' as const, fontSize: 11, color: colors.gray, marginTop: 8 };
const noteStyle = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.navy, textAlign: 'center' as const, marginTop: 12 };
const field = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 10, marginTop: 8 };

import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { PrimaryButton, Qty } from './ui';
import { DemoChip, PillField, useScrollForm } from './pillField';
import { usePreviewDemo } from '../lib/previewDemo';
import { joinWaitlist, loadOffers, saveShopperEmail, shopperEmail, subscribeTo, type OfferCard } from '../lib/subscriptionClient';
import { color, colors, radius, space } from '../theme';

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
    <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: space.s }}>
      {offers.map((offer) => (
        <OfferCardView
          key={`${offer.id}-${offer.gate}`}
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
  const submitId = `subscribe-submit-${offer.id}`;
  useScrollForm(open, submitId);
  const full = offer.gate === 'full' || (offer.spotsLeft < 1 && offer.gate !== 'offered' && offer.gate !== 'already' && offer.gate !== 'waiting');
  const waiting = offer.gate === 'waiting';
  const quietState = offer.paused || offer.gate === 'already' || waiting;
  const label = offer.paused ? 'paused' : offer.gate === 'already' ? 'you have this' : waiting ? "you're on the waitlist" : full ? 'join the waitlist' : 'subscribe';

  async function submit() {
    setBusy(true);
    try {
      saveShopperEmail(email);
      if (full) {
        await joinWaitlist(demo, { offerId: offer.id, email, name });
        onDone('');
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
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={kicker}>{offer.farmName.toLowerCase()}</Text>
        {demo ? <DemoChip /> : null}
      </View>
      <Text style={line}>{offer.line}</Text>
      {offer.description ? <Text style={quiet}>{offer.description}</Text> : null}
      <Text style={quiet}>{offer.pickupLabel}. subscribers are first in line each week.</Text>
      {quietState ? <Text style={stateLine}>{label}.</Text> : (
        <>
          {open ? (
            <View style={{ marginTop: space.s }}>
              <PillField label="your name" value={name} onChangeText={setName} autoComplete="name" />
              <PillField label="email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
              {full ? null : (
                <View style={{ alignItems: 'center', marginTop: space.m }}>
                  <Qty value={qty} onChange={(next) => setQty(Math.max(1, Math.min(12, next)))} />
                </View>
              )}
              <View nativeID={submitId} style={{ marginTop: space.m }}>
                <PrimaryButton label={busy ? 'saving…' : label} disabled={busy} onPress={() => { void submit(); }} />
              </View>
            </View>
          ) : (
            <View style={{ marginTop: space.m }}>
              <PrimaryButton label={label} onPress={() => setOpen(true)} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

const card = { backgroundColor: color.cream, borderRadius: radius.surface, padding: space.m, marginTop: space.m, width: '100%' as const };
const kicker = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, color: color.navy };
const line = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: color.navy, marginTop: space.s };
const quiet = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 6 };
const stateLine = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: color.navy, marginTop: space.m };
const noteStyle = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: color.navy, textAlign: 'center' as const, marginTop: space.s };

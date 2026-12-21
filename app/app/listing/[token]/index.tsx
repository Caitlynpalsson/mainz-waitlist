import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Shell } from '../../../src/components/chrome';
import { FarmBelow } from '../../../src/components/farmBelow';
import { Cap, FarmAvatar, FoodImage, FulfillmentPills, Grid, Pill, PrimaryButton, ShopCard, Wrap, useBoxWidth } from '../../../src/components/ui';
import { api } from '../../../src/lib/api';
import { colors, useLayout } from '../../../src/theme';
import { LISTING_CONFIRM_LINE, LISTING_REMOVED_LINE, LISTING_THANKS_LINE, ONBOARDING_SMS, ONBOARDING_TEXT_US, REMOVE_REASONS, displaySentences, displayTown, draftDisplayPrice, listingClaimFinished, onboardingStep, portraitIsLogo, type OnboardingStep, type PayPref, type RemoveReason } from '../../../../api/src/listing';
import { dollars } from '../../../src/lib/money';
import { FarmOnboarding, nextOnboardingStep, prevOnboardingStep, type OnboardingAnswers } from '../../../src/components/farmOnboarding';
import { photoSource } from '../../../src/lib/photos';
import { ProductSearchField, ProductSearchIcon, SEARCH_EMPTY } from '../../../src/components/miniSearch';
import { searchProducts } from '../../../../api/src/search';
import { APPROVAL_TASK_LINE, APPROVAL_TASK_TITLE, PRODUCTS_TASK_LINE, PRODUCTS_TASK_TITLE, PROFILE_TASK_LINE, PROFILE_TASK_TITLE, farmGuideFacts, farmHeroPhoto, guideResetRequested, guideStorageKey, setupLook } from '../../../../api/src/guide';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PhotoTask, SetupTaskFrame, keyboardFocus, useKeyboardFocusRing } from '../../../src/components/setupTask';
import { prepareFarmerPhoto } from '../../../src/lib/uploadPhoto';
import { SetupGuide } from '../../../src/components/SetupGuide';
import { PickupTimes } from '../../../src/components/PickupTimes';
import { openUrl } from '../../../src/lib/nativeShell';
import { shopOrigin } from '../../../../api/src/nativeLinks';
import { useOverlay } from '../../../src/lib/overlay';
import { usePageTitle } from '../../../src/lib/pageTitle';

type Product = { id?: number; name: string; priceCents: number; unit: string; photoKey: string; priceStatus?: string; availability?: string };
type Food = { id: number; name: string; unit: string; photo: string };
type Listing = {
  farmName: string;
  farmerNames: string;
  story: string;
  location: string;
  status: string;
  changeNote: string;
  approvedAt: string;
  isSample: boolean;
  needsForm: boolean;
  removed?: boolean;
  profilePhoto?: string;
  pickupDays?: string;
  deliveryDay?: string;
  pickupPreview?: string[];
  pickupStops?: { key: string; name: string; town: string; schedule: string; day: string; time: string; cutoff: string; windows: string[]; zip: string; address: string }[];
  pickupLine?: string;
  meetLine?: string;
  onboarding?: OnboardingAnswers & { done?: boolean };
  applicationEmail?: string;
  products: Product[];
  priceFixes?: { productId: number | null; productName: string; priceCents: number }[];
};


export default function ListingApproval() {
  const params = useLocalSearchParams<{ token: string; preview_step?: string; payout?: string; guide?: string; look?: string; demoStops?: string; reset_guide?: string; restart?: string }>();
  const token = params.token;
  const previewing = onboardingStep(params.preview_step);
  const [step, setStep] = useState<OnboardingStep | null>(previewing);
  const { desktop, shopCols, height } = useLayout();
  const gap = desktop ? 36 : 14;
  const cell = useBoxWidth(shopCols, gap);
  const [data, setData] = useState<Listing | null>(null);
  usePageTitle(data?.farmName || '');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState(false);
  const [ask, setAsk] = useState("what's off?");
  const [off, setOff] = useState(false);
  const [down, setDown] = useState(false);
  const [downReason, setDownReason] = useState<RemoveReason | ''>('');
  const [downNote, setDownNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [filling, setFilling] = useState(false);
  const [opened, setOpened] = useState(false);
  const [farmName, setFarmName] = useState('');
  const [farmerNames, setFarmerNames] = useState('');
  const [town, setTown] = useState('');
  const [story, setStory] = useState('');
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [draftPrice, setDraftPrice] = useState('');
  const [picked, setPicked] = useState<Food | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [productQuery, setProductQuery] = useState('');
  const [bankReady, setBankReady] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [setupFocus, setSetupFocus] = useState<string | null>(null);
  const [finishStep, setFinishStep] = useState<string | null>(null);
  const [finishNonce, setFinishNonce] = useState(0);
  const [guideEpoch, setGuideEpoch] = useState(0);
  const guideResetDone = useRef(false);
  const [photoDrafts, setPhotoDrafts] = useState<Record<string, string>>({});
  const [photoNote, setPhotoNote] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);
  const [savedNote, setSavedNote] = useState('');
  const [profileTried, setProfileTried] = useState(false);

  useEffect(() => {
    if (!token || guideResetDone.current || !guideResetRequested(params.reset_guide, params.restart)) return;
    guideResetDone.current = true;
    AsyncStorage.removeItem(guideStorageKey('farm', token)).catch(() => undefined);
    setFinishStep(null);
    setFinishNonce(0);
    setSetupFocus(null);
    setStep(null);
    setFilling(false);
    setGuideOpen(true);
    setGuideEpoch((value) => value + 1);
    router.setParams({ reset_guide: '', restart: '', guide: '' });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('reset_guide');
      url.searchParams.delete('restart');
      url.searchParams.delete('guide');
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  }, [token, params.reset_guide, params.restart]);

  useEffect(() => {
    if (typeof params.guide !== 'string' || !params.guide) return;
    setGuideOpen(true);
    if (setupLook(params.look) === 'page' && params.guide === 'products') {
      setSetupFocus('products');
      setFilling(true);
      setStep(null);
    }
  }, [params.guide, params.look]);

  function setGuide(next: boolean) {
    setGuideOpen(next);
    if (!next) {
      if (setupLook(params.look) === 'page') {
        setSetupFocus(null);
        setStep(null);
        setFilling(false);
      }
      if (params.guide) router.setParams({ guide: '' });
    }
  }

  function backToSetup() {
    setSetupFocus(null);
    setStep(null);
    setFilling(false);
  }

  function markStepDone(stepId: string) {
    setFinishStep(stepId);
    setFinishNonce((value) => value + 1);
  }

  function finishTask() {
    if (setupFocus) markStepDone(setupFocus);
    setSavedNote('saved');
    backToSetup();
  }

  async function pickPhoto(product: Product) {
    setPhotoNote('');
    const prepared = await prepareFarmerPhoto();
    if (!prepared.ok) {
      if (prepared.reason) setPhotoNote(prepared.reason.charAt(0).toUpperCase() + prepared.reason.slice(1));
      return;
    }
    setPhotoDrafts((prev) => ({ ...prev, [String(product.id || product.name)]: prepared.dataUrl }));
    setPhotoNote('Photo added.');
  }

  function take(next: Listing, first: boolean) {
    setData(next);
    if (first) {
      setFarmName(next.farmName);
      setFarmerNames(next.farmerNames);
      setTown(next.location);
      setStory(next.story);
      const pinProducts = params.guide === 'products';
      if (pinProducts) {
        setGuideOpen(true);
        setSetupFocus('products');
        setFilling(true);
        setStep(null);
      } else {
        setFilling(next.needsForm && next.status !== 'farm_approved' && next.status !== 'farm_denied');
      }
      setOpened(true);
    }
  }

  useEffect(() => {
    if (!savedNote) return undefined;
    const id = setTimeout(() => setSavedNote(''), 4000);
    return () => clearTimeout(id);
  }, [savedNote]);

  useEffect(() => {
    if (!token) return;
    api<Listing>(`/api/listings/${token}`)
      .then((next) => take(next, !opened))
      .catch((err: Error) => setError(err.message));
  }, [token]);

  useEffect(() => {
    if (!filling) return undefined;
    const handle = setTimeout(() => {
      api<{ foods: Food[] }>(`/api/catalog?q=${encodeURIComponent(query)}`)
        .then((next) => setFoods(next.foods))
        .catch(() => setFoods([]));
    }, 200);
    return () => clearTimeout(handle);
  }, [query, filling]);

  async function send(path: string, body?: unknown) {
    if (!token) return;
    setBusy(true);
    setFormError('');
    try {
      const next = await api<Listing>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      take(next, false);
      setNote('');
      setSheet(false);
      setDown(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'try again.');
    } finally {
      setBusy(false);
    }
  }

  async function save(products: Product[]) {
    if (!token || !farmName.trim()) return;
    setFormError('');
    try {
      const next = await api<Listing>(`/api/listings/${token}`, {
        method: 'PATCH',
        body: JSON.stringify({
          farmName,
          farmerNames,
          location: town,
          story,
          products: products.map((product) => ({
            name: product.name,
            unit: product.unit,
            priceCents: product.priceCents,
            photoKey: product.photoKey,
          })),
        }),
      });
      take(next, false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'could not save.');
    }
  }

  function addPicked() {
    if (!picked || !data) return;
    if (data.products.some((product) => product.name.trim().toLowerCase() === picked.name.trim().toLowerCase())) {
      setFormError('That food is already on your page.');
      return;
    }
    const cents = Math.round(Number(draftPrice) * 100);
    if (!Number.isFinite(cents) || cents < 50) {
      setFormError('Add a price of at least $0.50.');
      return;
    }
    const products = [...data.products, { name: picked.name, unit: picked.unit, priceCents: cents, photoKey: picked.photo || 'placeholder' }];
    setPicked(null);
    setDraftPrice('');
    setQuery('');
    save(products);
  }

  async function sendPrice(product: Product) {
    if (!token) return;
    setBusy(true);
    setFormError('');
    try {
      const next = await api<Listing>(`/api/listings/${token}/price`, {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, productName: product.name, price: editPrice }),
      });
      take(next, false);
      setEditing(null);
      setEditPrice('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'add a price.');
    } finally {
      setBusy(false);
    }
  }

  function openChange(prompt: string) {
    setAsk(prompt);
    setOff(true);
    setDown(false);
    setFormError('');
    setSheet(true);
  }

  function openDown() {
    setSheet(false);
    setOff(false);
    setDownReason('');
    setDownNote('');
    setFormError('');
    setDown(true);
  }

  async function startOnboarding() {
    setSheet(false);
    if (previewing) {
      setStep('welcome');
      return;
    }
    if (!token) return;
    setBusy(true);
    setFormError('');
    try {
      const next = await api<Listing>(`/api/listings/${token}/approve`, { method: 'POST' });
      take(next, false);
      setStep('welcome');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'try again.');
    } finally {
      setBusy(false);
    }
  }

  async function move(next: OnboardingStep | null, patch: Partial<OnboardingAnswers> & { done?: boolean; reachPhone?: string }) {
    const saving = !previewing && token && (patch.reachVia || patch.payPref || patch.payoutConnected != null || patch.pickupNote != null || patch.pickupOk != null || patch.done);
    if (saving) {
      setBusy(true);
      setFormError('');
      try {
        const saved = await api<Listing>(`/api/listings/${token}/onboarding`, { method: 'POST', body: JSON.stringify(patch) });
        take(saved, false);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'try again.');
        setBusy(false);
        return false;
      }
      setBusy(false);
    }
    setStep(next);
    return true;
  }

  async function connectBank(email?: string) {
    if (previewing) {
      setFormError('open the farm page to connect a test bank.');
      return;
    }
    if (!token) return;
    setBusy(true);
    setFormError('');
    try {
      const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://themaincoursemarket.com';
      const back = `${shopOrigin(webOrigin)}/listing/${token}?payout=return`;
      const result = await api<{ url: string }>(`/api/listings/${token}/connect`, {
        method: 'POST',
        body: JSON.stringify({ returnUrl: back, refreshUrl: back, email: email || data?.onboarding?.reachEmail || data?.applicationEmail || '' }),
      });
      if (result.url) await openUrl(result.url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'could not open stripe.');
    } finally {
      setBusy(false);
    }
  }

  async function checkBank() {
    if (previewing || !token) return;
    setBusy(true);
    setFormError('');
    try {
      const status = await api<{ connected: boolean }>(`/api/listings/${token}/connect-status`);
      if (status.connected) {
        setBankReady(true);
        if (setupFocus === 'bank') {
          markStepDone('bank');
          backToSetup();
        }
      } else setFormError('stripe has not finished the bank step yet.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'try again.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (setupLook(params.look) === 'page') return;
    const guide = params.guide;
    if (guide === 'profile' || guide === 'products') {
      setStep(null);
      setFilling(true);
    } else if (guide === 'photos' || guide === 'approval') {
      setStep(null);
      setFilling(false);
    } else if (guide === 'bank') {
      setStep('pay');
    }
  }, [params.guide, params.look]);

  useEffect(() => {
    if (params.payout !== 'return' || !token || previewing) return;
    if (setupLook(params.look) === 'page') setSetupFocus('bank');
    setStep('pay');
    void checkBank();
  }, [params.payout, params.look, token, previewing]);

  const approved = listingClaimFinished(data?.status, data?.onboarding?.done);
  const denied = data?.status === 'farm_denied' || data?.removed === true;
  const preview = !!data && !denied && !approved && !filling;
  const look = setupLook(params.look);
  const photoTask = look === 'page' && guideOpen && setupFocus === 'photos' && !step && !filling;
  const approvalTask = look === 'page' && guideOpen && setupFocus === 'approval' && !step && !filling;
  const profileTask = look === 'page' && guideOpen && filling && setupFocus === 'profile';
  const productsTask = look === 'page' && guideOpen && filling && setupFocus === 'products';
  const showPageSetup = look === 'page' && guideOpen && preview && !step && !setupFocus;
  const hero = data ? { photo: farmHeroPhoto(data.profilePhoto), name: data.farmName } : { photo: '', name: '' };
  const fromTiles = look === 'page' && guideOpen && setupFocus === 'bank';
  const guideNode = data && token && !denied ? (
    <SetupGuide
      key={`${token}-${guideEpoch}`}
      audience="farm"
      accountId={token}
      draft={{
        name: data.farmName,
        town: data.location,
        story: data.story,
        products: data.products,
        bankConnected: bankReady || !!data.onboarding?.payoutConnected,
        payByCheck: data.onboarding?.payPref === 'check',
      }}
      look={look}
      farmName={data.farmName}
      heroPhoto={hero.photo}
      heroName={hero.name}
      notice={savedNote}
      finishStep={finishStep}
      finishNonce={finishNonce}
      opened={guideOpen}
      onOpenedChange={setGuide}
      facts={farmGuideFacts({
        name: data.farmName,
        town: data.location,
        story: data.story,
        photo: data.profilePhoto,
        photoIsLogo: portraitIsLogo(data.profilePhoto),
        pricedProducts: data.products.filter((product) => product.priceCents > 0).length,
        bankConnected: bankReady || !!data.onboarding?.payoutConnected,
        payByCheck: data.onboarding?.payPref === 'check',
        approvalStarted: !!data.onboarding?.done || data.status === 'sent' || data.status === 'changes_requested' || data.status === 'farm_approved',
      })}
      hrefFor={(stepId) => `/listing/${token}?guide=${stepId}`}
      onOpen={(stepId) => {
        if (look === 'page') setSetupFocus(stepId);
        if (stepId === 'profile' || stepId === 'products') { setStep(null); setFilling(true); }
        if (stepId === 'photos' || stepId === 'approval') { setStep(null); setFilling(false); }
        if (stepId === 'bank') { setFilling(false); setStep('pay'); }
      }}
    />
  ) : null;

  return (
    <Shell
      top="none"
      sticky={null}
      hideNav={!!(showPageSetup || step || profileTask || productsTask || photoTask || approvalTask)}
    >
      <Wrap style={{ paddingTop: showPageSetup ? (desktop ? 20 : 8) : (desktop ? 48 : 28) }}>
        {step ? (
          <FarmOnboarding
            step={step}
            answers={{
              reachVia: data?.onboarding?.reachVia || '',
              reachEmail: data?.onboarding?.reachEmail || '',
              payPref: (data?.onboarding?.payPref || '') as '' | PayPref,
              payoutConnected: bankReady || !!data?.onboarding?.payoutConnected,
              pickupNote: data?.onboarding?.pickupNote || '',
              pickupOk: !!data?.onboarding?.pickupOk,
            }}
            pickupLines={data?.pickupPreview || []}
            preview={!!previewing}
            busy={busy}
            error={formError}
            onBack={() => {
              if (!fromTiles) {
                setStep(prevOnboardingStep(step));
                return;
              }
              if (bankReady || data?.onboarding?.payoutConnected || data?.onboarding?.payPref === 'check') markStepDone('bank');
              backToSetup();
            }}
            onSeePage={() => fromTiles ? backToSetup() : setStep(null)}
            photo={data?.profilePhoto}
            onNext={(patch) => {
              const next = nextOnboardingStep(step);
              void move(next, { ...patch, done: next === 'done' });
            }}
            suggestedEmail={data?.applicationEmail || data?.onboarding?.reachEmail || ''}
            onConnectBank={(email) => { void connectBank(email); }}
            onCheckBank={() => { void checkBank(); }}
            fromSetup={fromTiles}
            backLabel={fromTiles ? 'Back to setup' : undefined}
            onPreferCheck={() => {
              void move(null, { payPref: 'check', payoutConnected: false }).then((ok) => { if (ok) { markStepDone('bank'); backToSetup(); } });
            }}
          />
        ) : null}
        {!step && error ? <Text style={quiet}>{error}</Text> : null}
        {!step && !data && !error ? <Text style={quiet}>loading.</Text> : null}
        {!step && data && denied ? (
          <View style={{ minHeight: Math.max(420, height - 140), alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}>
            <DownPortrait photo={data.profilePhoto} name={data.farmName} />
            {data.farmName ? <Text style={doneName}>{data.farmName.toLowerCase()}</Text> : null}
            <Text style={doneLine}>
              {(LISTING_REMOVED_LINE.split(ONBOARDING_TEXT_US)[0] || '').replace('letting us know 💛', 'letting\u00A0us\u00A0know\u00A0💛')}
              <Text
                accessibilityRole="link"
                onPress={() => Linking.openURL(ONBOARDING_SMS).catch(() => undefined)}
                style={smsLink}
              >
                {ONBOARDING_TEXT_US}
              </Text>
              {LISTING_REMOVED_LINE.split(ONBOARDING_TEXT_US)[1] || ''}
            </Text>
          </View>
        ) : null}
        {!step && data && !denied && approved ? (
          <View style={{ maxWidth: 460, alignSelf: 'center', width: '100%', alignItems: 'center' }}>
            <Text style={headline}>thank you.</Text>
            <Text style={{ ...storyStyle, marginTop: 16 }}>{LISTING_THANKS_LINE}</Text>
          </View>
        ) : null}
        {profileTask && data ? (
          <SetupTaskFrame title={PROFILE_TASK_TITLE} subtitle={PROFILE_TASK_LINE} onBack={backToSetup} onDone={() => {
            setProfileTried(true);
            if (!farmName.trim() || !town.trim()) return;
            void save(data.products).then(() => finishTask());
          }}>
            <LabeledField label="Farm name" value={farmName} onChange={setFarmName} onBlur={() => save(data.products)} autoCapitalize="words" autoComplete="organization" inputMode="text" error={profileTried && !farmName.trim() ? 'Add a farm name.' : ''} />
            <LabeledField label="Your name" value={farmerNames} onChange={setFarmerNames} onBlur={() => save(data.products)} autoCapitalize="words" autoComplete="name" inputMode="text" />
            <LabeledField label="Town" value={displayTown(town)} onChange={setTown} onBlur={() => save(data.products)} autoCapitalize="words" autoComplete="postal-address-locality" inputMode="text" error={profileTried && !town.trim() ? 'Add a town.' : ''} />
            <LabeledField label="About your farm" value={displaySentences(story)} onChange={setStory} onBlur={() => save(data.products)} autoCapitalize="sentences" inputMode="text" multiline />
            {formError ? <Text style={fieldError}>{formError}</Text> : null}
          </SetupTaskFrame>
        ) : null}
        {productsTask && data ? (
          <SetupTaskFrame title={PRODUCTS_TASK_TITLE} subtitle={PRODUCTS_TASK_LINE} onBack={backToSetup} onDone={finishTask}>
            {data.products.map((product, index) => (
              <View key={`${product.name}-${index}`} style={{ marginTop: 18, width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 16, fontWeight: '600', color: colors.navy }}>{product.name.charAt(0).toUpperCase() + product.name.slice(1)}</Text>
                  <Text style={{ fontFamily: 'Inter', fontSize: 13, lineHeight: 18, color: '#3E4654', marginTop: 2 }}>{product.priceCents ? `${dollars(product.priceCents, 'auto')} / ${product.unit}` : 'No price yet'}</Text>
                </View>
                {confirmRemove === index ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`confirm remove ${product.name}`} onPress={() => { setConfirmRemove(null); void save(data.products.filter((_, i) => i !== index)); }} style={{ minHeight: 44, justifyContent: 'center' }}>
                      <Text style={{ fontFamily: 'Inter', fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#9B1C1C' }}>remove</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="cancel remove" onPress={() => setConfirmRemove(null)} style={{ minHeight: 44, justifyContent: 'center' }}>
                      <Text style={{ fontFamily: 'Inter', fontSize: 13, lineHeight: 18, color: '#3E4654' }}>cancel</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel={`remove ${product.name}`} onPress={() => setConfirmRemove(index)} hitSlop={6} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}>
                    <Text style={{ fontFamily: 'Inter', fontSize: 13, lineHeight: 18, color: '#3E4654' }}>remove</Text>
                  </Pressable>
                )}
              </View>
            ))}
            {data.products.length ? null : <Text style={{ fontFamily: 'Inter', fontSize: 16, lineHeight: 24, color: '#3E4654', marginTop: 16 }}>Nothing listed yet. Pick a common food, or search.</Text>}
            <PickupTimes farmName={data.farmName} accountId={token} stops={data.pickupStops} pills={data.pickupPreview} forceSample={typeof params.demoStops === 'string' ? params.demoStops : ''} />
            {query.trim() ? null : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                {['eggs', 'peaches', 'honey', 'tomatoes', 'milk', 'beef'].filter((name) => !data.products.some((product) => product.name.trim().toLowerCase() === name.toLowerCase())).map((name) => (
                  <Pill key={name} cream label={name} onPress={() => setQuery(name)} />
                ))}
              </View>
            )}
            <LabeledField label="search foods" placeholder="" value={query} onChange={setQuery} autoCapitalize="none" inputMode="search" />
            {query.trim() ? [...foods].filter((food) => !data.products.some((product) => product.name.trim().toLowerCase() === food.name.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8).map((food) => (
              <Pressable key={food.id} accessibilityRole="button" accessibilityLabel={food.name} onPress={() => { setPicked(food); setDraftPrice(''); }} style={{ paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 16, lineHeight: 24, color: picked?.id === food.id ? colors.navy : '#3E4654', fontWeight: picked?.id === food.id ? '600' : '400' }}>{food.name.charAt(0).toUpperCase() + food.name.slice(1)}</Text>
              </Pressable>
            )) : null}
            {picked ? (
              <View style={{ width: '100%', marginTop: 8 }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 14, color: colors.ink }}>{picked.name.charAt(0).toUpperCase() + picked.name.slice(1)} · {picked.unit}</Text>
                <LabeledField label="Price in dollars" value={draftPrice} onChange={setDraftPrice} keyboardType="decimal-pad" inputMode="decimal" error={formError} />
                <Pressable accessibilityRole="button" onPress={addPicked} style={{ marginTop: 12, minHeight: 44, justifyContent: 'center' }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: colors.navy }}>Add {picked.name.charAt(0).toUpperCase() + picked.name.slice(1)}</Text>
                </Pressable>
              </View>
            ) : null}
            {query.trim() && foods.length === 0 ? <Text style={{ fontFamily: 'Inter', fontSize: 16, lineHeight: 24, color: '#3E4654', marginTop: 8 }}>No foods match that search.</Text> : null}
          </SetupTaskFrame>
        ) : null}
        {!step && data && !denied && !approved && filling && !profileTask && !productsTask ? (
          <View style={{ maxWidth: 420, alignSelf: 'center', width: '100%', alignItems: 'center' }}>
            {look === 'page' && guideOpen ? (
              <Pressable accessibilityRole="button" accessibilityLabel="back to setup" onPress={backToSetup} style={backToSetupRow}>
                <Text style={backToSetupText}>back to setup</Text>
              </Pressable>
            ) : null}
            <Text style={headline}>tell us about your farm</Text>
            <Text style={{ ...quiet, marginTop: 12 }}>a few lines. then you can approve the page.</Text>
            <Field label="farm name" value={farmName} onChange={setFarmName} onBlur={() => save(data.products)} />
            <Field label="your name" value={farmerNames} onChange={setFarmerNames} onBlur={() => save(data.products)} />
            <Field label="town" value={town} onChange={setTown} onBlur={() => save(data.products)} />
            <Field label="one line about the farm" value={story} onChange={setStory} onBlur={() => save(data.products)} />
            {data.products.map((product, index) => (
              <View key={`${product.name}-${index}`} style={{ alignItems: 'center', marginTop: 22 }}>
                <Text style={productName}>{product.name}</Text>
                <Text style={quiet}>{product.priceCents ? `${(product.priceCents / 100).toFixed(2)} / ${product.unit}` : product.unit}</Text>
                <Pressable onPress={() => save(data.products.filter((_, i) => i !== index))} style={{ marginTop: 8, padding: 8 }}>
                  <Text style={quiet}>remove</Text>
                </Pressable>
              </View>
            ))}
            <Field label="search foods" value={query} onChange={setQuery} />
            {foods.slice(0, 6).map((food) => (
              <Pressable key={food.id} onPress={() => { setPicked(food); setDraftPrice(''); }} style={{ paddingVertical: 8 }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 15, color: picked?.id === food.id ? colors.navy : colors.gray, fontWeight: picked?.id === food.id ? '600' : '400' }}>{food.name}</Text>
              </Pressable>
            ))}
            {picked ? (
              <View style={{ width: '100%', alignItems: 'center' }}>
                <Text style={{ ...quiet, marginTop: 8 }}>{picked.name} · {picked.unit}</Text>
                <Field label="price in dollars" value={draftPrice} onChange={setDraftPrice} />
                <Pressable onPress={addPicked} style={{ marginTop: 12, padding: 10 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: colors.navy }}>add {picked.name}</Text>
                </Pressable>
              </View>
            ) : null}
            {formError ? <Text style={{ ...quiet, color: colors.red, marginTop: 12 }}>{formError}</Text> : null}
            {data.products.length ? (
              <View style={{ marginTop: 28, width: '100%' }}>
                <PrimaryButton label="see my listing" onPress={() => look === 'page' && guideOpen ? backToSetup() : setFilling(false)} />
              </View>
            ) : null}
          </View>
        ) : null}
        {!step && preview && data && photoTask ? (
          <PhotoTask
            products={data.products}
            drafts={photoDrafts}
            cols={shopCols}
            cell={cell}
            gap={gap}
            note={photoNote}
            onPick={(product) => { void pickPhoto(product); }}
            onAdd={() => { setSetupFocus('products'); setFilling(true); setStep(null); }}
            onBack={backToSetup}
            onDone={finishTask}
          />
        ) : null}
        {!step && preview && data && approvalTask ? (
          <SetupTaskFrame title={APPROVAL_TASK_TITLE} subtitle={APPROVAL_TASK_LINE} onBack={backToSetup} onDone={finishTask} />
        ) : null}
        {guideOpen && data && !denied && !approved ? (
          <View style={showPageSetup ? { width: '100%', maxWidth: 480, alignSelf: 'center' } : { height: 0, overflow: 'hidden' }} pointerEvents={showPageSetup ? 'auto' : 'none'}>
            {guideNode}
          </View>
        ) : null}
        {!step && preview && data && !photoTask && !approvalTask && !showPageSetup ? (
          <>
            <View style={{ marginTop: desktop ? 8 : 0, alignItems: 'center', paddingHorizontal: desktop ? 8 : 0 }}>
              <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 32, marginBottom: 10 }}>
                <View style={{ opacity: sheet || down ? 0 : 1 }} pointerEvents={sheet || down ? 'none' : 'auto'}>
                  {searchOpen ? null : <ProductSearchIcon onPress={() => setSearchOpen(true)} />}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="take my page down"
                  onPress={openDown}
                  style={[quietClose, sheet || down ? { opacity: 0 } : null]}
                  pointerEvents={sheet || down ? 'none' : 'auto'}
                >
                  <Text style={quietCloseMark}>x</Text>
                </Pressable>
              </View>
              {searchOpen && !sheet && !down ? (
                <View style={{ width: '100%', maxWidth: 520, marginBottom: 18 }}>
                  <ProductSearchField
                    farmName={data.farmName}
                    value={productQuery}
                    onChange={setProductQuery}
                    onClose={() => { setSearchOpen(false); setProductQuery(''); }}
                  />
                </View>
              ) : null}
              {sheet || down ? null : (
                <View style={banner}>
                  <Text style={bannerTitle}>made with love for {data.farmName.toLowerCase()}</Text>
                  <Text style={bannerBody}>we built this page for you from your website. it's yours. tap to make it official, change anything, or take it down anytime.</Text>
                  <View style={{ marginTop: 16, width: '100%', maxWidth: 320, opacity: guideOpen ? 0 : 1 }} pointerEvents={guideOpen ? 'none' : 'auto'}>
                    <PrimaryButton label="this is my farm" disabled={busy} onPress={() => setGuide(true)} />
                  </View>
                  <View style={bannerLinks}>
                    <Pressable onPress={() => openChange("what's off?")} accessibilityRole="button">
                      <Text style={bannerLink}>change something</Text>
                    </Pressable>
                  </View>
                </View>
              )}
              <FarmAvatar photo={data.profilePhoto} name={data.farmName} size={desktop ? 96 : 72} />
              {data.location ? <Cap muted>{data.location.toLowerCase()}</Cap> : null}
              <Text style={title}>{data.farmName.toLowerCase()}</Text>
              {data.story ? <Text style={bio}>{data.story}</Text> : null}
              {data.pickupDays || data.deliveryDay ? (
                <View style={{ marginTop: 20 }}>
                  <FulfillmentPills pickup={data.pickupDays} delivery={data.deliveryDay} />
                </View>
              ) : null}
              {data.isSample ? <Text style={quiet}>sample. this farm is made up.</Text> : null}
            </View>
            <View style={{ marginTop: desktop ? 48 : 32 }}>
              <Grid cols={shopCols} gap={gap}>
                {searchProducts(data.products, productQuery).map((product) => {
                  const shown = draftDisplayPrice(product, data.priceFixes || []);
                  return (
                  <View key={product.id || product.name}>
                    <ShopCard
                      width={cell}
                      onPress={product.id ? () => router.push(`/listing/${token}/product/${product.id}`) : undefined}
                      product={{
                        id: product.id || 0,
                        name: product.name,
                        photo: product.photoKey,
                        priceCents: shown.priceCents,
                        unit: product.unit,
                        note: shown.updated ? 'updated, thanks' : (product.availability || undefined),
                      }}
                      onPricePress={() => {
                        setEditing(product.id || 0);
                        setEditPrice(shown.priceCents ? (shown.priceCents / 100).toFixed(2) : '');
                        setFormError('');
                      }}
                    />
                    {editing === (product.id || 0) ? (
                      <View style={{ marginTop: 8 }}>
                        <TextInput
                          value={editPrice}
                          onChangeText={setEditPrice}
                          placeholder="price in dollars"
                          placeholderTextColor={colors.gray}
                          keyboardType="decimal-pad"
                          accessibilityLabel={`new price for ${product.name}`}
                          style={priceField}
                        />
                        <Pressable onPress={() => sendPrice(product)} disabled={busy} style={{ marginTop: 8 }}>
                          <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.navy }}>{busy ? 'saving…' : 'send'}</Text>
                        </Pressable>
                        {formError ? <Text style={{ ...quiet, color: colors.red }}>{formError}</Text> : null}
                      </View>
                    ) : null}
                  </View>
                  );
                })}
                {showPageSetup ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openChange('what else do you sell?')}
                  style={{ width: cell, minHeight: Math.round(cell * 1.25), borderRadius: 28, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.peri, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', padding: 16 }}
                >
                  <Text style={{ fontFamily: 'Inter', fontSize: 15, fontWeight: '600', color: colors.navy, textAlign: 'center' }}>+ add more products</Text>
                </Pressable>
                ) : null}
              </Grid>
              {productQuery && searchProducts(data.products, productQuery).length === 0 ? <Text style={{ ...quiet, marginTop: 22 }}>{SEARCH_EMPTY}</Text> : null}
              {productQuery.trim() ? null : <FarmBelow story={data.story} alreadyShown={data.story} meetLine={data.meetLine} pickupLine={data.pickupLine} town={data.location} grows={data.products.map((product) => product.name)} photo={data.profilePhoto} width={cell * shopCols} />}
            </View>
          </>
        ) : null}
      </Wrap>
      <ConfirmSheet
        open={sheet}
        busy={busy}
        error={formError}
        note={note}
        setNote={setNote}
        ask={ask}
        off={off}
        setOff={setOff}
        onClose={() => setSheet(false)}
        onConfirm={() => startOnboarding()}
        onChanges={() => send(`/api/listings/${token}/changes`, { note })}
      />
      {showPageSetup || look === 'page' ? null : guideNode}
      <DownSheet
        open={down}
        busy={busy}
        error={formError}
        reason={downReason}
        setReason={setDownReason}
        note={downNote}
        setNote={setDownNote}
        onClose={() => setDown(false)}
        onRemove={() => send(`/api/listings/${token}/deny`, { reason: downReason, note: downReason === 'other' ? downNote : '' })}
      />
    </Shell>
  );
}

function ConfirmSheet({
  open, busy, error, note, setNote, ask, off, setOff, onClose, onConfirm, onChanges,
}: {
  open: boolean;
  busy: boolean;
  error: string;
  note: string;
  setNote: (value: string) => void;
  ask: string;
  off: boolean;
  setOff: (value: boolean) => void;
  onClose: () => void;
  onConfirm: () => void;
  onChanges: () => void;
}) {
  const insets = useSafeAreaInsets();
  useOverlay(open);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="close" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(20,33,61,0.35)' }} />
        <View style={{ backgroundColor: colors.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 28 + insets.bottom }}>
          <PrimaryButton label={busy ? 'saving…' : 'this is my farm, love it'} disabled={busy} onPress={onConfirm} />
          <Pressable onPress={() => setOff(true)} style={{ marginTop: 18, alignItems: 'center' }}>
            <Text style={sheetLink}>change something</Text>
          </Pressable>
          {off ? (
            <View style={{ width: '100%' }}>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={ask || "what's off?"}
                placeholderTextColor={colors.gray}
                autoCapitalize="none"
                accessibilityLabel={ask || "what's off?"}
                style={field}
              />
              {note.trim() ? (
                <Pressable onPress={onChanges} disabled={busy} style={{ marginTop: 10, alignItems: 'center' }}>
                  <Text style={quiet}>send</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <Text style={hint}>a few prices are our best guess. tap any price to fix it.</Text>
          <Text style={hint}>{LISTING_CONFIRM_LINE}</Text>
          {error ? <Text style={{ ...quiet, color: colors.red, marginTop: 12 }}>{error}</Text> : null}
          <Pressable onPress={onClose} style={{ marginTop: 16, alignItems: 'center' }}>
            <Text style={quiet}>close</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function DownSheet({
  open, busy, error, reason, setReason, note, setNote, onClose, onRemove,
}: {
  open: boolean;
  busy: boolean;
  error: string;
  reason: RemoveReason | '';
  setReason: (value: RemoveReason) => void;
  note: string;
  setNote: (value: string) => void;
  onClose: () => void;
  onRemove: () => void;
}) {
  const insets = useSafeAreaInsets();
  useOverlay(open);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="keep my page" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(20,33,61,0.28)' }} />
        <View style={{ backgroundColor: colors.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 28 + insets.bottom }}>
          <Text style={headline}>no worries. mind telling us why?</Text>
          <View style={reasonRow}>
            {REMOVE_REASONS.map((choice) => {
              const on = reason === choice;
              return (
                <Pressable key={choice} accessibilityRole="button" onPress={() => setReason(choice)} style={[reasonPill, on ? reasonPillOn : null]}>
                  <Text style={[reasonText, on ? reasonTextOn : null]}>{choice}</Text>
                </Pressable>
              );
            })}
          </View>
          {reason === 'other' ? (
            <TextInput
              value={note}
              onChangeText={(value) => setNote(value.slice(0, 280))}
              placeholder="a few words, if you want"
              placeholderTextColor={colors.gray}
              autoCapitalize="none"
              maxLength={280}
              accessibilityLabel="a few words, if you want"
              style={field}
            />
          ) : null}
          {reason ? (
            <View style={{ marginTop: 22, width: '100%' }}>
              <PrimaryButton label={busy ? 'saving…' : 'take my page down'} disabled={busy} onPress={onRemove} />
            </View>
          ) : null}
          <Pressable onPress={onClose} style={{ marginTop: 16, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}>
            <Text style={quiet}>keep my page</Text>
          </Pressable>
          {error ? <Text style={{ ...quiet, color: colors.red, marginTop: 12 }}>{error}</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function DownPortrait({ photo, name }: { photo?: string; name: string }) {
  const size = 96;
  const known = !!photo && photo !== 'placeholder' && !!photoSource(photo);
  if (!known) {
    return (
      <View style={{ width: size, height: size, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.cream }}>
        <FoodImage photo="" name={name} width={size} height={size} />
      </View>
    );
  }
  const logo = portraitIsLogo(photo);
  return (
    <View style={{ width: size, height: size, borderRadius: logo ? 16 : size / 2, overflow: 'hidden', backgroundColor: colors.cream }}>
      <FoodImage photo={photo || ''} name={name} width={size} height={size} />
    </View>
  );
}

function LabeledField({
  label,
  value,
  onChange,
  onBlur,
  error = '',
  placeholder,
  autoCapitalize = 'sentences',
  autoComplete,
  inputMode,
  keyboardType,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  /** Set to "" when the label above the field is enough. */
  placeholder?: string;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: 'organization' | 'name' | 'postal-address-locality' | 'off';
  inputMode?: 'text' | 'search' | 'decimal' | 'email';
  keyboardType?: 'default' | 'decimal-pad' | 'email-address';
  multiline?: boolean;
}) {
  const [lines, setLines] = useState(72);
  useKeyboardFocusRing();
  return (
    <View style={{ width: '100%', marginTop: 16 }}>
      <Text style={fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        onContentSizeChange={multiline ? (event) => setLines(Math.max(72, Math.ceil(event.nativeEvent.contentSize.height))) : undefined}
        placeholder={placeholder ?? label}
        placeholderTextColor="#3E4654"
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        inputMode={inputMode}
        keyboardType={keyboardType}
        multiline={multiline}
        autoCorrect={false}
        accessibilityLabel={label}
        {...keyboardFocus}
        style={[labeledInput, multiline ? { minHeight: 72, height: lines, textAlignVertical: 'top', paddingTop: 8 } : null]}
      />
      {error ? <Text style={fieldError}>{error}</Text> : null}
    </View>
  );
}

function Field({ label, value, onChange, onBlur }: { label: string; value: string; onChange: (value: string) => void; onBlur?: () => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      onBlur={onBlur}
      placeholder={label}
      placeholderTextColor={colors.gray}
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel={label}
      style={field}
    />
  );
}

const headline = { fontFamily: 'Inter' as const, fontSize: 28, fontWeight: '600' as const, letterSpacing: -0.6, lineHeight: 34, color: colors.navy, textAlign: 'center' as const };
const title = { fontFamily: 'Inter' as const, fontWeight: '600' as const, fontSize: 26, letterSpacing: -0.4, color: colors.navy, marginTop: 12, textAlign: 'center' as const };
const bio = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 22, color: colors.ink, textAlign: 'center' as const, marginTop: 12 };
const storyStyle = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.ink, textAlign: 'center' as const };
const productName = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, marginTop: 12, textAlign: 'center' as const };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const };
const hint = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 16 };
const sheetLink = { fontFamily: 'Inter' as const, fontSize: 14, fontWeight: '600' as const, color: colors.navy };
const confirmPill = {
  height: 32,
  paddingHorizontal: 14,
  borderRadius: 999,
  backgroundColor: colors.white,
  borderWidth: 1,
  borderColor: colors.hair,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  shadowColor: '#14213D',
  shadowOpacity: 0.12,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
};
const confirmText = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, color: colors.navy };
const quietClose = { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const };
const quietCloseMark = { fontFamily: 'Inter' as const, fontSize: 18, fontWeight: '500' as const, color: colors.gray };
const reasonRow = { width: '100%' as const, gap: 8, marginTop: 22 };
const reasonPill = { width: '100%' as const, minHeight: 48, paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.cream, alignItems: 'center' as const, justifyContent: 'center' as const };
const doneName = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const, marginTop: 14 };
const doneLine = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: colors.ink, textAlign: 'center' as const, marginTop: 14, maxWidth: 340 };
const smsLink = { color: colors.navy, whiteSpace: 'nowrap' as const };
const reasonPillOn = { backgroundColor: colors.navy };
const reasonText = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 18, color: colors.navy, textAlign: 'center' as const };
const reasonTextOn = { color: colors.white };
const banner = { width: '100%' as const, maxWidth: 520, backgroundColor: colors.cream, borderRadius: 28, paddingVertical: 22, paddingHorizontal: 18, alignItems: 'center' as const, marginBottom: 28 };
const bannerTitle = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 22, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const };
const bannerBody = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 21, color: colors.ink, textAlign: 'center' as const, marginTop: 10 };
const bannerTextUs = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 12 };
const bannerLinks = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, justifyContent: 'center' as const, gap: 18, marginTop: 14 };
const bannerLink = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray };
const shopperHeading = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 22, fontWeight: '600' as const, color: colors.navy, marginTop: 16 };
const backToSetupRow = { alignSelf: 'flex-start' as const, minHeight: 44, justifyContent: 'center' as const, marginBottom: 8 };
const backToSetupText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const approvalNote = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: colors.ink, marginTop: 8, marginBottom: 12 };
const field = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, textAlign: 'center' as const, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 12, marginTop: 16, width: '100%' as const };
const fieldLabel = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, fontWeight: '600' as const, color: colors.navy };
const labeledInput = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: colors.navy, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 8, marginTop: 8, width: '100%' as const };
const fieldError = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.red, marginTop: 8 };
const priceField = { fontFamily: 'Inter' as const, fontSize: 14, color: colors.navy, borderBottomWidth: 1, borderBottomColor: colors.hair, paddingVertical: 6 };

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { createPortal } from 'react-dom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  GUIDE_SMS,
  GUIDE_FAQS,
  SETUP_DONE_LINE,
  SETUP_HELP_LABEL,
  cannedAnswerer,
  guideStorageKey,
  guideView,
  completeFarmStep,
  farmStepPreview,
  markGuideStep,
  readGuideState,
  type FarmDraftPreview,
  type GuideAnswerer,
  type GuideAudience,
  type GuideFacts,
  type GuideState,
  type SetupLook,
} from '../../../api/src/guide';
import { LetterLook, OfficialLook, PageLook } from './setupLooks';
import { setBottomBar, useInstallBar, useInstallBarHeight, useOverlay } from '../lib/overlay';
import { colors, useLayout } from '../theme';

export function SetupGuide({
  audience,
  accountId,
  facts,
  hrefFor,
  onOpen,
  answerer = cannedAnswerer(),
  opened,
  onOpenedChange,
  portrait,
  look = 'sheet',
  farmName = '',
  heroPhoto,
  heroName,
  notice,
  finishStep,
  finishNonce = 0,
  draft,
}: {
  audience: GuideAudience;
  accountId: string;
  facts: GuideFacts;
  hrefFor?: (stepId: string) => string;
  onOpen?: (stepId: string) => void;
  answerer?: GuideAnswerer;
  /** When set, the card stays closed until the parent opens it. Saved steps are still restored. */
  opened?: boolean;
  onOpenedChange?: (open: boolean) => void;
  /** Optional round photo. Nothing renders when this is empty. */
  portrait?: number | { uri: string } | null;
  /** `page` is the farm tile setup. `sheet` is the old bottom card. Reps stay on the sheet. */
  look?: SetupLook;
  farmName?: string;
  heroPhoto?: string;
  heroName?: string;
  /** Short status, such as Saved, shown on the tile page. */
  notice?: string;
  /** Step the farmer just finished. Bump finishNonce so the helper checks it off. */
  finishStep?: string | null;
  finishNonce?: number;
  /** Saved farm draft. A filled step offers looks right instead of the blank action. */
  draft?: FarmDraftPreview;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useLayout();
  const narrow = width < 720;
  const key = guideStorageKey(audience, accountId);
  const [state, setState] = useState<GuideState | null>(null);
  const [open, setOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const installBar = useInstallBar();
  const installHeight = useInstallBarHeight();
  const controlled = onOpenedChange != null;
  const shown = controlled ? !!opened : open;
  useOverlay(shown);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key).then((raw) => {
      if (!live) return;
      const next = readGuideState(raw, audience);
      setState(next);
      if (!controlled) setOpen(!next.dismissed);
    }).catch(() => {
      if (!live) return;
      const next = readGuideState(null, audience);
      setState(next);
      if (!controlled) setOpen(!next.dismissed);
    });
    return () => { live = false; };
  }, [key, audience, controlled]);

  function close() {
    if (state) save({ ...state, dismissed: true });
    if (controlled) onOpenedChange?.(false);
    else setOpen(false);
  }

  useEffect(() => () => setBottomBar('guide', 0), []);
  useEffect(() => {
    if (look === 'sheet' && !controlled && !shown) return undefined;
    setBottomBar('guide', 0);
    return undefined;
  }, [look, controlled, shown]);

  useEffect(() => {
    if (!shown || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown, state]);

  function save(next: GuideState) {
    setState(next);
    AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
  }

  useEffect(() => {
    if (!finishNonce || !finishStep) return;
    setState((current) => {
      if (!current) return current;
      const next = completeFarmStep(current, finishStep, audience);
      AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, [finishNonce, finishStep, audience, key]);

  if (!state) return null;
  const pageFacts = look === 'page' && audience === 'farm'
    ? { profile: false, products: false, photos: false, bank: false, approval: false }
    : facts;
  const view = guideView(audience, pageFacts, state);
  const faqs = GUIDE_FAQS.filter((item) => item.audiences.includes(audience));
  const promptTop = installBar && !shown ? 64 + Math.max(insets.bottom, 12) + 12 + installHeight : 0;
  const bottom = Math.max(promptTop + 12, Math.max(insets.bottom, 12) + 12);
  const scrollMax = Math.max(220, Math.round(height * 0.86) - 168);

  function goTo(href: string) {
    const guide = new URL(href, 'https://themaincoursemarket.com').searchParams.get('guide');
    if (guide) {
      router.setParams({ guide });
      return;
    }
    router.replace(href as never);
  }

  function openStep(stepId: string) {
    const next = markGuideStep(state as GuideState, stepId, audience);
    save(next);
    onOpen?.(stepId);
    const href = hrefFor?.(stepId);
    if (href) goTo(href);
  }

  const stepIndex = view.steps.findIndex((step) => step.id === view.current.id);
  const following = view.steps[stepIndex + 1];

  function goNext() {
    if (!state) return;
    if (look === 'page') {
      const advanced = completeFarmStep(state, view.current.id, audience);
      save(advanced);
      return;
    }
    const done = state.done.includes(view.current.id) ? state.done : [...state.done, view.current.id];
    if (!following) {
      save({ ...state, done, stepId: view.current.id, dismissed: true });
      if (controlled) onOpenedChange?.(false);
      else setOpen(false);
      return;
    }
    save({ ...state, done, stepId: following.id, dismissed: false });
    onOpen?.(following.id);
    const href = hrefFor?.(following.id);
    if (href) goTo(href);
  }

  const pin = (Platform.OS === 'web' ? 'fixed' : 'absolute') as 'absolute';
  if (look !== 'sheet') {
    const alternate = {
      view,
      farmName,
      heroPhoto,
      heroName,
      faqs,
      questionsOpen,
      onToggleQuestions: () => setQuestionsOpen((value) => !value),
      onAction: () => openStep(view.current.id),
      onNext: goNext,
      onConfirm: goNext,
      onClose: close,
      onOpenStep: openStep,
      notice,
      preview: audience === 'farm' && draft ? farmStepPreview(view.current.id, draft) : undefined,
    };
    if (!shown) return null;
    if (look === 'page') return <PageLook {...alternate} />;
    const screen = (
      <View style={{ position: pin, top: 0, right: 0, bottom: 0, left: 0, zIndex: 80 }}>
        {look === 'letter' ? <LetterLook {...alternate} /> : <OfficialLook {...alternate} />}
      </View>
    );
    const hosted = Platform.OS === 'web' && typeof document !== 'undefined' ? createPortal(screen, document.body) : screen;
    return <View pointerEvents="box-none">{hosted}</View>;
  }
  const sheet = shown ? (
    <View pointerEvents="box-none" style={{ position: pin, top: 0, right: 0, bottom: 0, left: 0, zIndex: 80 }}>
      <Pressable accessibilityLabel="close setup helper" onPress={close} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(20,33,61,0.28)' }} />
      <View
        accessibilityViewIsModal
        accessibilityRole="summary"
        accessibilityLabel="setup helper"
        style={{
          position: 'absolute',
          left: narrow ? 0 : undefined,
          right: narrow ? 0 : 16,
          bottom: 0,
          width: narrow ? '100%' : 420,
          maxHeight: '86%',
          zIndex: 2,
          backgroundColor: colors.cream,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          overflow: 'hidden',
        }}
      >
        <View style={{ paddingHorizontal: 18, paddingTop: 18, backgroundColor: colors.cream }}>
          {audience === 'farm' ? (
            <View style={whoRow}>
              <Text style={who}>The Main Course is a Utah farm market. Our team set up your page for you.</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={kicker}>setup {view.doneCount} of {view.total}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close setup helper" onPress={close} hitSlop={8} style={hit}>
              <Text style={quiet}>Close</Text>
            </Pressable>
          </View>
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: view.total, now: view.doneCount }}
            style={{ height: 6, borderRadius: 99, backgroundColor: colors.white, marginTop: 10, overflow: 'hidden' }}
          >
            <View style={{ width: `${view.total ? (view.doneCount / view.total) * 100 : 0}%`, height: 6, backgroundColor: colors.peri }} />
          </View>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: scrollMax, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18 + Math.max(insets.bottom, 12) }}>
          {view.steps.filter((step) => step.done).map((step) => (
            <Text key={step.id} style={check} accessibilityLabel={`${step.title}, done`}>✓ {step.title}</Text>
          ))}
          <Text style={title}>{view.complete ? 'You are set' : view.current.title}</Text>
          <Text style={body}>{view.complete ? SETUP_DONE_LINE : view.current.tip}</Text>
          {view.complete ? (
            <Pressable accessibilityRole="button" accessibilityLabel="All set" onPress={close} style={action}>
              <Text style={actionText}>All set</Text>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={view.current.action} onPress={() => openStep(view.current.id)} style={action}>
              <Text style={actionText}>{view.current.action}</Text>
            </Pressable>
          )}
          {view.complete ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel={following ? 'Next' : 'All set'} onPress={goNext} style={nextButton}>
              <Text style={nextText}>{following ? 'Next' : 'All set'}</Text>
            </Pressable>
          )}
          {faqs.length ? (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: questionsOpen }} onPress={() => setQuestionsOpen((open) => !open)} style={{ marginTop: 12, minHeight: 44, justifyContent: 'center' }}>
              <Text style={quiet}>Questions?</Text>
            </Pressable>
          ) : null}
          {questionsOpen ? faqs.map((item) => (
            <Text key={item.id} style={faq}>{item.q} {item.a}</Text>
          )) : null}
          <Pressable accessibilityRole="link" accessibilityLabel={SETUP_HELP_LABEL} onPress={() => Linking.openURL(GUIDE_SMS).catch(() => undefined)} style={{ marginTop: 4, minHeight: 44, justifyContent: 'center' }}>
            <Text style={link}>{SETUP_HELP_LABEL}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Hide for now" onPress={close} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={quiet}>Hide for now</Text>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  ) : null;
  const pinned = Platform.OS === 'web' && typeof document !== 'undefined' && sheet ? createPortal(sheet, document.body) : sheet;
  return (
    <View pointerEvents="box-none">
      {pinned}
      {controlled || shown ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={state.dismissed ? 'show setup helper' : `setup helper, ${view.doneCount} of ${view.total}`}
          accessibilityState={{ expanded: false }}
          onPress={() => { save({ ...state, dismissed: false }); setOpen(true); }}
          onLayout={(event) => setBottomBar('guide', event.nativeEvent.layout.height + bottom)}
          style={{
            position: pin,
            right: 16,
            bottom,
            zIndex: 40,
            backgroundColor: colors.navy,
            borderRadius: 999,
            paddingVertical: 12,
            paddingHorizontal: 16,
            minHeight: 44,
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.cream }}>setup {view.doneCount}/{view.total}</Text>
        </Pressable>
      )}
    </View>
  );
}

const whoRow = { marginBottom: 14 };
const who = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.navy };
const kicker = { fontFamily: 'Inter' as const, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' as const, color: colors.navy };
const title = { fontFamily: 'Inter' as const, fontSize: 22, fontWeight: '600' as const, color: colors.navy, marginTop: 12 };
const body = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 6 };
const action = { marginTop: 12, backgroundColor: colors.navy, borderRadius: 999, minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const actionText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.white };
const nextButton = { marginTop: 10, minHeight: 44, borderRadius: 999, borderWidth: 1, borderColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const nextText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const check = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.navy, marginTop: 8 };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray };
const faq = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.ink, marginTop: 8 };
const link = { fontFamily: 'Inter' as const, fontSize: 14, color: colors.navy, textDecorationLine: 'underline' as const };
const hit = { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 8 };

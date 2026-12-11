import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { createPortal } from 'react-dom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  GUIDE_SMS,
  GUIDE_TEXT_US,
  GUIDE_FAQS,
  cannedAnswerer,
  guideStorageKey,
  guideView,
  markGuideStep,
  readGuideState,
  type GuideAnswerer,
  type GuideAudience,
  type GuideFacts,
  type GuideState,
} from '../../../api/src/guide';
import { useInstallBar, useOverlay } from '../lib/overlay';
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
}) {
  const insets = useSafeAreaInsets();
  const { width } = useLayout();
  const narrow = width < 720;
  const key = guideStorageKey(audience, accountId);
  const [state, setState] = useState<GuideState | null>(null);
  const [open, setOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const installBar = useInstallBar();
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

  if (!state) return null;
  const view = guideView(audience, facts, state);
  const faqs = GUIDE_FAQS.filter((item) => item.audiences.includes(audience));
  const bankFaqs = faqs.filter((item) => item.id === 'keep' || item.id === 'monday' || item.id === 'bank');
  const bottom = Math.max(insets.bottom, 12) + 12 + (installBar && !shown ? 76 : 0);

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
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingBottom: 18 + Math.max(insets.bottom, 12) }}>
          {audience === 'farm' ? (
            <View style={whoRow}>
              {portrait ? <Image source={portrait} accessibilityLabel="Caty" style={whoPhoto} /> : null}
              <Text style={who}>The Main Course is a Utah farm market. Caty and our team set up your page for you.</Text>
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
          {view.steps.filter((step) => step.done).map((step) => (
            <Text key={step.id} style={check} accessibilityLabel={`${cap(step.title)}, done`}>✓ {cap(step.title)}</Text>
          ))}
          <Text style={title}>{view.complete ? 'You are set' : cap(view.current.title)}</Text>
          <Text style={body}>{view.complete ? 'Nice work. Text Caty if a step feels stuck.' : cap(view.current.tip)}</Text>
          {view.complete ? (
            <Pressable accessibilityRole="button" accessibilityLabel="All set" onPress={close} style={action}>
              <Text style={actionText}>All set</Text>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={cap(view.current.action)} onPress={() => openStep(view.current.id)} style={action}>
              <Text style={actionText}>{cap(view.current.action)}</Text>
            </Pressable>
          )}
          {view.complete ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel={following ? 'Next' : 'All set'} onPress={goNext} style={nextButton}>
              <Text style={nextText}>{following ? 'Next' : 'All set'}</Text>
            </Pressable>
          )}
          {view.current.id === 'bank' ? bankFaqs.map((item) => (
            <Text key={item.id} style={faq}>{cap(item.q)} {cap(item.a)}</Text>
          )) : null}
          {faqs.length ? (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: questionsOpen }} onPress={() => setQuestionsOpen((open) => !open)} style={{ marginTop: 12, minHeight: 44, justifyContent: 'center' }}>
              <Text style={quiet}>Questions?</Text>
            </Pressable>
          ) : null}
          {questionsOpen ? faqs.filter((item) => view.current.id !== 'bank' || !bankFaqs.some((bank) => bank.id === item.id)).map((item) => (
            <Text key={item.id} style={faq}>{cap(item.q)} {cap(item.a)}</Text>
          )) : null}
          <Pressable accessibilityRole="link" accessibilityLabel={`Text Caty ${GUIDE_TEXT_US}`} onPress={() => Linking.openURL(GUIDE_SMS).catch(() => undefined)} style={{ marginTop: 4, minHeight: 44, justifyContent: 'center' }}>
            <Text style={link}>Text Caty {GUIDE_TEXT_US}</Text>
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

function cap(text: string): string {
  const value = text.trim();
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const whoRow = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, marginBottom: 14 };
const whoPhoto = { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white };
const who = { flex: 1, fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.navy };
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

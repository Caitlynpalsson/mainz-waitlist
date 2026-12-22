import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GUIDE_SMS,
  LOOKS_RIGHT,
  MAKE_EDITS,
  OFFICIAL_TRUST,
  SETUP_DONE_LINE,
  SETUP_HELP_LABEL,
  SETUP_PAGE_SUBTITLE,
  SKIP_FOR_NOW,
  letterNote,
  setupStepLabel,
  type FarmStepPreview,
  type GuideFaq,
  type GuideViewStep,
} from '../../../api/src/guide';
import { Logo } from './logo';
import { SetupButton, keyboardFocus, setupCaption, useKeyboardFocusRing } from './setupTask';
import { colors, useLayout } from '../theme';

export type SetupLookModel = {
  steps: GuideViewStep[];
  current: GuideViewStep;
  doneCount: number;
  total: number;
  complete: boolean;
};

type LookHandlers = {
  view: SetupLookModel;
  farmName: string;
  heroPhoto?: string;
  heroName?: string;
  faqs: GuideFaq[];
  questionsOpen: boolean;
  onToggleQuestions: () => void;
  onAction: () => void;
  onNext: () => void;
  onConfirm?: () => void;
  onClose: () => void;
  onOpenStep: (stepId: string) => void;
  notice?: string;
  preview?: FarmStepPreview;
};

const serif = 'Georgia';
const ink = '#2C2416';
const paper = '#F6F1E4';
const desk = '#E7DCC8';
const muted = '#6E6256';

export function LetterLook(props: LookHandlers) {
  const insets = useSafeAreaInsets();
  const { width } = useLayout();
  const narrow = width < 720;
  const { view } = props;
  const following = nextStep(view);
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: desk }}
      contentContainerStyle={{
        paddingTop: Math.max(insets.top, 16),
        paddingBottom: 28 + Math.max(insets.bottom, 12),
        paddingHorizontal: narrow ? 12 : 24,
        alignItems: 'center',
      }}
    >
      <View style={[sheet, narrow ? { width: '100%' } : { width: 460 }, grain]}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={props.onClose} hitSlop={8} style={hit}>
            <Text style={quiet}>Close</Text>
          </Pressable>
        </View>
        <Text style={letterName}>{props.farmName.trim() || 'Your farm'}</Text>
        <Text style={letterBody}>{letterNote(props.farmName)}</Text>
        <Text style={signLine}>The Main Course</Text>
        <View style={rule} />
        {view.complete ? <Text style={letterBody}>You are set. {SETUP_DONE_LINE}</Text> : null}
        {view.steps.map((step) => {
          const current = !view.complete && step.id === view.current.id;
          return (
            <View key={step.id} style={{ marginTop: 18 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                <View style={[dot, step.done ? dotOn : current ? dotNow : null]}>
                  {step.done ? <Text style={dotMark}>✓</Text> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[stepTitle, !current && !step.done ? { color: muted } : null]}>{step.title}</Text>
                  {current ? <Text style={stepTip}>{step.tip}</Text> : null}
                </View>
              </View>
              {current ? (
                <View style={{ marginTop: 14 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={step.action} onPress={props.onAction} style={fillBtn}>
                    <Text style={fillText}>{step.action}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={following ? 'Next' : 'All set'} onPress={props.onNext} style={ghostBtn}>
                    <Text style={ghostText}>{following ? 'Next' : 'All set'}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
        {view.complete ? (
          <Pressable accessibilityRole="button" accessibilityLabel="All set" onPress={props.onClose} style={[fillBtn, { marginTop: 22 }]}>
            <Text style={fillText}>All set</Text>
          </Pressable>
        ) : null}
        <GuideExtras {...props} tone="letter" />
      </View>
    </ScrollView>
  );
}

export function OfficialLook(props: LookHandlers) {
  const insets = useSafeAreaInsets();
  const { width } = useLayout();
  const narrow = width < 720;
  const { view } = props;
  const following = nextStep(view);
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#F6F7F8' }}
      contentContainerStyle={{
        paddingTop: Math.max(insets.top, 20) + 8,
        paddingBottom: 32 + Math.max(insets.bottom, 12),
        paddingHorizontal: narrow ? 16 : 24,
        alignItems: 'center',
      }}
    >
      <View style={{ width: '100%', maxWidth: 440 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Logo size={18} onPress={false} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={props.onClose} hitSlop={8} style={hit}>
            <Text style={quiet}>Close</Text>
          </Pressable>
        </View>
        <Text style={officialFarm}>{props.farmName.trim() || 'Your farm'}</Text>
        <Text style={officialKicker}>Setup {view.doneCount} of {view.total}</Text>
        <View style={stepper}>
          {view.steps.map((step, index) => {
            const on = step.done || (!view.complete && step.id === view.current.id);
            const last = index === view.steps.length - 1;
            return (
              <View key={step.id} style={{ flexDirection: 'row', alignItems: 'center', flex: last ? 0 : 1 }}>
                <View style={[stepDot, on ? stepDotOn : null]} accessibilityLabel={`${step.title}${step.done ? ', done' : ''}`}>
                  <Text style={[stepNum, on ? { color: colors.white } : null]}>{step.done ? '✓' : index + 1}</Text>
                </View>
                {last ? null : <View style={[stepLine, step.done ? { backgroundColor: colors.navy } : null]} />}
              </View>
            );
          })}
        </View>
        <View style={officialCard}>
          <Text style={officialTitle}>{view.complete ? 'You are set' : view.current.title}</Text>
          <Text style={officialBody}>{view.complete ? SETUP_DONE_LINE : view.current.tip}</Text>
          {view.complete ? (
            <Pressable accessibilityRole="button" accessibilityLabel="All set" onPress={props.onClose} style={navyBtn}>
              <Text style={fillText}>All set</Text>
            </Pressable>
          ) : (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={view.current.action} onPress={props.onAction} style={navyBtn}>
                <Text style={fillText}>{view.current.action}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={following ? 'Next' : 'All set'} onPress={props.onNext} style={lineBtn}>
                <Text style={lineText}>{following ? 'Next' : 'All set'}</Text>
              </Pressable>
            </>
          )}
        </View>
        <View style={trustRow}>
          {OFFICIAL_TRUST.map((item) => (
            <Text key={item} style={trustItem}>{item}</Text>
          ))}
        </View>
        <GuideExtras {...props} tone="official" />
      </View>
    </ScrollView>
  );
}

const STEP_LABELS = ['your profile', 'products and prices', 'photos', 'connect your bank', 'our team gives it a look'];

export function PageLook(props: LookHandlers) {
  const insets = useSafeAreaInsets();
  const { desktop } = useLayout();
  const { view } = props;
  const current = view.complete ? null : view.current;
  const progress = view.total ? (view.doneCount / view.total) * 100 : 0;
  return (
    <View style={[{ width: '100%', maxWidth: desktop ? 480 : undefined, alignSelf: 'center', backgroundColor: colors.white, paddingHorizontal: 24 }, tilesBottom(insets.bottom)]}>
      <View style={pageBar}>
        <CloseSetup onPress={props.onClose} />
        <Text style={pageCount}>{setupStepLabel(view.doneCount, view.total, view.complete)}</Text>
        <View style={{ width: 44 }} />
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: view.total, now: view.doneCount }} style={pageTrack}>
        <View style={{ width: `${progress}%`, height: 4, backgroundColor: colors.navy, borderRadius: 999 }} />
      </View>
      <Text style={pageFarm}>{props.farmName.trim() || 'your farm'}</Text>
      <Text style={pageName}>set up your farm page</Text>
      <Text style={pageLead}>five quick steps. you can stop and come back anytime.</Text>
      {props.notice ? <Text style={savedNote}>{props.notice}</Text> : null}
      {current ? (
        <View accessibilityLabel={`${current.title}, current`} style={stepCard}>
          <Text style={tileTitle}>{current.title}</Text>
          {props.preview?.prefilled && props.preview.lines.length ? (
            <View style={{ marginTop: 8 }}>
              {props.preview.lines.map((line) => (
                <Text key={line} style={previewLine}>{line}</Text>
              ))}
            </View>
          ) : (
            <Text style={pageTip}>{current.tip}</Text>
          )}
          <SetupButton compact label={props.preview?.prefilled ? LOOKS_RIGHT : current.action} onPress={props.preview?.prefilled ? (props.onConfirm || props.onNext) : props.onAction} style={{ marginTop: 16 }} />
          <Pressable accessibilityRole="button" accessibilityLabel={props.preview?.prefilled ? MAKE_EDITS : SKIP_FOR_NOW} onPress={props.preview?.prefilled ? props.onAction : props.onNext} hitSlop={{ top: 8, bottom: 12, left: 20, right: 20 }} style={cardSkip}>
            <Text style={cardSkipText}>{props.preview?.prefilled ? MAKE_EDITS : SKIP_FOR_NOW}</Text>
          </Pressable>
        </View>
      ) : (
        <View accessibilityLabel="you are set" style={stepCard}>
          <Text style={tileTitle}>you are set</Text>
          <Text style={pageTip}>{SETUP_DONE_LINE}</Text>
          <SetupButton compact label="all set" onPress={props.onClose} style={{ marginTop: 16 }} />
        </View>
      )}
      <Text style={listHeading}>all five steps</Text>
      <View style={{ marginTop: 8 }}>
        {view.steps.map((step, index) => {
          const on = !view.complete && step.id === view.current.id;
          return (
            <Pressable
              key={step.id}
              accessibilityRole="button"
              accessibilityLabel={`${STEP_LABELS[index] || step.title}${step.done ? ', done' : on ? ', current' : ''}`}
              onPress={() => props.onOpenStep(step.id)}
              style={stepRow}
            >
              <View style={[stepRing, step.done ? stepRingDone : on ? stepRingNow : null]}>
                {step.done ? <Text style={stepCheck}>✓</Text> : null}
              </View>
              <Text style={[stepRowText, on || step.done ? { fontWeight: '600', color: colors.navy } : null]}>{STEP_LABELS[index] || step.title}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="link" accessibilityLabel={SETUP_HELP_LABEL} onPress={() => Linking.openURL(GUIDE_SMS).catch(() => undefined)} style={skipHit}>
        <Text style={helpLine}>{SETUP_HELP_LABEL}</Text>
      </Pressable>
    </View>
  );
}

function GuideExtras({ faqs, questionsOpen, onToggleQuestions, onClose, tone }: LookHandlers & { tone: 'letter' | 'official' | 'page' }) {
  useKeyboardFocusRing();
  const answer = tone === 'letter' ? letterAnswer : faq;
  return (
    <View style={{ marginTop: tone === 'page' ? 16 : 8 }}>
      {faqs.length ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: questionsOpen }} {...keyboardFocus} onPress={onToggleQuestions} style={hit}>
          <Text style={[quiet, tone === 'page' ? { color: setupCaption } : tone === 'letter' ? { color: muted } : null]}>Questions?</Text>
        </Pressable>
      ) : null}
      {questionsOpen ? faqs.map((item) => (
        <Text key={item.id} style={answer}>{item.q} {item.a}</Text>
      )) : null}
      <Pressable accessibilityRole="link" accessibilityLabel={SETUP_HELP_LABEL} {...keyboardFocus} onPress={() => Linking.openURL(GUIDE_SMS).catch(() => undefined)} style={hit}>
        <Text style={tone === 'letter' ? letterLink : tone === 'page' ? pageLink : link}>{SETUP_HELP_LABEL}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Hide for now" {...keyboardFocus} onPress={onClose} style={hit}>
        <Text style={[quiet, tone === 'page' ? { color: setupCaption } : tone === 'letter' ? { color: muted } : null]}>Hide for now</Text>
      </Pressable>
    </View>
  );
}

function CloseSetup({ onPress }: { onPress: () => void }) {
  useKeyboardFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      onPress={onPress}
      {...keyboardFocus}
      hitSlop={8}
      style={hit}
    >
      <Text style={{ fontFamily: 'Inter', fontSize: 20, lineHeight: 24, color: colors.navy }}>x</Text>
    </Pressable>
  );
}

function nextStep(view: SetupLookModel) {
  const index = view.steps.findIndex((step) => step.id === view.current.id);
  return view.steps[index + 1];
}

const grain = Platform.OS === 'web'
  ? ({ backgroundImage: 'radial-gradient(rgba(92, 68, 32, 0.08) 0.7px, transparent 0.7px)', backgroundSize: '6px 6px' } as object)
  : null;
const sheet = { backgroundColor: paper, borderRadius: 18, paddingHorizontal: 22, paddingTop: 8, paddingBottom: 22, borderWidth: 1, borderColor: 'rgba(92, 68, 32, 0.16)' };
const letterName = { fontFamily: serif, fontSize: 36, lineHeight: 42, color: ink, marginTop: 8 };
const letterBody = { fontFamily: serif, fontSize: 18, lineHeight: 30, color: '#3C332A', marginTop: 18 };
const signLine = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, letterSpacing: 0.2, color: ink, marginTop: 22 };
const rule = { height: 1, backgroundColor: 'rgba(92, 68, 32, 0.18)', marginTop: 22 };
const dot = { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#C4B49A', marginTop: 2, alignItems: 'center' as const, justifyContent: 'center' as const };
const dotOn = { backgroundColor: '#5C4030', borderColor: '#5C4030' };
const dotNow = { borderColor: '#5C4030', backgroundColor: '#EFE4D0' };
const dotMark = { color: paper, fontSize: 12, fontWeight: '700' as const, marginTop: -1 };
const stepTitle = { fontFamily: serif, fontSize: 20, lineHeight: 26, color: ink };
const stepTip = { fontFamily: serif, fontSize: 16, lineHeight: 24, color: '#3C332A', marginTop: 6 };
const fillBtn = { minHeight: 48, borderRadius: 999, backgroundColor: '#5C4030', alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const fillText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.white };
const ghostBtn = { minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: '#5C4030', alignItems: 'center' as const, justifyContent: 'center' as const, marginTop: 10 };
const ghostText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: '#5C4030' };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray, textTransform: 'lowercase' as const };
const hit = { minHeight: 44, justifyContent: 'center' as const };
const officialFarm = { fontFamily: 'Inter' as const, fontSize: 26, lineHeight: 32, fontWeight: '600' as const, color: colors.navy, marginTop: 22 };
const officialKicker = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray, marginTop: 6 };
const stepper = { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: 22 };
const stepDot = { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: '#D5D8DE', backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const };
const stepDotOn = { backgroundColor: colors.navy, borderColor: colors.navy };
const stepNum = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, color: colors.gray };
const stepLine = { flex: 1, height: 2, backgroundColor: '#E1E3E8', marginHorizontal: 4 };
const officialCard = { marginTop: 22, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: '#E6E8EC', padding: 20 };
const officialTitle = { fontFamily: 'Inter' as const, fontSize: 22, lineHeight: 28, fontWeight: '600' as const, color: colors.navy };
const officialBody = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.ink, marginTop: 8 };
const navyBtn = { marginTop: 16, minHeight: 48, borderRadius: 12, backgroundColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const lineBtn = { marginTop: 10, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const };
const lineText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const trustRow = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, justifyContent: 'space-between' as const, gap: 8, marginTop: 18 };
const trustItem = { fontFamily: 'Inter' as const, fontSize: 12, lineHeight: 16, color: colors.navy, flexGrow: 1, flexBasis: 100, textAlign: 'center' as const };
const faq = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.ink, marginTop: 8 };
const letterAnswer = { fontFamily: serif, fontSize: 16, lineHeight: 24, color: '#3C332A', marginTop: 10 };
const link = { fontFamily: 'Inter' as const, fontSize: 14, color: colors.navy, textDecorationLine: 'underline' as const };
const pageLink = { fontFamily: 'Inter' as const, fontSize: 14, color: colors.navy };
const letterLink = { fontFamily: serif, fontSize: 16, color: '#5C4030', textDecorationLine: 'underline' as const };
const pageBar = { minHeight: 56, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const };
const lower = { textTransform: 'lowercase' as const };
const pageFarm = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.gray, marginTop: 24, ...lower };
const pageName = { fontFamily: 'Inter' as const, fontSize: 28, lineHeight: 34, fontWeight: '600' as const, color: colors.navy, marginTop: 8, letterSpacing: -0.28 };
const pageLead = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: colors.gray, marginTop: 8 };
const pageCount = { fontFamily: 'Inter' as const, fontSize: 12, lineHeight: 16, color: colors.gray, textAlign: 'center' as const, ...lower };
const savedNote = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, fontWeight: '600' as const, color: colors.navy, marginTop: 8 };
const pageTrack = { height: 4, borderRadius: 999, backgroundColor: colors.hair, marginTop: 8, overflow: 'hidden' as const };
const stepCard = { backgroundColor: colors.cream, borderRadius: 16, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, marginTop: 24 };
const skipHit = { minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const, marginTop: 8 };
const cardSkip = { alignItems: 'center' as const, justifyContent: 'center' as const, marginTop: 8, paddingVertical: 2 };
const cardSkipText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, fontWeight: '400' as const, color: '#5A6475', textTransform: 'lowercase' as const };

const listHeading = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: colors.navy, marginTop: 32 };
const stepRow = { minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 16 };
const stepRing = { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: '#8A909E', alignItems: 'center' as const, justifyContent: 'center' as const };
const stepRingNow = { borderWidth: 2, borderColor: colors.navy };
const stepRingDone = { backgroundColor: colors.navy, borderColor: colors.navy };
const stepCheck = { color: colors.white, fontSize: 12, fontWeight: '600' as const, marginTop: -1 };
const stepRowText = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '400' as const, color: colors.gray };
const helpLine = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, fontWeight: '600' as const, color: colors.navy, marginTop: 16 };
const pageBtn = { marginTop: 20, minHeight: 48, borderRadius: 999, backgroundColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const pageNext = { marginTop: 10, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: colors.navy, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const tile = { borderRadius: 12, padding: 16, borderWidth: 1 };
const tileNow = { backgroundColor: colors.white, borderColor: '#E5E7EB' };
const tileCompact = { minHeight: 44, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14, borderWidth: 0, backgroundColor: '#F3F4F6', flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 };

function tilesBottom(inset: number) {
  if (Platform.OS === 'web') return { paddingBottom: 'calc(48px + env(safe-area-inset-bottom, 0px))' } as object;
  return { paddingBottom: 48 + inset };
}
const checkMark = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const compactTitle = { flex: 1, fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 20, fontWeight: '600' as const, color: colors.navy, ...lower };
const tileTitle = { fontFamily: 'Inter' as const, fontSize: 17, lineHeight: 22, fontWeight: '600' as const, color: colors.navy, ...lower };
const pageTip = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: setupCaption, marginTop: 8, ...lower };
const previewLine = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.navy, marginTop: 4 };

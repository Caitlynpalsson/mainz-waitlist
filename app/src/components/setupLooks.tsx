import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GUIDE_SMS,
  GUIDE_TEXT_US,
  OFFICIAL_TRUST,
  letterNote,
  type GuideFaq,
  type GuideViewStep,
} from '../../../api/src/guide';
import { FoodImage } from './ui';
import { Logo } from './logo';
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
  onClose: () => void;
  onOpenStep: (stepId: string) => void;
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
        <Text style={sign}>Caty</Text>
        <Text style={signLine}>Caty, The Main Course</Text>
        <View style={rule} />
        {view.complete ? <Text style={letterBody}>You are set. Nice work. Text Caty if a step feels stuck.</Text> : null}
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
          <Text style={officialBody}>{view.complete ? 'Nice work. Text Caty if a step feels stuck.' : view.current.tip}</Text>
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

export function PageLook(props: LookHandlers) {
  const { width, desktop } = useLayout();
  const frame = Math.min(width - (desktop ? 80 : 40), 720);
  const [heroW, setHeroW] = useState(frame);
  const [peek, setPeek] = useState<string | null>(null);
  const { view } = props;
  const following = nextStep(view);
  const photoName = props.heroName || props.farmName || 'farm';
  return (
    <View style={{ width: '100%', alignSelf: 'stretch', paddingBottom: 8 }}>
      <View onLayout={(event) => setHeroW(event.nativeEvent.layout.width)} style={{ width: '100%', borderRadius: 20, overflow: 'hidden', backgroundColor: colors.cream }}>
        {heroW > 0 ? (
          <FoodImage photo={props.heroPhoto || ''} name={photoName} width={heroW} height={Math.max(180, Math.round(heroW * 0.58))} />
        ) : null}
      </View>
      <Text style={pageName}>{props.farmName.trim() || 'Your farm'}</Text>
      {view.complete ? <Text style={pageIntro}>You are set. Nice work. Text Caty if a step feels stuck.</Text> : null}
      <View style={{ marginTop: 18, gap: 12 }}>
        {view.steps.map((step, index) => {
          const current = !view.complete && step.id === view.current.id;
          const open = current || peek === step.id;
          const body = (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={[tileIndex, current || step.done ? { backgroundColor: colors.navy } : null]}>
                  <Text style={[tileIndexText, current || step.done ? { color: colors.white } : null]}>{step.done ? '✓' : index + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={tileTitle}>{step.title}</Text>
                  <Text style={tileState}>{step.done ? 'Done' : current ? 'Current' : 'Upcoming'}</Text>
                </View>
              </View>
              {open ? (
                <View style={{ marginTop: 14 }}>
                  <Text style={pageTip}>{step.tip}</Text>
                  {current ? (
                    <>
                      <Pressable accessibilityRole="button" accessibilityLabel={step.action} onPress={props.onAction} style={navyBtn}>
                        <Text style={fillText}>{step.action}</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={following ? 'Next' : 'All set'} onPress={props.onNext} style={lineBtn}>
                        <Text style={lineText}>{following ? 'Next' : 'All set'}</Text>
                      </Pressable>
                    </>
                  ) : null}
                </View>
              ) : null}
            </>
          );
          if (current) {
            return (
              <View key={step.id} accessibilityLabel={`${step.title}, current`} style={[tile, tileNow]}>
                {body}
              </View>
            );
          }
          return (
            <Pressable
              key={step.id}
              accessibilityRole="button"
              accessibilityLabel={`${step.title}${step.done ? ', done' : ', upcoming'}`}
              onPress={() => {
                if (step.done) props.onOpenStep(step.id);
                else setPeek(peek === step.id ? null : step.id);
              }}
              style={[tile, step.done ? tileDone : tileWait]}
            >
              {body}
            </Pressable>
          );
        })}
      </View>
      {view.complete ? (
        <Pressable accessibilityRole="button" accessibilityLabel="All set" onPress={props.onClose} style={[navyBtn, { marginTop: 16 }]}>
          <Text style={fillText}>All set</Text>
        </Pressable>
      ) : null}
      <GuideExtras {...props} tone="page" />
    </View>
  );
}

function GuideExtras({ faqs, questionsOpen, onToggleQuestions, onClose, tone }: LookHandlers & { tone: 'letter' | 'official' | 'page' }) {
  const answer = tone === 'letter' ? letterAnswer : faq;
  return (
    <View style={{ marginTop: 8 }}>
      {faqs.length ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: questionsOpen }} onPress={onToggleQuestions} style={hit}>
          <Text style={[quiet, tone === 'letter' ? { color: muted } : null]}>Questions?</Text>
        </Pressable>
      ) : null}
      {questionsOpen ? faqs.map((item) => (
        <Text key={item.id} style={answer}>{item.q} {item.a}</Text>
      )) : null}
      <Pressable accessibilityRole="link" accessibilityLabel={`Text Caty ${GUIDE_TEXT_US}`} onPress={() => Linking.openURL(GUIDE_SMS).catch(() => undefined)} style={hit}>
        <Text style={tone === 'letter' ? letterLink : link}>Text Caty {GUIDE_TEXT_US}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Hide for now" onPress={onClose} style={hit}>
        <Text style={[quiet, tone === 'letter' ? { color: muted } : null]}>Hide for now</Text>
      </Pressable>
    </View>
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
const sign = { fontFamily: 'Scr', fontSize: 40, lineHeight: 52, color: '#5C4030', marginTop: 18 };
const signLine = { fontFamily: 'Inter' as const, fontSize: 13, letterSpacing: 0.3, color: muted, marginTop: 2 };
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
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, color: colors.gray };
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
const letterLink = { fontFamily: serif, fontSize: 16, color: '#5C4030', textDecorationLine: 'underline' as const };
const pageName = { fontFamily: 'Inter' as const, fontSize: 28, lineHeight: 34, fontWeight: '600' as const, color: colors.navy, marginTop: 16 };
const pageIntro = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.ink, marginTop: 8 };
const tile = { borderRadius: 18, padding: 16, borderWidth: 1 };
const tileNow = { backgroundColor: colors.white, borderColor: colors.navy };
const tileDone = { backgroundColor: '#F7F5EE', borderColor: 'rgba(20,33,61,0.08)' };
const tileWait = { backgroundColor: '#F7F7F5', borderColor: 'transparent' };
const tileIndex = { width: 32, height: 32, borderRadius: 16, backgroundColor: '#E6E8EC', alignItems: 'center' as const, justifyContent: 'center' as const };
const tileIndexText = { fontFamily: 'Inter' as const, fontSize: 13, fontWeight: '600' as const, color: colors.gray };
const tileTitle = { fontFamily: 'Inter' as const, fontSize: 17, lineHeight: 22, fontWeight: '600' as const, color: colors.navy };
const tileState = { fontFamily: 'Inter' as const, fontSize: 12, lineHeight: 16, color: colors.gray, marginTop: 2 };
const pageTip = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.ink };

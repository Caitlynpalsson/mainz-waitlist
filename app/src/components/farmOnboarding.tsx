import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View, type TextStyle } from 'react-native';
import {
  INVENTORY_WHERE,
  INVENTORY_WHERE_LINE,
  INVENTORY_WHERE_SKIP,
  INVENTORY_WHERE_TITLE,
  ONBOARDING_DONE,
  ONBOARDING_SMS,
  ONBOARDING_STEPS,
  ONBOARDING_TEXT_LINE,
  ONBOARDING_TEXT_US,
  ONBOARDING_WELCOME,
  PAY_STEP_LINE,
  PAYDAY_LINE,
  PAY_STEP_TITLE,
  type InventoryWhere,
  type OnboardingStep,
  type PayPref,
} from '../../../api/src/listing';
import { BANK_TASK_LINE, SETUP_HELP_LABEL, SETUP_PAY_SECURE, SETUP_PAY_TITLE } from '../../../api/src/guide';
import { SetupButton, SetupTaskFrame } from './setupTask';
import { colors } from '../theme';
import { FoodImage, Pill, PrimaryButton } from './ui';

export type OnboardingAnswers = {
  reachVia: '' | 'text' | 'email';
  reachEmail: string;
  payPref: '' | PayPref;
  payoutConnected?: boolean;
  pickupNote: string;
  pickupOk: boolean;
  inventoryWhere?: '' | InventoryWhere;
};

export function FarmOnboarding({
  step,
  answers,
  pickupLines,
  photo,
  preview,
  busy,
  error,
  onBack,
  onSeePage,
  onNext,
  suggestedEmail,
  onConnectBank,
  onCheckBank,
  fromSetup,
  backLabel,
  onPreferCheck,
}: {
  step: OnboardingStep;
  answers: OnboardingAnswers;
  pickupLines: string[];
  photo?: string;
  preview: boolean;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSeePage: () => void;
  onNext: (patch: Partial<OnboardingAnswers> & { done?: boolean; reachPhone?: string }) => void;
  suggestedEmail?: string;
  onConnectBank?: (email: string) => void;
  onCheckBank?: () => void;
  /** Opened from the tile page. Sentence case, and Back returns to the tiles. */
  fromSetup?: boolean;
  backLabel?: string;
  onPreferCheck?: () => void;
}) {
  const [via, setVia] = useState(answers.reachVia || 'email');
  const [email, setEmail] = useState(answers.reachEmail);
  const [bankEmail, setBankEmail] = useState(answers.reachEmail || suggestedEmail || '');
  useEffect(() => {
    if (!bankEmail && (answers.reachEmail || suggestedEmail)) setBankEmail(answers.reachEmail || suggestedEmail || '');
  }, [answers.reachEmail, suggestedEmail, bankEmail]);
  const [phone, setPhone] = useState('');
  const [payoutPhase, setPayoutPhase] = useState<'choose' | 'connected'>(answers.payoutConnected ? 'connected' : 'choose');
  useEffect(() => {
    if (answers.payoutConnected) setPayoutPhase('connected');
  }, [answers.payoutConnected]);
  const [editing, setEditing] = useState(false);
  const [pickupText, setPickupText] = useState(answers.pickupNote || pickupLines.join('\n'));
  const shown = answers.pickupNote || pickupLines.join('\n');
  const [inventoryWhere, setInventoryWhere] = useState<'' | InventoryWhere>(answers.inventoryWhere || '');

  if (fromSetup && step === 'pay') {
    return (
      <SetupTaskFrame
        title={payoutPhase === 'connected' ? "You're connected" : SETUP_PAY_TITLE}
        subtitle={payoutPhase === 'connected' ? 'Paid every Monday. It usually lands in 1 to 3 days.' : BANK_TASK_LINE}
        onBack={onBack}
        onDone={onBack}
        hideDone
      >
        {payoutPhase === 'choose' ? (
          <>
            <Text style={[quiet, { color: '#3E4654' }]}>{SETUP_PAY_SECURE}</Text>
            {answers.reachEmail ? null : (
              <TextInput
                value={bankEmail}
                onChangeText={setBankEmail}
                placeholder="Email for Stripe"
                placeholderTextColor="#3E4654"
                autoCapitalize="none"
                autoComplete="email"
                inputMode="email"
                keyboardType="email-address"
                accessibilityLabel="Email for Stripe"
                style={field}
              />
            )}
            <SetupButton
              label={busy ? 'Opening…' : 'Connect my bank'}
              disabled={busy || (!answers.reachEmail && !bankEmail.includes('@'))}
              onPress={() => onConnectBank?.(answers.reachEmail || bankEmail)}
              style={{ marginTop: 24 }}
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Rather get a check?" onPress={() => onPreferCheck?.()} style={{ marginTop: 16, minHeight: 44, justifyContent: 'center' }} disabled={busy}>
              <Text style={setupLink}>Rather get a check?</Text>
            </Pressable>
            <Pressable accessibilityRole="link" accessibilityLabel={SETUP_HELP_LABEL} onPress={() => Linking.openURL(ONBOARDING_SMS).catch(() => undefined)} style={{ marginTop: 8, minHeight: 44, justifyContent: 'center' }}>
              <Text style={[quiet, { color: '#3E4654' }]}>{SETUP_HELP_LABEL}</Text>
            </Pressable>
          </>
        ) : null}
        {error ? <Text style={quiet}>{error}</Text> : null}
      </SetupTaskFrame>
    );
  }

  return (
    <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', alignItems: 'center', paddingTop: 12 }}>
      {step === 'welcome' ? (
        <>
          <Text style={headline}>{ONBOARDING_WELCOME}</Text>
          <View style={{ marginTop: 28, width: '100%' }}>
            <PrimaryButton label="let's go" onPress={() => onNext({})} />
          </View>
        </>
      ) : null}
      {step === 'reach' ? (
        <>
          <Text style={headline}>how should we reach you?</Text>
          <View style={row}>
            <Pill cream={via !== 'text'} on={via === 'text'} label="text" onPress={() => setVia('text')} />
            <Pill cream={via !== 'email'} on={via === 'email'} label="email" onPress={() => setVia('email')} />
          </View>
          {via === 'email' ? (
            <TextInput value={email} onChangeText={setEmail} placeholder="email" placeholderTextColor={colors.gray} autoCapitalize="none" keyboardType="email-address" accessibilityLabel="email" style={field} />
          ) : (
            <TextInput value={phone} onChangeText={setPhone} placeholder="your number" placeholderTextColor={colors.gray} keyboardType="phone-pad" accessibilityLabel="your number" style={field} />
          )}
          <View style={{ marginTop: 28, width: '100%' }}>
            <PrimaryButton label={busy ? 'saving…' : 'next'} disabled={busy} onPress={() => onNext({ reachVia: via, reachEmail: email, reachPhone: via === 'text' ? phone : '' })} />
          </View>
        </>
      ) : null}
      {step === 'pay' && payoutPhase === 'connected' ? (
        <>
          <Text style={headline}>{fromSetup ? "You're connected" : "you're connected"}</Text>
          <Text style={quiet}>{fromSetup ? 'Paid every Monday. It usually lands in 1 to 3 days.' : 'your first payday is monday. it usually lands in 1 to 3 days.'}</Text>
          <View style={{ marginTop: 28, width: '100%' }}>
            {fromSetup ? (
              <PrimaryButton label="back to setup" onPress={onBack} />
            ) : (
              <PrimaryButton label={busy ? 'saving…' : 'next'} disabled={busy} onPress={() => onNext({ payPref: 'bank transfer', payoutConnected: true })} />
            )}
          </View>
        </>
      ) : null}
      {step === 'pay' && payoutPhase === 'choose' ? (
        <>
          <Text style={headline}>{fromSetup ? SETUP_PAY_TITLE : PAY_STEP_TITLE}</Text>
          {fromSetup ? <Text style={quiet}>{SETUP_PAY_SECURE}</Text> : (
            <>
              <Text style={quiet}>about 5 minutes. have your ID and bank login ready. we never see your details.</Text>
              <Text style={quiet}>{PAY_STEP_LINE}</Text>
            </>
          )}
          <Text style={quiet}>{fromSetup ? 'Paid every Monday. It usually lands in 1 to 3 days.' : PAYDAY_LINE}</Text>
          {answers.reachEmail ? null : (
            <TextInput
              value={bankEmail}
              onChangeText={setBankEmail}
              placeholder={fromSetup ? 'Email for Stripe' : 'email for stripe'}
              placeholderTextColor={colors.gray}
              autoCapitalize="none"
              keyboardType="email-address"
              accessibilityLabel={fromSetup ? 'Email for Stripe' : 'email for stripe'}
              style={field}
            />
          )}
          <View style={{ marginTop: 28, width: '100%' }}>
            <PrimaryButton
              label={busy ? 'opening…' : fromSetup ? 'Connect my bank' : 'connect my bank'}
              disabled={busy || (!answers.reachEmail && !bankEmail.includes('@'))}
              onPress={() => onConnectBank?.(answers.reachEmail || bankEmail)}
            />
          </View>
          <Pressable onPress={() => fromSetup ? onPreferCheck?.() : onNext({ payPref: 'check', payoutConnected: false })} style={{ marginTop: 16 }} disabled={busy}>
            <Text style={fromSetup ? setupLink : link}>{fromSetup ? 'Rather get a check?' : 'rather get a check?'}</Text>
          </Pressable>
          <TextUsLine style={quiet} />
        </>
      ) : null}
      {step === 'pickup' ? (
        <>
          <Text style={headline}>when can shoppers pick up?</Text>
          {editing ? (
            <TextInput value={pickupText} onChangeText={setPickupText} multiline placeholder="pickup times" placeholderTextColor={colors.gray} accessibilityLabel="pickup times" style={[field, { minHeight: 96, textAlign: 'left' }]} />
          ) : (
            <Text style={body}>{shown || 'by appointment'}</Text>
          )}
          <View style={{ marginTop: 28, width: '100%' }}>
            <PrimaryButton
              label={editing ? (busy ? 'saving…' : 'save') : 'looks right'}
              disabled={busy}
              onPress={() => onNext(editing ? { pickupOk: false, pickupNote: pickupText } : { pickupOk: true, pickupNote: '' })}
            />
          </View>
          {!editing ? (
            <Pressable onPress={() => setEditing(true)} style={{ marginTop: 16 }}>
              <Text style={link}>edit</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}
      {step === 'stock' ? (
        <>
          <Text style={headline}>{INVENTORY_WHERE_TITLE}</Text>
          <Text style={quiet}>{INVENTORY_WHERE_LINE}</Text>
          <View style={row}>
            {INVENTORY_WHERE.map((choice) => (
              <Pill
                key={choice}
                cream={inventoryWhere !== choice}
                on={inventoryWhere === choice}
                label={choice}
                onPress={() => setInventoryWhere(choice)}
              />
            ))}
          </View>
          <View style={{ marginTop: 28, width: '100%' }}>
            <PrimaryButton label={busy ? 'saving…' : 'next'} disabled={busy} onPress={() => onNext({ inventoryWhere })} />
          </View>
          <Pressable onPress={() => onNext({ inventoryWhere: answers.inventoryWhere || '' })} style={{ marginTop: 16 }} disabled={busy}>
            <Text style={link}>{INVENTORY_WHERE_SKIP}</Text>
          </Pressable>
        </>
      ) : null}
      {step === 'done' ? (
        <>
          {photo ? (
            <View style={{ width: 72, height: 72, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.cream, marginBottom: 8 }}>
              <FoodImage photo={photo} name="" width={72} height={72} />
            </View>
          ) : (
            <View style={check}>
              <Text style={{ fontFamily: 'Inter', fontSize: 22, color: colors.navy }}>✓</Text>
            </View>
          )}
          <Text style={headline}>you're all set</Text>
          <Text style={body}>{ONBOARDING_DONE}</Text>
          <TextUsLine style={body} />
          <View style={{ marginTop: 28, width: '100%' }}>
            <PrimaryButton label="see my page" onPress={onSeePage} />
          </View>
        </>
      ) : null}
      {error ? <Text style={quiet}>{error}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={backLabel || 'back'} onPress={onBack} style={{ marginTop: 22, minHeight: 44, justifyContent: 'center' }}>
        <Text style={link}>{backLabel || 'back'}</Text>
      </Pressable>
    </View>
  );
}

export function TextUsLine({ style }: { style?: TextStyle }) {
  const [before, after] = ONBOARDING_TEXT_LINE.split(ONBOARDING_TEXT_US);
  return (
    <Text style={style}>
      {before}
      <Text
        accessibilityRole="link"
        onPress={() => Linking.openURL(ONBOARDING_SMS).catch(() => undefined)}
        style={{ color: colors.navy }}
      >
        {ONBOARDING_TEXT_US}
      </Text>
      {after}
    </Text>
  );
}

export function nextOnboardingStep(step: OnboardingStep): OnboardingStep | null {
  const index = ONBOARDING_STEPS.indexOf(step);
  return index >= 0 && index < ONBOARDING_STEPS.length - 1 ? ONBOARDING_STEPS[index + 1] : null;
}

export function prevOnboardingStep(step: OnboardingStep): OnboardingStep | null {
  const index = ONBOARDING_STEPS.indexOf(step);
  return index > 0 ? ONBOARDING_STEPS[index - 1] : null;
}

const headline = { fontFamily: 'Inter' as const, fontSize: 28, fontWeight: '600' as const, letterSpacing: -0.6, lineHeight: 34, color: colors.navy, textAlign: 'center' as const };
const body = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.ink, textAlign: 'center' as const, marginTop: 16 };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, textAlign: 'center' as const, marginTop: 12 };
const link = { fontFamily: 'Inter' as const, fontSize: 14, color: colors.gray };
const setupLink = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const check = { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.cream, alignItems: 'center' as const, justifyContent: 'center' as const, marginBottom: 8 };
const row = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, justifyContent: 'center' as const, gap: 8, marginTop: 22 };
const field = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, textAlign: 'center' as const, backgroundColor: colors.cream, borderRadius: 16, borderWidth: 1, borderColor: colors.hair, paddingVertical: 14, paddingHorizontal: 16, marginTop: 18, width: '100%' as const };

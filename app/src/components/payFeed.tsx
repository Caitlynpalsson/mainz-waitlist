import { Text, View } from 'react-native';
import { dollars } from '../lib/money';
import { colors } from '../theme';

const INCOMING = '#15803D';

export function nextMondayLabel(): string {
  const now = new Date();
  const add = (8 - now.getUTCDay()) % 7;
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + add));
  const day = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
  return `monday, ${day}`;
}

export function feedWhen(value: string): string {
  const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
}

export function PaySummary({ label, figure, pill, line, money = true }: {
  label: string;
  figure: string;
  pill: string;
  line: string;
  money?: boolean;
}) {
  return (
    <View style={summary}>
      <Text style={kicker}>{label}</Text>
      <Text style={money ? amount : dateFigure}>{figure}</Text>
      <View style={pillWrap}><Text style={pillText}>{pill}</Text></View>
      <Text style={lineText}>{line}</Text>
    </View>
  );
}

export function PayRow({ initial, title, meta, cents, pending = false }: {
  initial: string;
  title: string;
  meta: string;
  cents: number;
  pending?: boolean;
}) {
  return (
    <View style={row}>
      <View style={badge}><Text style={badgeText}>{initial.slice(0, 1).toUpperCase()}</Text></View>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={titleText} numberOfLines={1}>{title}</Text>
        <Text style={metaText}>{meta}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={moneyText}>+{dollars(cents)}</Text>
        {pending ? <Text style={tag}>pending</Text> : null}
      </View>
    </View>
  );
}

export function PayEmpty({ text }: { text: string }) {
  return (
    <View style={empty}>
      <Text style={lineText}>{text}</Text>
    </View>
  );
}

const summary = {
  width: '100%' as const,
  backgroundColor: colors.cream,
  borderRadius: 16,
  padding: 18,
  alignItems: 'flex-start' as const,
};
const kicker = {
  fontFamily: 'Inter' as const,
  fontSize: 11,
  fontWeight: '600' as const,
  letterSpacing: 1.4,
  textTransform: 'uppercase' as const,
  color: colors.gray,
};
const amount = {
  fontFamily: 'Inter' as const,
  fontSize: 34,
  fontWeight: '600' as const,
  letterSpacing: -0.8,
  color: colors.navy,
  marginTop: 6,
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};
const dateFigure = {
  fontFamily: 'Inter' as const,
  fontSize: 22,
  fontWeight: '600' as const,
  letterSpacing: -0.4,
  color: colors.navy,
  marginTop: 6,
};
const pillWrap = {
  marginTop: 10,
  borderRadius: 999,
  backgroundColor: colors.white,
  paddingVertical: 4,
  paddingHorizontal: 10,
};
const pillText = { fontFamily: 'Inter' as const, fontSize: 12, color: colors.navy };
const lineText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.ink, marginTop: 12, textAlign: 'left' as const };
const row = {
  width: '100%' as const,
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  paddingVertical: 14,
  borderBottomWidth: 1,
  borderBottomColor: colors.hair,
};
const badge = {
  width: 40,
  height: 40,
  borderRadius: 20,
  backgroundColor: colors.cream,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  marginRight: 12,
};
const badgeText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const titleText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy, textAlign: 'left' as const };
const metaText = { fontFamily: 'Inter' as const, fontSize: 12, color: colors.gray, marginTop: 2, textAlign: 'left' as const };
const moneyText = {
  fontFamily: 'Inter' as const,
  fontSize: 15,
  fontWeight: '600' as const,
  color: INCOMING,
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};
const tag = { fontFamily: 'Inter' as const, fontSize: 11, color: colors.gray, marginTop: 2 };
const empty = {
  width: '100%' as const,
  marginTop: 12,
  backgroundColor: colors.white,
  borderRadius: 16,
  borderWidth: 1,
  borderColor: colors.hair,
  padding: 18,
};

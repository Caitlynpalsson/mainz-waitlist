import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { color, colors } from '../theme';

export const polish = {
  linen: '#F6F1E6',
  card: '#FFFDF8',
  sand: '#EFE8D6',
  ink: '#14213D',
  ink2: '#4A5568',
  ink3: '#6B7280',
  hairline: '#E3DBC8',
  clay: '#B4532A',
  clayBg: '#F7E6DC',
};

export function SwitchRow({ on, title, subtitle, onPress }: { on: boolean; title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={title} onPress={onPress} style={switchRow}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={switchTitle}>{title}</Text>
        <Text style={switchSub} numberOfLines={2}>{subtitle}</Text>
      </View>
      <View style={[track, on ? trackOn : trackOff]}>
        <View style={[thumb, { marginLeft: on ? 22 : 2 }]} />
      </View>
    </Pressable>
  );
}

export function LabeledField({
  label,
  value,
  onChangeText,
  placeholder,
  helper,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  helper?: string;
  keyboardType?: TextInputProps['keyboardType'];
}) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={polish.ink3}
        keyboardType={keyboardType}
        accessibilityLabel={label}
        style={fieldInput}
      />
      {helper ? <Text style={helperText}>{helper}</Text> : null}
    </View>
  );
}

export function ProgressBar({ value, max }: { value: number; max: number }) {
  const width = max > 0 ? Math.max(0, Math.min(1, value / max)) * 100 : 0;
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max, now: value }} style={progressTrack}>
      <View style={{ width: `${width}%`, height: 8, backgroundColor: colors.peri, borderRadius: 999 }} />
    </View>
  );
}

const switchRow = { minHeight: 72, flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: 12 };
const switchTitle = { fontFamily: 'Inter' as const, fontSize: 17, lineHeight: 22, fontWeight: '600' as const, color: polish.ink };
const switchSub = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: polish.ink2, marginTop: 2 };
const track = { width: 52, height: 32, borderRadius: 16, justifyContent: 'center' as const };
const trackOn = { backgroundColor: polish.ink };
const trackOff = { backgroundColor: polish.sand, borderWidth: 1, borderColor: polish.hairline };
const thumb = { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' };
const fieldLabel = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 16, fontWeight: '600' as const, color: polish.ink };
const fieldInput = {
  marginTop: 8,
  minHeight: 48,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: polish.hairline,
  backgroundColor: polish.card,
  paddingHorizontal: 12,
  fontFamily: 'Inter' as const,
  fontSize: 16,
  color: polish.ink,
};
const helperText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: polish.ink2, marginTop: 8 };
const progressTrack = { alignSelf: 'stretch' as const, width: '100%' as const, height: 8, borderRadius: 999, backgroundColor: color.periwinkleSoft, overflow: 'hidden' as const, marginTop: 12 };

import { useEffect } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { color, radius, type as typeScale } from '../theme';

export function PillField({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={{ marginTop: 12, width: '100%' }}>
      <Text style={{ fontFamily: 'Inter', fontSize: 13, lineHeight: 18, fontWeight: '600', color: color.navy }}>{label}</Text>
      <TextInput
        placeholder={props.placeholder || label}
        placeholderTextColor={color.slate}
        accessibilityLabel={label}
        autoCorrect={false}
        {...props}
        style={{
          fontFamily: 'Inter',
          fontSize: typeScale.body.fontSize,
          color: color.navy,
          backgroundColor: color.white,
          borderWidth: 1,
          borderColor: color.line,
          borderRadius: radius.control,
          minHeight: 48,
          paddingHorizontal: 16,
          marginTop: 8,
          width: '100%',
        }}
      />
    </View>
  );
}

export function DemoChip() {
  return (
    <View style={{ alignSelf: 'flex-start', height: 28, paddingHorizontal: 10, borderRadius: radius.control, backgroundColor: color.white, borderWidth: 1, borderColor: color.line, justifyContent: 'center' }}>
      <Text style={{ fontFamily: 'Inter', fontSize: 12, lineHeight: 16, fontWeight: '600', color: color.navy }}>preview demo</Text>
    </View>
  );
}

export function useScrollForm(open: boolean, id: string) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const scroll = () => {
      document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const frame = requestAnimationFrame(scroll);
    const timer = setTimeout(scroll, 280);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [open, id]);
}

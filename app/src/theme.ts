import { useWindowDimensions } from 'react-native';

/** Shared tokens. Other branches can import these directly. */
export const color = {
  navy: '#14213D',
  slate: '#5C6570',
  white: '#FFFFFF',
  cream: '#F3F0E4',
  periwinkle: '#9FBBE0',
  periwinkleSoft: '#E7EEF7',
  line: '#E3E4E8',
  outline: '#8A909E',
  red: '#FF1E1E',
};

export const radius = { surface: 16, control: 999 };

export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 32, xxl: 48, xxxl: 64 };

export const type = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: '600' as const, letterSpacing: -0.28 },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  small: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
};

/** Older name. Maps onto the same tokens so existing screens pick up the palette. */
export const colors = {
  navy: color.navy,
  cream: color.cream,
  peri: color.periwinkle,
  red: color.red,
  gray: color.slate,
  ink: color.slate,
  hair: color.line,
  white: color.white,
  black: '#111111',
};

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const desktop = width >= 960;
  const box = Math.min(1120, width - (desktop ? 96 : 48));
  const seasonCols = width >= 1200 ? 4 : width >= 960 ? 3 : 1;
  const shopCols = width >= 1200 ? 4 : width >= 960 ? 3 : 2;
  const farmCols = width >= 1100 ? 3 : width >= 700 ? 2 : 1;
  return { width, height, desktop, box, seasonCols, shopCols, farmCols };
}

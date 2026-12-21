import { useEffect, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { createPortal } from 'react-dom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from './logo';
import { FoodImage, Grid } from './ui';
import { setBottomBar } from '../lib/overlay';
import { colors } from '../theme';
import { dollars } from '../lib/money';
import { listingPhotoIsStock } from '../../../api/src/listing';
import { PHOTO_TASK_LINE, PHOTO_TASK_TITLE } from '../../../api/src/guide';

/** Dark enough for 4.5:1 on white. The site gray #8A8F9C is about 3.2:1. */
export const setupCaption = '#3E4654';

/** Keyboard focus only. A tap focuses the control but should not draw the ring. */
export function useKeyboardFocusRing() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    if (document.getElementById('setup-focus-visible')) return undefined;
    const style = document.createElement('style');
    style.id = 'setup-focus-visible';
    style.textContent = '[data-setup-focus="1"]:focus{outline:none}[data-setup-focus="1"]:focus-visible{outline:2px solid #14213D;outline-offset:2px}';
    document.head.appendChild(style);
    return undefined;
  }, []);
}

/** Spread onto a pressable or field. The ring is :focus-visible only. */
export const keyboardFocus = { dataSet: { setupFocus: '1' } } as { accessibilityRole?: 'button' };

export function SetupButton({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  compact = false,
  style,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'secondary';
  disabled?: boolean;
  compact?: boolean;
  style?: object | null;
}) {
  useKeyboardFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      {...keyboardFocus}
      style={[tone === 'primary' ? doneBtn : secondaryBtn, compact ? compactBtn : null, style, disabled ? { opacity: 0.45 } : null]}
    >
      <Text style={[tone === 'primary' ? doneText : secondaryText, compact ? compactText : null]}>{label}</Text>
    </Pressable>
  );
}

export function SetupTaskFrame({
  title,
  subtitle,
  onBack,
  onDone,
  children,
  pinDone = true,
  hideDone = false,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  onDone: () => void;
  children?: ReactNode;
  /** Keep done on screen while the list scrolls. */
  pinDone?: boolean;
  hideDone?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const pinnedDone = pinDone && !hideDone;
  useEffect(() => {
    if (pinnedDone) return () => setBottomBar('done', 0);
    setBottomBar('done', 0);
    return undefined;
  }, [pinnedDone]);
  const done = hideDone ? null : <SetupButton compact label="done" onPress={onDone} style={{ marginTop: 0 }} />;
  const pinned = pinnedDone && done ? (
    <View onLayout={(event) => setBottomBar('done', event.nativeEvent.layout.height)} style={[pinBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={pinInner}>{done}</View>
    </View>
  ) : null;
  const hosted = pinned && Platform.OS === 'web' && typeof document !== 'undefined' ? createPortal(pinned, document.body) : pinned;
  return (
    <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.white, paddingBottom: pinnedDone ? 24 + 45 + Math.max(insets.bottom, 12) + 16 : 0 }}>
      <View style={bar}>
        <Logo size={16} onPress={false} />
        <View style={barActions}>
          {hideDone ? null : <SetupButton compact label="done" onPress={onDone} style={headerDone} />}
          <BackToSetup onPress={onBack} />
        </View>
      </View>
      <Text style={titleStyle}>{title}</Text>
      <Text style={subStyle}>{subtitle}</Text>
      {children}
      {pinnedDone ? hosted : done}
    </View>
  );
}

export function PhotoTask({
  products,
  drafts,
  cols,
  cell,
  gap,
  note,
  onPick,
  onAdd,
  onBack,
  onDone,
}: {
  products: { id?: number; name: string; priceCents: number; unit: string; photoKey: string }[];
  drafts: Record<string, string>;
  cols: number;
  cell: number;
  gap: number;
  note: string;
  onPick: (product: { id?: number; name: string; priceCents: number; unit: string; photoKey: string }) => void;
  onAdd: () => void;
  onBack: () => void;
  onDone: () => void;
}) {
  return (
    <SetupTaskFrame
      title={PHOTO_TASK_TITLE}
      subtitle={PHOTO_TASK_LINE}
      onBack={onBack}
      onDone={onDone}
      pinDone
    >
      {note ? <Text style={noteStyle}>{note}</Text> : null}
      <View style={{ marginTop: 22 }}>
        <Grid cols={cols} gap={gap}>
          {products.map((product) => {
            const key = String(product.id || product.name);
            const upload = drafts[key];
            const photo = upload || product.photoKey;
            const stock = !upload && listingPhotoIsStock(product.photoKey);
            const name = sentenceName(product.name);
            const price = product.priceCents > 0 ? `${dollars(product.priceCents, 'auto')} / ${product.unit}` : 'No price yet';
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Change photo for ${name}`}
                {...keyboardFocus}
                onPress={() => onPick(product)}
                style={{ width: cell }}
              >
                <View style={{ width: cell, height: cell, borderRadius: 12, overflow: 'hidden', backgroundColor: '#F3F4F6', position: 'relative' }}>
                  <FoodImage photo={photo} name={name} width={cell} height={cell} />
                  {stock ? <Text style={stockTag}>Stock photo</Text> : null}
                </View>
                <Text style={nameStyle}>{name}</Text>
                <Text style={priceStyle}>{price}</Text>
                <View style={pill}>
                  <Text style={pillText}>Change photo</Text>
                </View>
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel="Add a product" onPress={onAdd} style={[addTile, { width: cell, minHeight: cell }]}>
            <Text style={addText}>Add a product</Text>
          </Pressable>
        </Grid>
      </View>
    </SetupTaskFrame>
  );
}

function BackToSetup({ onPress }: { onPress: () => void }) {
  useKeyboardFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="back to setup"
      onPress={onPress}
      {...keyboardFocus}
      style={backBtn}
    >
      <Text style={backText}>{'< back to setup'}</Text>
    </Pressable>
  );
}

function sentenceName(name: string): string {
  const value = name.trim();
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const bar = { minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8 };
const barActions = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, flexShrink: 1 };
const headerDone = { marginTop: 0, paddingHorizontal: 16, minWidth: 76 };
const backBtn = { minHeight: 44, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: colors.white, paddingHorizontal: 12, alignItems: 'center' as const, justifyContent: 'center' as const };
const backText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, fontWeight: '600' as const, color: colors.navy };
const titleStyle = { fontFamily: 'Inter' as const, fontSize: 28, lineHeight: 34, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const, marginTop: 28, textTransform: 'lowercase' as const };
const subStyle = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, color: setupCaption, textAlign: 'center' as const, marginTop: 8, textTransform: 'lowercase' as const };
const doneBtn = { marginTop: 28, minHeight: 48, borderRadius: 999, backgroundColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const compactBtn = { minHeight: 45, marginTop: 0 };
const compactText = { fontSize: 15, lineHeight: 20 };
const pinBar = {
  position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: 50,
  backgroundColor: colors.white,
  borderTopWidth: 1,
  borderTopColor: colors.hair,
  paddingHorizontal: 20,
  paddingTop: 10,
};
const pinInner = { width: '100%' as const, maxWidth: 360, alignSelf: 'center' as const };
const doneText = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: colors.white, textTransform: 'lowercase' as const };
const secondaryBtn = { marginTop: 8, minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.navy, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const secondaryText = { fontFamily: 'Inter' as const, fontSize: 16, lineHeight: 24, fontWeight: '600' as const, color: colors.navy, textTransform: 'lowercase' as const };
const noteStyle = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.navy, textAlign: 'center' as const, marginTop: 16 };
const nameStyle = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 20, fontWeight: '600' as const, color: colors.navy, marginTop: 10 };
const priceStyle = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: setupCaption, marginTop: 2 };
const pill = { alignSelf: 'flex-start' as const, marginTop: 8, minHeight: 44, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: colors.white, paddingHorizontal: 12, justifyContent: 'center' as const };
const pillText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, fontWeight: '600' as const, color: colors.navy };
const stockTag = { position: 'absolute' as const, top: 8, left: 8, backgroundColor: colors.white, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, fontWeight: '600' as const, color: setupCaption, overflow: 'hidden' as const };
const addTile = { borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: '#D0D5DD', backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const, padding: 16 };
const addText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const };

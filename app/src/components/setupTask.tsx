import { type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { createPortal } from 'react-dom';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from './logo';
import { FoodImage, Grid } from './ui';
import { colors } from '../theme';
import { dollars } from '../lib/money';
import { listingPhotoIsStock } from '../../../api/src/listing';
import { PHOTO_TASK_LINE, PHOTO_TASK_TITLE } from '../../../api/src/guide';

export function SetupTaskFrame({
  title,
  subtitle,
  onBack,
  onDone,
  children,
  pinDone = false,
  hideDone = false,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  onDone: () => void;
  children?: ReactNode;
  /** Keep Done on screen while the list scrolls. */
  pinDone?: boolean;
  hideDone?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const done = hideDone ? null : (
    <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={onDone} style={[doneBtn, pinDone ? { marginTop: 0 } : null]}>
      <Text style={doneText}>Done</Text>
    </Pressable>
  );
  const pinned = pinDone && done ? (
    <View style={[pinBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {done}
    </View>
  ) : null;
  const hosted = pinned && Platform.OS === 'web' && typeof document !== 'undefined' ? createPortal(pinned, document.body) : pinned;
  return (
    <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.white, paddingBottom: pinDone ? 96 : 0 }}>
      <View style={bar}>
        <Logo size={16} onPress={false} />
        <Pressable accessibilityRole="button" accessibilityLabel="Back to setup" onPress={onBack} style={backBtn}>
          <Text style={backText}>{'< Back to setup'}</Text>
        </Pressable>
      </View>
      <Text style={titleStyle}>{title}</Text>
      <Text style={subStyle}>{subtitle}</Text>
      {children}
      {pinDone ? hosted : done}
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

function sentenceName(name: string): string {
  const value = name.trim();
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const bar = { minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const };
const backBtn = { minHeight: 36, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: colors.white, paddingHorizontal: 12, alignItems: 'center' as const, justifyContent: 'center' as const };
const backText = { fontFamily: 'Inter' as const, fontSize: 13, fontWeight: '600' as const, color: colors.navy };
const titleStyle = { fontFamily: 'Inter' as const, fontSize: 28, lineHeight: 34, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const, marginTop: 28 };
const subStyle = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 22, color: colors.ink, textAlign: 'center' as const, marginTop: 8 };
const doneBtn = { marginTop: 28, minHeight: 48, borderRadius: 8, backgroundColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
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
  paddingTop: 12,
};
const doneText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.white };
const noteStyle = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.navy, textAlign: 'center' as const, marginTop: 16 };
const nameStyle = { fontFamily: 'Inter' as const, fontSize: 15, lineHeight: 20, fontWeight: '600' as const, color: colors.navy, marginTop: 10 };
const priceStyle = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.gray, marginTop: 2 };
const pill = { alignSelf: 'flex-start' as const, marginTop: 8, minHeight: 28, borderRadius: 999, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: colors.white, paddingHorizontal: 10, justifyContent: 'center' as const };
const pillText = { fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, color: colors.navy };
const stockTag = { position: 'absolute' as const, top: 8, left: 8, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, fontFamily: 'Inter' as const, fontSize: 11, fontWeight: '600' as const, color: colors.gray, overflow: 'hidden' as const };
const addTile = { borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: '#D0D5DD', backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const, padding: 16 };
const addText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy, textAlign: 'center' as const };

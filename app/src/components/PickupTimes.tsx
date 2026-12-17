import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { buildPickupStop, emptyPickupSpot, inputFromOption, pickupStopView, type PickupSpotInput, type PickupTimeSave } from '../../../api/src/fulfillment';
import { color, colors } from '../theme';
import {
  PICKUP_TIMES_DEMO,
  demoStops,
  optionFromStop,
  persistFarmSpots,
  persistPickupTimes,
  readSpotBook,
  savedPickupTimes,
  spotFromStop,
  stopsFromPills,
  type PickupStopRow,
  type SavedPickupSpot,
} from '../lib/pickupTimesDemo';

type Row = PickupStopRow & { confirmed: boolean; note: string; id: string };
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function PickupTimes({
  farmName,
  accountId = '',
  stops,
  pills = [],
  forceSample = '',
  kind = 'listing',
  compact = false,
}: {
  farmName: string;
  accountId?: string;
  stops?: PickupStopRow[] | null;
  pills?: string[];
  forceSample?: string;
  kind?: 'farm' | 'listing';
  /** Tighter spacing so the first confirm button clears the home-screen prompt. */
  compact?: boolean;
}) {
  const stopKey = (stops || []).map((stop) => stop.key).join('|');
  const pillKey = pills.join('|');
  const source = useMemo(() => {
    const loaded = demoStops(farmName, stops, forceSample, kind === 'listing');
    const rows = loaded.stops.length ? loaded.stops : stopsFromPills(pills);
    return { fromSample: loaded.fromSample && !stops?.length, stops: rows };
  }, [farmName, stopKey, pillKey, forceSample]);
  const [rows, setRows] = useState<Row[]>([]);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<'add' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState<PickupSpotInput>(emptyPickupSpot());
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const saved = savedPickupTimes(farmName, accountId);
    const book = readSpotBook(farmName, accountId);
    const base = book
      ? book.spots.map((spot) => rowFromSpot(spot, saved))
      : source.stops.map((stop) => rowFromBase(stop, saved));
    setRows(base);
  }, [farmName, accountId, source, revision]);

  function listedSpots(): SavedPickupSpot[] {
    const book = readSpotBook(farmName, accountId);
    if (book) return book.spots;
    return source.stops.map((stop) => spotFromStop(stop));
  }

  function openAdd() {
    setEditingId('');
    setDraft(emptyPickupSpot());
    setFormError('');
    setForm('add');
  }

  function openEdit(row: Row) {
    const spot = listedSpots().find((item) => item.id === row.id);
    setEditingId(row.id);
    setDraft(spot || { id: row.id, ...inputFromOption(optionFromStop(row), row.note) });
    setFormError('');
    setForm('edit');
  }

  function saveSpot() {
    if (!draft.name.trim()) {
      setFormError('add a spot name.');
      return;
    }
    const id = editingId || `spot-${Date.now().toString(36)}`;
    const spots = listedSpots();
    const next = editingId
      ? spots.map((spot) => spot.id === editingId ? { ...draft, id } : spot)
      : [...spots, { ...draft, id }];
    void persistFarmSpots({ kind, id: accountId, farmName, spots: next });
    setForm(null);
    setFormError('');
    setRevision((value) => value + 1);
  }

  function removeSpot(row: Row) {
    const spots = listedSpots().filter((spot) => spot.id !== row.id);
    void persistFarmSpots({ kind, id: accountId, farmName, spots });
    if (editingId === row.id) setForm(null);
    setRevision((value) => value + 1);
  }

  function confirm(index: number) {
    const row = rows[index];
    if (!row || !row.time.trim()) return;
    const next = rows.map((item, i) => i === index ? { ...item, confirmed: true } : item);
    setRows(next);
    const times: PickupTimeSave[] = next.filter((item) => item.confirmed && item.time.trim()).map((item) => ({
      key: item.key,
      day: item.day,
      time: item.time,
      confirmed: true,
    }));
    void persistPickupTimes({ kind, id: accountId, farmName, times, replaceKeys: rows.map((item) => item.key) });
  }

  const cardStyle = compact ? [card, { marginTop: 0, padding: 8 }] : card;
  const spotStyle = compact ? [spot, { marginTop: 4, paddingTop: 4 }] : spot;
  const fieldStyle = compact ? [field, { marginTop: 2, minHeight: 44 }] : field;
  const buttonStyle = compact ? [button, { marginTop: 4, minHeight: 44 }] : button;

  return (
    <View style={cardStyle}>
      <View style={heading}>
        <Text style={title}>pickup times</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="add a pickup spot" onPress={openAdd} style={plus}>
          <Text style={plusText}>+</Text>
        </Pressable>
      </View>
      <Text style={[quiet, compact ? { marginTop: 2 } : null]}>
        {rows.length ? '' : 'no pickup spots on file for this farm yet. '}
        {compact ? '' : (source.fromSample || forceSample ? 'sample pickup spots. ' : '')}
        {rows.length ? 'tap looks right, or change the day and time. ' : ''}
        {PICKUP_TIMES_DEMO && !compact ? 'saved on this phone.' : ''}
      </Text>
      {form ? (
        <View style={formCard}>
          <Text style={spotName}>{form === 'edit' ? 'edit this spot' : 'add a pickup spot'}</Text>
          <Field label="spot name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} placeholder="jenkins lane" />
          <Field label="city" value={draft.city} onChange={(city) => setDraft({ ...draft, city })} placeholder="west jordan" />
          <Field label="address or meeting point" value={draft.address} onChange={(address) => setDraft({ ...draft, address })} placeholder="street, or where to meet" />
          <Text style={label}>days</Text>
          <View style={dayRow}>
            {DAYS.map((day) => {
              const on = draft.days.includes(day);
              return (
                <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={day} onPress={() => setDraft({ ...draft, days: on ? draft.days.filter((item) => item !== day) : [...draft.days, day] })} style={[dayChip, on ? dayOn : null]}>
                  <Text style={dayText}>{day}</Text>
                </Pressable>
              );
            })}
          </View>
          <Field label="start time" value={draft.start} onChange={(start) => setDraft({ ...draft, start })} placeholder="3:30" />
          <Field label="end time" value={draft.end} onChange={(end) => setDraft({ ...draft, end })} placeholder="5:30 pm" />
          <Text style={label}>order cutoff day</Text>
          <View style={dayRow}>
            {DAYS.map((day) => {
              const on = draft.cutoffDay === day;
              return (
                <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`cutoff ${day}`} onPress={() => setDraft({ ...draft, cutoffDay: on ? '' : day })} style={[dayChip, on ? dayOn : null]}>
                  <Text style={dayText}>{day}</Text>
                </Pressable>
              );
            })}
          </View>
          <Field label="order cutoff time" value={draft.cutoffTime} onChange={(cutoffTime) => setDraft({ ...draft, cutoffTime })} placeholder="5 pm" />
          <Field label="note for shoppers" value={draft.note} onChange={(note) => setDraft({ ...draft, note })} placeholder="optional" />
          {formError ? <Text style={errorText}>{formError}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={form === 'edit' ? 'save this spot' : 'add this spot'} onPress={saveSpot} style={button}>
            <Text style={buttonText}>{form === 'edit' ? 'save this spot' : 'add this spot'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="cancel" onPress={() => { setForm(null); setFormError(''); }} style={textHit}>
            <Text style={textBtn}>cancel</Text>
          </Pressable>
        </View>
      ) : null}
      {rows.map((row, index) => {
        const prefill = source.stops.find((stop) => stop.key === row.key) || source.stops[index];
        const edited = !!prefill && (row.day !== prefill.day || row.time !== prefill.time);
        const label = row.confirmed ? 'saved on this phone' : !row.time.trim() ? 'add a time' : edited ? 'save this time' : 'looks right';
        return (
          <View key={row.id} style={spotStyle}>
            <Text style={spotName}>{row.name.toLowerCase()}{row.town ? ` · ${row.town}` : ''}</Text>
            {row.note ? <Text style={quiet}>{row.note}</Text> : null}
            <TextInput
              value={row.day}
              onChangeText={(day) => setRows(rows.map((item, i) => i === index ? { ...item, day, confirmed: false } : item))}
              placeholder="day"
              placeholderTextColor={colors.gray}
              autoCapitalize="none"
              accessibilityLabel={`day for ${row.name}`}
              style={fieldStyle}
            />
            <TextInput
              value={row.time}
              onChangeText={(time) => setRows(rows.map((item, i) => i === index ? { ...item, time, confirmed: false } : item))}
              placeholder="time"
              placeholderTextColor={colors.gray}
              autoCapitalize="none"
              accessibilityLabel={`time for ${row.name}`}
              style={fieldStyle}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label} for ${row.name}${row.day ? ` ${row.day}` : ''}`}
              disabled={!row.time.trim() || row.confirmed}
              onPress={() => confirm(index)}
              style={[buttonStyle, (!row.time.trim() || row.confirmed) ? buttonQuiet : null]}
            >
              <Text style={[buttonText, (!row.time.trim() || row.confirmed) ? { color: colors.navy } : null]}>{label}</Text>
            </Pressable>
            <View style={rowActions}>
              <Pressable accessibilityRole="button" accessibilityLabel={`edit ${row.name}`} onPress={() => openEdit(row)} style={textHit}>
                <Text style={textBtn}>edit</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`remove ${row.name}`} onPress={() => removeSpot(row)} style={textHit}>
                <Text style={textBtn}>remove</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function rowFromBase(stop: PickupStopRow, saved: PickupTimeSave[]): Row {
  const known = saved.find((item) => item.key === stop.key);
  return {
    ...stop,
    id: stop.key,
    note: '',
    day: known?.day || stop.day,
    time: known?.time || stop.time,
    confirmed: !!known?.confirmed && !!(known?.time || '').trim(),
  };
}

function rowFromSpot(spot: SavedPickupSpot, saved: PickupTimeSave[]): Row {
  const built = buildPickupStop(spot);
  const view = pickupStopView(built.option);
  return { ...rowFromBase(view, saved), id: spot.id, note: built.note };
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <View style={{ width: '100%', marginTop: 12 }}>
      <Text style={labelStyle}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.gray}
        autoCapitalize="none"
        accessibilityLabel={label}
        style={formField}
      />
    </View>
  );
}

const card = { width: '100%' as const, alignSelf: 'stretch' as const, marginTop: 28, backgroundColor: colors.cream, borderRadius: 16, padding: 16 };
const heading = { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 12 };
const title = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy, flex: 1 };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: '#3E4654', marginTop: 6 };
const spot = { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E3DBC8' };
const spotName = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const field = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, backgroundColor: colors.white, borderRadius: 999, minHeight: 44, marginTop: 8, paddingHorizontal: 16, width: '100%' as const, alignSelf: 'stretch' as const };
const button = { marginTop: 10, minHeight: 44, borderRadius: 999, backgroundColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const buttonQuiet = { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.navy };
const buttonText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.white };
const plus = { width: 44, height: 44, borderRadius: 22, backgroundColor: color.periwinkle, alignItems: 'center' as const, justifyContent: 'center' as const };
const plusText = { fontFamily: 'Inter' as const, fontSize: 28, lineHeight: 32, color: colors.navy, marginTop: -2 };
const formCard = { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E3DBC8' };
const label = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, fontWeight: '600' as const, color: colors.navy, marginTop: 12 };
const labelStyle = label;
const formField = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, backgroundColor: colors.white, borderRadius: 999, minHeight: 44, marginTop: 8, paddingHorizontal: 16, width: '100%' as const, alignSelf: 'stretch' as const };
const dayRow = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, marginTop: 8 };
const dayChip = { minWidth: 44, minHeight: 44, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const };
const dayOn = { backgroundColor: color.periwinkle };
const dayText = { fontFamily: 'Inter' as const, fontSize: 14, fontWeight: '600' as const, color: colors.navy };
const textHit = { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 8 };
const textBtn = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const rowActions = { flexDirection: 'row' as const, gap: 8, marginTop: 4 };
const errorText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.red, marginTop: 8 };

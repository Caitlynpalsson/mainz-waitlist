import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { applyDemoSpots, emptyPickupSpot, inputFromOption, pickupStopView, plainTimeCopy, schedulePhrase, type PickupOption, type PickupSpotInput, type PickupTimeSave } from '../../../api/src/fulfillment';
import { color, colors } from '../theme';
import {
  PICKUP_TIMES_DEMO,
  demoStops,
  optionFromStop,
  persistFarmSpots,
  persistPickupTimes,
  readSpotBook,
  savedPickupTimes,
  stopsFromPills,
  type PickupStopRow,
} from '../lib/pickupTimesDemo';

type Row = PickupStopRow & { confirmed: boolean; note: string; id: string };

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
    const book = readSpotBook(farmName, accountId, forceSample);
    const existing = source.stops.map((stop) => optionFromStop(stop));
    const merged = applyDemoSpots(existing, book?.spots || [], book?.hidden || []);
    setRows(merged.map((option) => rowFromOption(option, saved)));
  }, [farmName, accountId, forceSample, source, revision]);

  function openAdd() {
    setEditingId('');
    setDraft(emptyPickupSpot());
    setFormError('');
    setForm('add');
  }

  function openEdit(row: Row) {
    const book = readSpotBook(farmName, accountId, forceSample);
    const spot = book?.spots.find((item) => item.id === row.id);
    setEditingId(row.id);
    setDraft(spot || { ...inputFromOption(optionFromStop(row), row.note), zip: row.zip });
    setFormError('');
    setForm('edit');
  }

  function saveSpot() {
    if (!draft.name.trim()) {
      setFormError('add a spot name.');
      return;
    }
    const book = readSpotBook(farmName, accountId, forceSample) || { spots: [], hidden: [] };
    const id = editingId || `spot-${Date.now().toString(36)}`;
    const zip = draft.zip || rows.find((row) => row.id === id)?.zip || '';
    const spots = [...book.spots.filter((spot) => spot.id !== id), { ...draft, id, zip }];
    const hidden = book.hidden.filter((item) => item !== id);
    void persistFarmSpots({ kind, id: accountId, farmName, spots, hidden, forceSample });
    setForm(null);
    setFormError('');
    setRevision((value) => value + 1);
  }

  function removeSpot(row: Row) {
    const book = readSpotBook(farmName, accountId, forceSample) || { spots: [], hidden: [] };
    const spots = book.spots.filter((spot) => spot.id !== row.id);
    const base = source.stops.some((stop) => stop.key === row.id);
    const hidden = base ? [...book.hidden.filter((item) => item !== row.id), row.id] : book.hidden.filter((item) => item !== row.id);
    void persistFarmSpots({ kind, id: accountId, farmName, spots, hidden, forceSample });
    if (editingId === row.id) setForm(null);
    setRevision((value) => value + 1);
  }

  const pending = rows.filter((row) => !row.confirmed && row.time.trim());

  function confirmAll() {
    const next = rows.map((row) => row.time.trim() ? { ...row, confirmed: true } : row);
    setRows(next);
    const times: PickupTimeSave[] = next.filter((item) => item.confirmed && item.time.trim()).map((item) => ({
      key: item.key,
      day: item.day,
      time: item.time,
      confirmed: true,
    }));
    void persistPickupTimes({ kind, id: accountId, farmName, times, replaceKeys: rows.map((item) => item.key) });
  }

  const cardStyle = compact ? [card, { marginTop: 0 }] : card;

  return (
    <View style={cardStyle}>
      <View style={heading}>
        <Text style={title}>pickup times</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="add a pickup spot" onPress={openAdd} style={plus}>
          <Text style={plusText}>+</Text>
        </Pressable>
      </View>
      <Text style={quiet}>
        {rows.length ? '' : 'no pickup spots on file for this farm yet. '}
        {source.fromSample || forceSample ? 'sample pickup spots. ' : ''}
        {PICKUP_TIMES_DEMO ? 'saved on this phone.' : ''}
      </Text>
      {form ? (
        <View style={formCard}>
          <Text style={spotName}>{form === 'edit' ? 'edit this spot' : 'add a pickup spot'}</Text>
          <Field label="spot name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} placeholder="jenkins lane" />
          <Field label="city" value={draft.city} onChange={(city) => setDraft({ ...draft, city })} placeholder="west jordan" />
          <Field label="address or meeting point" value={draft.address} onChange={(address) => setDraft({ ...draft, address })} placeholder="street, or where to meet" />
          <Picker
            label="day"
            value={daySummary(draft)}
            options={[...WEEKLY.map(([, label]) => label), ...CADENCE]}
            selected={new Set(draft.when ? [draft.when] : draft.days.map((day) => WEEKLY.find(([key]) => key === day)?.[1] || ''))}
            onPick={(value) => {
              if (CADENCE.includes(value)) {
                setDraft({ ...draft, when: draft.when === value ? '' : value, days: [] });
                return;
              }
              const key = WEEKLY.find(([, label]) => label === value)?.[0] || '';
              const days = draft.days.includes(key) ? draft.days.filter((item) => item !== key) : [...draft.days, key];
              setDraft({ ...draft, when: '', days });
            }}
          />
          <Picker label="start time" value={draft.start || 'pick a start'} options={TIMES} selected={new Set(draft.start ? [draft.start] : [])} onPick={(start) => setDraft({ ...draft, start: draft.start === start ? '' : start })} single />
          <Picker label="end time" value={draft.end || 'pick an end'} options={TIMES} selected={new Set(draft.end ? [draft.end] : [])} onPick={(end) => setDraft({ ...draft, end: draft.end === end ? '' : end })} single />
          <Picker label="order cutoff day" value={draft.cutoffDay ? `every ${FULL[draft.cutoffDay] || draft.cutoffDay}` : 'pick a day'} options={WEEKLY.map(([, label]) => label)} selected={new Set(draft.cutoffDay ? [`every ${FULL[draft.cutoffDay]}`] : [])} onPick={(value) => { const key = WEEKLY.find(([, label]) => label === value)?.[0] || ''; setDraft({ ...draft, cutoffDay: draft.cutoffDay === key ? '' : key }); }} single />
          <Picker label="order cutoff time" value={draft.cutoffTime || 'pick a time'} options={TIMES} selected={new Set(draft.cutoffTime ? [draft.cutoffTime] : [])} onPick={(cutoffTime) => setDraft({ ...draft, cutoffTime: draft.cutoffTime === cutoffTime ? '' : cutoffTime })} single />
          <Field label="note for shoppers" value={draft.note} onChange={(note) => setDraft({ ...draft, note })} placeholder="optional" />
          {formError ? <Text style={errorText}>{formError}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={form === 'edit' ? 'save this spot' : 'add this spot'} onPress={saveSpot} style={button}>
            <Text style={buttonText}>{form === 'edit' ? 'save this spot' : 'add this spot'}</Text>
          </Pressable>
          {form === 'edit' ? (
            <Pressable accessibilityRole="button" accessibilityLabel="remove this spot" onPress={() => { const row = rows.find((item) => item.id === editingId); if (row) removeSpot(row); }} style={textHit}>
              <Text style={textBtn}>remove</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="cancel" onPress={() => { setForm(null); setFormError(''); }} style={textHit}>
            <Text style={textBtn}>cancel</Text>
          </Pressable>
        </View>
      ) : null}
      {rows.map((row) => {
        const summary = rowSummary(row);
        return (
          <View key={row.id} style={spotRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={spotName}>{row.name.toLowerCase()}{row.town ? ` · ${row.town}` : ''}</Text>
              <Text style={summary ? line : muted}>{summary || 'needs a day and time'}</Text>
              {row.confirmed ? <Text style={tag}>confirmed</Text> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`edit ${row.name}`} onPress={() => openEdit(row)} style={textHit}>
              <Text style={textBtn}>edit</Text>
            </Pressable>
          </View>
        );
      })}
      {pending.length ? (
        <Pressable accessibilityRole="button" accessibilityLabel="all look right" onPress={confirmAll} style={confirmChip}>
          <Text style={textBtn}>all look right</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const WEEKLY: [string, string][] = [
  ['mon', 'every monday'],
  ['tue', 'every tuesday'],
  ['wed', 'every wednesday'],
  ['thu', 'every thursday'],
  ['fri', 'every friday'],
  ['sat', 'every saturday'],
  ['sun', 'every sunday'],
];
const FULL: Record<string, string> = { mon: 'monday', tue: 'tuesday', wed: 'wednesday', thu: 'thursday', fri: 'friday', sat: 'saturday', sun: 'sunday' };
const CADENCE = ['1st of the month', '15th of the month', 'last day of the month', 'every other week'];
const TIMES = timeChoices();

function timeChoices(): string[] {
  const out: string[] = [];
  for (let minutes = 6 * 60; minutes <= 21 * 60; minutes += 30) {
    const hour24 = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const suffix = hour24 >= 12 ? 'pm' : 'am';
    const hour = hour24 % 12 === 0 ? 12 : hour24 % 12;
    out.push(`${hour}:${minute === 0 ? '00' : '30'} ${suffix}`);
  }
  return out;
}

function daySummary(draft: PickupSpotInput): string {
  if (draft.when) return draft.when;
  if (!draft.days.length) return 'pick a day';
  return draft.days.map((day) => `every ${FULL[day] || day}`).join(', ');
}

function rowSummary(row: Row): string {
  const when = schedulePhrase(row.schedule);
  const shown = when && !when.startsWith('every ') && !CADENCE.includes(when) && /^(mon|tue|wed|thu|fri|sat|sun)(, (mon|tue|wed|thu|fri|sat|sun))*$/.test(when)
    ? when.split(', ').map((day) => `every ${day}`).join(', ')
    : when;
  const time = plainTimeCopy(row.time);
  const cutoff = plainTimeCopy(row.cutoff);
  const order = cutoff ? (cutoff.startsWith('order by') ? cutoff : `order by ${cutoff}`) : '';
  return [shown, time, order].filter(Boolean).join(' · ');
}

function rowFromOption(option: PickupOption & { note?: string; id: string }, saved: PickupTimeSave[]): Row {
  const view = pickupStopView(option);
  const known = saved.find((item) => item.key === view.key);
  return {
    ...view,
    id: option.id,
    note: option.note || '',
    day: known?.day || view.day,
    time: known?.time || view.time,
    confirmed: !!known?.confirmed && !!(known?.time || '').trim(),
  };
}

function Picker({ label, value, options, selected, onPick, single = false }: { label: string; value: string; options: string[]; selected: Set<string>; onPick: (value: string) => void; single?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ width: '100%', marginTop: 12 }}>
      <Text style={labelStyle}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen((current) => !current)} style={formField}>
        <Text style={{ fontFamily: 'Inter', fontSize: 16, color: colors.navy }}>{value}</Text>
      </Pressable>
      {open ? (
        <View style={menu}>
          {options.map((option) => {
            const on = selected.has(option);
            return (
              <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={option} onPress={() => { onPick(option); if (single) setOpen(false); }} style={[menuRow, on ? dayOn : null]}>
                <Text style={dayText}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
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
const formField = { justifyContent: 'center' as const, backgroundColor: colors.white, borderRadius: 999, minHeight: 44, marginTop: 8, paddingHorizontal: 16, width: '100%' as const, alignSelf: 'stretch' as const };
const dayOn = { backgroundColor: color.periwinkle };
const dayText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const textHit = { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 4 };
const textBtn = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const errorText = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: colors.red, marginTop: 8 };
const spotRow = { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#E3DBC8' };
const line = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.navy, marginTop: 4 };
const muted = { fontFamily: 'Inter' as const, fontSize: 14, lineHeight: 20, color: colors.gray, marginTop: 4 };
const tag = { alignSelf: 'flex-start' as const, marginTop: 8, backgroundColor: color.periwinkleSoft, color: colors.navy, fontFamily: 'Inter' as const, fontSize: 12, fontWeight: '600' as const, borderRadius: 999, overflow: 'hidden' as const, paddingHorizontal: 8, paddingVertical: 3 };
const confirmChip = { alignSelf: 'flex-start' as const, marginTop: 18, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: color.periwinkle, justifyContent: 'center' as const };
const menu = { marginTop: 8, maxHeight: 220, borderRadius: 16, backgroundColor: colors.white, overflow: 'hidden' as const };
const menuRow = { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 16 };

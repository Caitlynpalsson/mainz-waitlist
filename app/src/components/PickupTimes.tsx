import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { PickupTimeSave } from '../../../api/src/fulfillment';
import { colors } from '../theme';
import {
  PICKUP_TIMES_DEMO,
  demoStops,
  persistPickupTimes,
  savedPickupTimes,
  stopsFromPills,
  type PickupStopRow,
} from '../lib/pickupTimesDemo';

type Row = PickupStopRow & { confirmed: boolean };

export function PickupTimes({
  farmName,
  accountId = '',
  stops,
  pills = [],
  forceSample = '',
  kind = 'listing',
}: {
  farmName: string;
  accountId?: string;
  stops?: PickupStopRow[] | null;
  pills?: string[];
  forceSample?: string;
  kind?: 'farm' | 'listing';
}) {
  const stopKey = (stops || []).map((stop) => stop.key).join('|');
  const pillKey = pills.join('|');
  const source = useMemo(() => {
    const loaded = demoStops(farmName, stops, forceSample);
    const rows = loaded.stops.length ? loaded.stops : stopsFromPills(pills);
    return { fromSample: loaded.fromSample && !stops?.length, stops: rows };
  }, [farmName, stopKey, pillKey, forceSample]);
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    const saved = savedPickupTimes(farmName, accountId);
    setRows(source.stops.map((stop) => {
      const known = saved.find((item) => item.key === stop.key);
      return {
        ...stop,
        day: known?.day || stop.day,
        time: known?.time || stop.time,
        confirmed: !!known?.confirmed && !!(known?.time || '').trim(),
      };
    }));
  }, [farmName, accountId, source]);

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
    void persistPickupTimes({ kind, id: accountId, farmName, times });
  }

  if (!source.stops.length) {
    return (
      <View style={card}>
        <Text style={title}>pickup times</Text>
        <Text style={quiet}>no pickup spots on file for this farm yet.</Text>
      </View>
    );
  }

  return (
    <View style={card}>
      <Text style={title}>pickup times</Text>
      <Text style={quiet}>
        {source.fromSample ? 'sample stops for this name, so you can try the screen. ' : ''}
        tap looks right, or change the day and time.
        {PICKUP_TIMES_DEMO ? ' saved on this phone only. the shared database is not changed.' : ''}
      </Text>
      {rows.map((row, index) => {
        const prefill = source.stops[index];
        const edited = !!prefill && (row.day !== prefill.day || row.time !== prefill.time);
        const label = row.confirmed ? 'saved on this phone' : !row.time.trim() ? 'add a time' : edited ? 'save this time' : 'looks right';
        return (
          <View key={row.key} style={spot}>
            <Text style={spotName}>{row.name.toLowerCase()}{row.town ? ` · ${row.town}` : ''}</Text>
            <View style={fields}>
              <TextInput
                value={row.day}
                onChangeText={(day) => setRows(rows.map((item, i) => i === index ? { ...item, day, confirmed: false } : item))}
                placeholder="day"
                placeholderTextColor={colors.gray}
                autoCapitalize="none"
                accessibilityLabel={`day for ${row.name}`}
                style={field}
              />
              <TextInput
                value={row.time}
                onChangeText={(time) => setRows(rows.map((item, i) => i === index ? { ...item, time, confirmed: false } : item))}
                placeholder="time"
                placeholderTextColor={colors.gray}
                autoCapitalize="none"
                accessibilityLabel={`time for ${row.name}`}
                style={[field, { flex: 1 }]}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              disabled={!row.time.trim() || row.confirmed}
              onPress={() => confirm(index)}
              style={[button, (!row.time.trim() || row.confirmed) ? buttonQuiet : null]}
            >
              <Text style={[buttonText, (!row.time.trim() || row.confirmed) ? { color: colors.navy } : null]}>{label}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const card = { width: '100%' as const, marginTop: 28, backgroundColor: colors.cream, borderRadius: 16, padding: 16 };
const title = { fontFamily: 'Inter' as const, fontSize: 16, fontWeight: '600' as const, color: colors.navy };
const quiet = { fontFamily: 'Inter' as const, fontSize: 13, lineHeight: 18, color: '#3E4654', marginTop: 6 };
const spot = { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E3DBC8' };
const spotName = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.navy };
const fields = { flexDirection: 'row' as const, gap: 8, marginTop: 8 };
const field = { fontFamily: 'Inter' as const, fontSize: 16, color: colors.navy, backgroundColor: colors.white, borderRadius: 999, minHeight: 44, paddingHorizontal: 14, minWidth: 72 };
const button = { marginTop: 10, minHeight: 44, borderRadius: 999, backgroundColor: colors.navy, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 16 };
const buttonQuiet = { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.navy };
const buttonText = { fontFamily: 'Inter' as const, fontSize: 15, fontWeight: '600' as const, color: colors.white };

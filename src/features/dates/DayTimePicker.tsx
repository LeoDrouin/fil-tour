import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { addDays, isSameDay, longDate, monthName, startOfDay, weekInitials } from '@/utils/time';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

interface DayTimePickerProps {
  value: Date;
  onChange: (d: Date) => void;
  now: Date;
}

type Period = 'lunch' | 'afternoon' | 'evening';

const slots = (from: number, to: number) => Array.from({ length: (to - from) / 30 + 1 }, (_, i) => from + i * 30);

/** Half-hour slots for each part of the day. */
const PERIODS: Record<Period, number[]> = {
  lunch: slots(11 * 60, 14 * 60),
  afternoon: slots(14 * 60 + 30, 17 * 60 + 30),
  evening: slots(18 * 60, 23 * 60 + 30),
};

const periodOf = (m: number): Period => (m < 14 * 60 + 30 ? 'lunch' : m < 18 * 60 ? 'afternoon' : 'evening');

const label = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Monday-first grid of the month containing `month` (null = padding cell). */
function monthGrid(month: Date): (Date | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** Day shortcuts, a month calendar (any date from today on), then the time by part of the day. */
export function DayTimePicker({ value, onChange, now }: DayTimePickerProps): React.ReactElement {
  const today = startOfDay(now);
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const minutes = value.getHours() * 60 + value.getMinutes();
  const [period, setPeriod] = useState<Period>(() => periodOf(minutes));
  const times = useMemo(() => {
    const base = PERIODS[period];
    // A time set elsewhere (an edited date at 09:15) still shows in its part of the day.
    return periodOf(minutes) === period && !base.includes(minutes) ? [...base, minutes].sort((a, b) => a - b) : base;
  }, [period, minutes]);
  const cells = useMemo(() => monthGrid(month), [month]);
  // On today, times already gone can't be picked: a new date can't start in the past.
  const pastCutoff = isSameDay(value, now) ? now.getHours() * 60 + now.getMinutes() : -1;

  const canGoBack = month.getFullYear() > today.getFullYear() || (month.getFullYear() === today.getFullYear() && month.getMonth() > today.getMonth());
  const shiftMonth = (delta: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));

  const setDay = (d: Date) => {
    const next = new Date(d);
    next.setHours(value.getHours(), value.getMinutes(), 0, 0);
    // Picking today late in the day: move to the next half hour still ahead.
    if (next.getTime() <= now.getTime()) {
      const m = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 30) * 30;
      next.setHours(Math.floor(m / 60), m % 60, 0, 0);
      setPeriod(periodOf(m));
    }
    onChange(next);
  };
  const setTime = (m: number) => {
    const next = new Date(value);
    next.setHours(Math.floor(m / 60), m % 60, 0, 0);
    onChange(next);
  };
  const jump = (d: Date) => {
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    setDay(d);
  };

  const weekendDay = addDays(today, (6 - today.getDay() + 7) % 7 || 7);
  const shortcuts = [
    { key: 'today', label: t('time.today'), day: today },
    { key: 'tomorrow', label: t('time.tomorrow'), day: addDays(today, 1) },
    { key: 'saturday', label: t('picker.saturday'), day: weekendDay },
    { key: 'week', label: t('picker.inAWeek'), day: addDays(today, 7) },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.shortcuts}>
        {shortcuts.map((s) => {
          const selected = isSameDay(s.day, value);
          return (
            <Pressable
              key={s.key}
              haptic="selection"
              onPress={() => jump(s.day)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={s.label}
              style={[styles.pill, selected && styles.pillOn]}
            >
              <Text variant="label" tint={selected ? colors.textInverse : colors.textSecondary} numberOfLines={1}>
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.calendar}>
        <View style={styles.monthHead}>
          <IconButton icon="chevron-left" label={t('picker.prevMonth')} onPress={() => shiftMonth(-1)} disabled={!canGoBack} />
          <Text variant="subheading" style={styles.monthLabel}>
            {monthName(month.getMonth(), true).replace(/^./, (c) => c.toUpperCase())} {month.getFullYear()}
          </Text>
          <IconButton icon="chevron-right" label={t('picker.nextMonth')} onPress={() => shiftMonth(1)} />
        </View>
        <View style={styles.week}>
          {weekInitials().map((d, i) => (
            <Text key={i} variant="caption" color="textTertiary" align="center" style={styles.cell}>
              {d}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {cells.map((d, i) => {
            if (!d) return <View key={`pad-${i}`} style={styles.cell} />;
            const selected = isSameDay(d, value);
            const past = d.getTime() < today.getTime() && !selected;
            const isToday = isSameDay(d, today);
            return (
              <Pressable
                key={d.toISOString()}
                haptic="selection"
                disabled={past}
                onPress={() => setDay(d)}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: past }}
                accessibilityLabel={longDate(d.toISOString())}
                style={styles.cell}
              >
                <View style={[styles.day, selected && styles.dayOn]}>
                  <Text variant="label" tint={selected ? colors.textInverse : past ? colors.textTertiary : colors.textPrimary} style={past && styles.past}>
                    {d.getDate()}
                  </Text>
                  {isToday && !selected ? <View style={styles.todayDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Segmented
        accessibilityLabel={t('picker.period')}
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'lunch', label: t('picker.lunch') },
          { value: 'afternoon', label: t('picker.afternoon') },
          { value: 'evening', label: t('picker.evening') },
        ]}
      />
      <View style={styles.times} accessibilityLabel={t('picker.time')}>
        {times.map((m) => {
          const selected = m === minutes;
          const gone = m <= pastCutoff && !selected;
          return (
            <Pressable key={m} haptic="selection" disabled={gone} onPress={() => setTime(m)} accessibilityRole="button" accessibilityState={{ selected, disabled: gone }} accessibilityLabel={label(m)} style={[styles.time, selected && styles.pillOn, gone && styles.gone]}>
              <Text variant="label" tint={selected ? colors.textInverse : gone ? colors.textTertiary : colors.textSecondary}>
                {label(m)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    flexGrow: 1,
    flexBasis: '45%',
    height: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillOn: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  calendar: { padding: space.sm, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  monthHead: { flexDirection: 'row', alignItems: 'center' },
  monthLabel: { flex: 1, textAlign: 'center' },
  week: { flexDirection: 'row', marginTop: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.secondary },
  todayDot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.secondary },
  past: { opacity: 0.4 },
  gone: { opacity: 0.35 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  time: {
    flexBasis: '22%',
    flexGrow: 1,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});

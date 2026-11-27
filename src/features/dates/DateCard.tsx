import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, personColor } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import type { DatePlan, Person } from '@/domain/types';
import { dateCountdown, isUpcomingDate } from '@/domain/dateWindow';
import { clock, longDate, monthName, weekday } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

export function VibeDots({ vibe }: { vibe: number }): React.ReactElement {
  return (
    <View style={styles.vibe} accessibilityLabel={t('dateCard.vibeA11y', { vibe })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="heart" size={12} tint={n <= vibe ? colors.accent : colors.surfaceHigh} />
      ))}
    </View>
  );
}

const open = (date: DatePlan) => router.push({ pathname: '/date/[id]', params: { id: date.id } });

const a11y = (date: DatePlan, name: string) =>
  t('dateCard.a11y', { name, date: longDate(date.at), time: clock(date.at), details: [date.activity, date.place].filter(Boolean).join(' · ') });

/** Weekday, day, month and time stacked like a tear-off calendar page. */
function CalendarBlock({ at, color }: { at: string; color: string }): React.ReactElement {
  const d = new Date(at);
  return (
    <View style={styles.block}>
      <LinearGradient colors={[`${color}55`, `${color}18`]} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text variant="metadata" tint={color}>
        {weekday(at)}
      </Text>
      <Text style={styles.blockDay}>{d.getDate()}</Text>
      <Text variant="caption" color="textSecondary">
        {monthName(d.getMonth())}
      </Text>
      <View style={styles.blockTime}>
        <Text variant="label" color="textPrimary">
          {clock(at)}
        </Text>
      </View>
    </View>
  );
}

/** An upcoming date, or one waiting for its debrief. */
export function DateCard({ date, person, now }: { date: DatePlan; person: Person | undefined; now: Date }): React.ReactElement {
  const future = date.status === 'planned' && isUpcomingDate(date, now);
  const name = person?.name ?? t('common.someone');
  const color = person ? personColor(person.hue) : colors.secondary;
  return (
    <Pressable testID={`date-card-${name}`} depth="subtle" onPress={() => open(date)} accessibilityLabel={a11y(date, name)} style={[styles.card, !future && styles.awaiting]}>
      <CalendarBlock at={date.at} color={future ? color : colors.accent} />
      <View style={styles.body}>
        <View style={styles.row}>
          {person ? <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={26} /> : null}
          <Text variant="subheading" numberOfLines={1} style={styles.flex}>
            {name}
          </Text>
        </View>
        <View style={styles.detail}>
          <Icon name="coffee" size={13} color="secondary" />
          <Text variant="small" color={date.activity ? 'textPrimary' : 'textTertiary'} numberOfLines={1} style={styles.flex}>
            {date.activity || t('date.activityTbd')}
          </Text>
        </View>
        <View style={styles.detail}>
          <Icon name="map-pin" size={13} color="primary" />
          <Text variant="small" color={date.place ? 'textSecondary' : 'textTertiary'} numberOfLines={1} style={styles.flex}>
            {date.place || t('date.placeTbd')}
          </Text>
        </View>
        {future ? (
          <Badge label={dateCountdown(date, now)} tone="secondary" />
        ) : (
          <View style={styles.debrief}>
            <Icon name="edit-3" size={13} tint={colors.textInverse} />
            <Text variant="label" tint={colors.textInverse}>
              {t('date.debrief')}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** A past or cancelled date: one quiet line. */
export function PastDateRow({ date, person }: { date: DatePlan; person: Person | undefined }): React.ReactElement {
  const name = person?.name ?? t('common.someone');
  const cancelled = date.status === 'cancelled';
  return (
    <Pressable testID={`date-card-${name}`} depth="subtle" onPress={() => open(date)} accessibilityLabel={a11y(date, name)} style={[styles.past, cancelled && styles.cancelled]}>
      {person ? <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={40} /> : null}
      <View style={styles.flex}>
        <Text variant="bodyStrong" numberOfLines={1} style={cancelled && styles.struck}>
          {name}
          {date.activity ? <Text variant="body" color="textSecondary">{` · ${date.activity}`}</Text> : null}
        </Text>
        <Text variant="caption" color="textTertiary">
          {longDate(date.at)}
        </Text>
      </View>
      {cancelled ? <Badge label={t('dateCard.cancelled')} tone="muted" dot={false} /> : date.debrief ? <VibeDots vibe={date.debrief.vibe} /> : <Badge label={t('dateCard.done')} tone="positive" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: space.lg,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  awaiting: { backgroundColor: colors.accentSoft, borderColor: 'rgba(255,143,184,0.35)', borderWidth: 1 },
  block: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    gap: 2,
  },
  blockDay: { fontFamily: fonts.serif, fontSize: 38, lineHeight: 40, color: colors.textPrimary },
  blockTime: { marginTop: space.xs, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.full, backgroundColor: 'rgba(0,0,0,0.25)' },
  body: { flex: 1, gap: 6, justifyContent: 'center', paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  detail: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  debrief: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: space.md, paddingVertical: 5, borderRadius: radius.full, backgroundColor: colors.accent },
  past: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  cancelled: { opacity: 0.55 },
  struck: { textDecorationLine: 'line-through' },
  vibe: { flexDirection: 'row', gap: 2 },
});

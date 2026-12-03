import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { readRadar } from '@/domain/radar';
import type { PersonReading } from '@/domain/reading';
import { useNow } from '@/hooks/useNow';
import { useDatesStore } from '@/state/datesStore';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';
import { BalanceBar, FriendzoneGauge, VerdictBadge } from './RadarParts';

/** The person page's way into the Radar: the verdict, the balance, and the first red flag. */
export function RadarCard({ reading }: { reading: PersonReading }): React.ReactElement {
  const dates = useDatesStore((s) => s.dates);
  const now = useNow();
  const radar = useMemo(() => readRadar(reading, dates, now), [reading, dates, now]);
  const { person } = reading;
  const red = radar.flags.find((f) => f.kind === 'red');
  return (
    <Card
      testID="person-radar"
      onPress={() => router.push({ pathname: '/person/[id]/radar', params: { id: person.id } })}
      accessibilityLabel={t('radar.card.a11y', { verdict: radar.friendzone.title, balance: radar.investment.title })}
      accessibilityHint={t('radar.card.hint')}
      style={styles.card}
    >
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="metadata" color="textTertiary">
            {t('radar.card.eyebrow')}
          </Text>
          <Text variant="title">{radar.friendzone.title}</Text>
        </View>
        <VerdictBadge verdict={radar.friendzone.verdict} />
      </View>
      <FriendzoneGauge score={radar.friendzone.score} />
      {radar.investment.myShare !== null ? (
        <View style={styles.balance}>
          <Text variant="caption" color="textSecondary">
            {radar.investment.headline || radar.investment.title}
          </Text>
          <BalanceBar myShare={radar.investment.myShare} name={person.name} height={6} />
        </View>
      ) : null}
      {red ? (
        <View style={styles.flag}>
          <Icon name="flag" size={14} color="warning" />
          <Text variant="small" color="textSecondary" style={styles.flex}>
            {red.title}
          </Text>
        </View>
      ) : null}
      <View style={styles.link}>
        <Text variant="label" color="primary" style={styles.flex}>
          {t('radar.card.open')}
        </Text>
        <Icon name="arrow-right" size={16} color="primary" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  balance: { gap: 6 },
  flag: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});

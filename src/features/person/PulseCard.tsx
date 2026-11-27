import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { RISK_LABEL, type RiskLevel } from '@/domain/ghosting';
import type { PersonReading } from '@/domain/reading';
import { HEALTH_LABEL } from '@/domain/signals';
import { Badge } from '@/ui/Badge';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { AnimatedBar, Sparkline } from '@/ui/Meter';
import { Text } from '@/ui/Text';
import type { Tone } from '@/design/colors';
import { t } from '@/i18n';

export const RISK_TONE: Record<RiskLevel, Tone> = {
  unknown: 'muted',
  low: 'positive',
  watch: 'primary',
  elevated: 'warning',
  high: 'negative',
};

function MetricRow({ label, value, note, color }: { label: string; value: number | null; note: string; color: string }): React.ReactElement {
  return (
    <View style={styles.metric} accessible accessibilityLabel={`${label}: ${value === null ? t('reading.noData') : t('reading.outOf', { value: Math.round(value) })}. ${note}`}>
      <View style={styles.metricHead}>
        <Text variant="smallStrong" color="textSecondary" style={styles.flex}>
          {label}
        </Text>
        <Text variant="subheading">{value === null ? '—' : Math.round(value)}</Text>
        <Text variant="caption" color="textTertiary">
          /100
        </Text>
      </View>
      <AnimatedBar value={(value ?? 0) / 100} color={color} />
      <Text variant="caption" color="textTertiary">
        {note}
      </Text>
    </View>
  );
}

/** Compact conversation intelligence: health, engagement, momentum, trend. */
export function PulseCard({ reading }: { reading: PersonReading }): React.ReactElement {
  const { signals, ghost, person } = reading;
  const [w, setW] = useState(0);
  const momentumColor = signals.momentum === 'rising' ? colors.positive : signals.momentum === 'cooling' ? colors.warning : signals.momentum === 'stalled' ? colors.negative : colors.primary;
  return (
    <Card
      testID="pulse-card"
      onPress={() => router.push({ pathname: '/person/[id]/signals', params: { id: person.id } })}
      accessibilityLabel={t('pulse.a11y', { health: HEALTH_LABEL[signals.health], status: ghost.status })}
      accessibilityHint={t('pulse.hint')}
      style={styles.card}
    >
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text variant="metadata" color="textTertiary">
            {t('pulse.health')}
          </Text>
          <Text variant="title">{HEALTH_LABEL[signals.health]}</Text>
        </View>
        <Badge label={RISK_LABEL[ghost.level]} tone={RISK_TONE[ghost.level]} />
      </View>
      <Text variant="small" color="textSecondary">
        {ghost.status}
      </Text>
      <View style={styles.metrics}>
        <MetricRow label={t('person.statEngagement')} value={signals.metrics.engagement.value} note={signals.metrics.engagement.note} color={colors.primary} />
        <MetricRow label={t('person.statMomentum')} value={signals.metrics.momentum.value} note={signals.metrics.momentum.note} color={momentumColor} />
      </View>
      {signals.series.length >= 2 ? (
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={styles.spark}>
          <Sparkline values={signals.series} width={w} height={44} color={colors.primary} />
          <Text variant="caption" color="textTertiary">
            {t('pulse.spark')}
          </Text>
        </View>
      ) : null}
      <View style={styles.link}>
        <Text variant="label" color="primary" style={styles.flex}>
          {t('person.fullReading')}
        </Text>
        <Icon name="arrow-right" size={16} color="primary" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.lg },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  metrics: { gap: space.lg },
  metric: { gap: 6 },
  metricHead: { flexDirection: 'row', alignItems: 'baseline' },
  spark: { gap: 2 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flex: { flex: 1 },
});

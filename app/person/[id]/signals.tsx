import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, personColor, toneColor } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import { RISK_LABEL } from '@/domain/ghosting';
import { formatMins, HEALTH_LABEL, METRIC_HOW, type Metric, type MetricKey } from '@/domain/signals';
import { EmptyState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { RISK_TONE } from '@/features/person/PulseCard';
import { runMoveCta } from '@/features/person/NextMoveCard';
import { useReading } from '@/hooks/useReadings';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon, type IconName } from '@/ui/Icon';
import { AnimatedBar, Sparkline } from '@/ui/Meter';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t, quote } from '@/i18n';

const ORDER: MetricKey[] = ['engagement', 'momentum', 'reciprocity', 'curiosity', 'warmth', 'flirt', 'responsiveness', 'initiative'];

const METRIC_ICON: Record<MetricKey, IconName> = {
  engagement: 'activity',
  momentum: 'trending-up',
  reciprocity: 'repeat',
  curiosity: 'help-circle',
  warmth: 'sun',
  flirt: 'heart',
  responsiveness: 'clock',
  initiative: 'send',
};

function trendIcon(trend: Metric['trend']): IconName | null {
  if (trend === 'up') return 'arrow-up-right';
  if (trend === 'down') return 'arrow-down-right';
  if (trend === 'flat') return 'arrow-right';
  return null;
}

/** Score color: the same rule everywhere a score is drawn. */
const scoreColor = (v: number | null) => (v === null ? colors.textTertiary : v >= 60 ? colors.positive : v >= 35 ? colors.primary : colors.warning);

/** One signal: icon, name, trend, score /100, a bar that fills in, and what it means. */
function MetricRow({ m, explain, index }: { m: Metric; explain: boolean; index: number }): React.ReactElement {
  const trend = trendIcon(m.trend);
  const color = scoreColor(m.value);
  return (
    <View style={styles.metric} accessible accessibilityLabel={t('reading.metricA11y', { label: m.label, value: m.value === null ? t('reading.noData') : t('reading.outOf', { value: m.value }), note: m.note })}>
      <View style={styles.metricHead}>
        <View style={[styles.metricIcon, { backgroundColor: `${color}22` }]}>
          <Icon name={METRIC_ICON[m.key]} size={14} tint={color} />
        </View>
        <Text variant="smallStrong" style={styles.flex}>
          {m.label}
        </Text>
        {trend ? <Icon name={trend} size={14} tint={m.trend === 'down' ? colors.warning : m.trend === 'up' ? colors.positive : colors.textTertiary} /> : null}
        <Text variant="subheading" tint={color}>
          {m.value === null ? '—' : m.value}
        </Text>
        <Text variant="caption" color="textTertiary">
          /100
        </Text>
      </View>
      <AnimatedBar value={(m.value ?? 0) / 100} color={color} delay={index * stagger} />
      <Text variant="caption" color="textSecondary">
        {m.note}
      </Text>
      {explain ? (
        <Text variant="caption" color="textTertiary">
          {METRIC_HOW[m.key]}
        </Text>
      ) : null}
    </View>
  );
}

function StatTile({ icon, label, value, tint }: { icon: IconName; label: string; value: string; tint: string }): React.ReactElement {
  return (
    <View style={styles.tile}>
      <View style={[styles.tileIcon, { backgroundColor: `${tint}22` }]}>
        <Icon name={icon} size={15} tint={tint} />
      </View>
      <Text variant="caption" color="textTertiary" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="subheading">{value}</Text>
    </View>
  );
}

/** Average length, or a dash when that side hasn't written anything yet. */
function wordsLabel(wrote: boolean, avg: number): string {
  if (!wrote) return '—';
  const n = Math.max(1, Math.round(avg));
  return n === 1 ? t('reading.word') : t('reading.words', { count: n });
}

export default function SignalsScreen(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const reading = useReading(id);
  const [w, setW] = useState(0);
  const [explain, setExplain] = useState(false);

  if (!reading) return <Screen back><EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} /></Screen>;
  const { person, signals: s, ghost, move } = reading;

  if (s.count === 0) {
    return (
      <Screen back title={t('reading.nav')} testID="screen-signals">
        <EmptyState
          title={t('reading.empty.title')}
          body={t('reading.empty.body', { name: person.name })}
          action={{ label: t('preview.addMessages'), icon: 'plus', onPress: () => router.push({ pathname: '/import', params: { personId: person.id, mode: 'screenshot' } }) }}
        />
      </Screen>
    );
  }

  const hue = personColor(person.hue);
  const risk = toneColor[RISK_TONE[ghost.level]];
  const engagement = s.metrics.engagement;
  const momentum = s.metrics.momentum;

  return (
    <Screen
      back
      title={t('reading.title', { name: person.name })}
      navTitle={t('reading.nav')}
      subtitle={t('reading.subtitle')}
      testID="screen-signals"
      footer={move.cta ? <Button label={move.cta.label} icon="arrow-right" onPress={() => runMoveCta(move, person.id)} size="lg" full /> : undefined}
    >
      <Animated.View entering={FadeInDown.duration(320)} style={styles.hero}>
        <LinearGradient colors={[`${hue}33`, `${hue}0A`, 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.heroHead}>
          <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={52} ring={hue} />
          <View style={styles.flex}>
            <Text variant="metadata" color="textTertiary">
              {t('pulse.health')}
            </Text>
            <Text style={styles.health}>{HEALTH_LABEL[s.health]}</Text>
          </View>
          <Badge label={RISK_LABEL[ghost.level]} tone={RISK_TONE[ghost.level]} />
        </View>
        <View style={styles.heroMetrics}>
          {[engagement, momentum].map((m, i) => (
            <View key={m.key} style={styles.heroMetric}>
              <View style={styles.metricHead}>
                <Text variant="smallStrong" color="textSecondary" style={styles.flex}>
                  {m.label}
                </Text>
                <Text style={[styles.big, { color: scoreColor(m.value) }]}>{m.value === null ? '—' : m.value}</Text>
                <Text variant="caption" color="textTertiary">
                  /100
                </Text>
              </View>
              <AnimatedBar value={(m.value ?? 0) / 100} color={scoreColor(m.value)} height={7} delay={150 + i * 120} />
              <Text variant="caption" color="textTertiary">
                {m.note}
              </Text>
            </View>
          ))}
        </View>
        {s.series.length >= 2 ? (
          <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={styles.spark}>
            <Sparkline values={s.series} width={w} height={56} color={hue} />
            <View style={styles.axis}>
              <Text variant="caption" color="textTertiary">{t('reading.earlier')}</Text>
              <Text variant="caption" color="textTertiary">{t('reading.recently')}</Text>
            </View>
          </View>
        ) : null}
      </Animated.View>

      <Section title={t('reading.watch')}>
        <View style={[styles.watch, { borderLeftColor: risk.fg }]} testID="ghost-card">
          <View style={styles.watchHead}>
            <Fil mood={ghost.level === 'high' ? 'sleepy' : ghost.level === 'elevated' ? 'worried' : ghost.level === 'low' ? 'happy' : 'thinking'} size={48} pose="peek" aura={false} particles={false} />
            <Text variant="subheading" style={styles.flex}>
              {ghost.status}
            </Text>
          </View>
          <View style={styles.tiles}>
            <StatTile icon="trending-up" label={t('reading.momentum')} value={ghost.momentumLine} tint={risk.fg} />
            <StatTile icon="refresh-cw" label={t('reading.change')} value={ghost.change} tint={colors.primary} />
          </View>
          {ghost.reasons.length ? (
            <View style={styles.reasons}>
              <Text variant="metadata" color="textTertiary">
                {t('reading.reasoning')}
              </Text>
              {ghost.reasons.map((r, i) => (
                <View key={`${i}-${r}`} style={styles.reason}>
                  <View style={[styles.bullet, { backgroundColor: risk.fg }]} />
                  <Text variant="small" color="textSecondary" style={styles.flex}>
                    {r}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.advice}>
            <Icon name="zap" size={16} color="primary" />
            <View style={styles.flex}>
              <Text variant="metadata" color="primary">{t('reading.recommended')}</Text>
              <Text variant="subheading">{ghost.action.title}</Text>
              <Text variant="small" color="textSecondary">{ghost.action.detail}</Text>
            </View>
          </View>
        </View>
      </Section>

      <Section title={t('reading.signals')} action={{ label: explain ? t('reading.howHide') : t('reading.howShow'), onPress: () => setExplain((v) => !v) }}>
        <Card style={styles.metrics}>
          {explain ? (
            <Text variant="small" color="textSecondary">
              {t('reading.howIntro')}
            </Text>
          ) : null}
          {ORDER.filter((k) => k !== 'engagement' && k !== 'momentum').map((k, i) => (
            <MetricRow key={k} m={s.metrics[k]} explain={explain} index={i} />
          ))}
        </Card>
      </Section>

      <Section title={t('reading.rhythm')}>
        <View style={styles.grid}>
          <StatTile icon="clock" label={t('reading.theyReply')} value={s.theirReplyMins !== null ? `~${formatMins(s.theirReplyMins)}` : '—'} tint={colors.accent} />
          <StatTile icon="clock" label={t('reading.youReply')} value={s.myReplyMins !== null ? `~${formatMins(s.myReplyMins)}` : '—'} tint={colors.primary} />
          <StatTile icon="align-left" label={t('reading.theirLength')} value={wordsLabel(person.messages.some((m) => m.from === 'them'), s.theirAvgWords)} tint={colors.accent} />
          <StatTile icon="align-left" label={t('reading.yourLength')} value={wordsLabel(person.messages.some((m) => m.from === 'me'), s.myAvgWords)} tint={colors.primary} />
        </View>
        {!s.timed ? (
          <Text variant="caption" color="textTertiary">
            {t('reading.timingNote')}
          </Text>
        ) : null}
      </Section>

      {s.unansweredFromThem.length > 0 ? (
        <Section title={t('reading.waiting')}>
          {s.unansweredFromThem.map((q, i) => (
            <View key={`${i}-${q}`} style={styles.question}>
              <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={28} />
              <View style={[styles.questionBubble, { backgroundColor: hue }]}>
                <Text variant="body" tint={colors.onPrimary}>
                  {q}
                </Text>
              </View>
            </View>
          ))}
        </Section>
      ) : null}

      {person.reading && (person.reading.positives.length > 0 || person.reading.negatives.length > 0) ? (
        <Section title={t('reading.fromLast')}>
          <Card style={styles.observations}>
            {[...person.reading.positives.map((o) => ({ ...o, good: true })), ...person.reading.negatives.map((o) => ({ ...o, good: false }))].map((o, i) => (
              <View key={`${i}-${o.text}`} style={styles.reason}>
                <View style={[styles.metricIcon, { backgroundColor: o.good ? colors.positiveSoft : colors.warningSoft }]}>
                  <Icon name={o.good ? 'check' : 'alert-triangle'} size={13} color={o.good ? 'positive' : 'warning'} />
                </View>
                <Text variant="small" style={styles.flex}>
                  {o.text}
                  {o.evidence ? <Text variant="small" color="textTertiary">{`  ${quote(o.evidence)}`}</Text> : null}
                </Text>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  health: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 34, color: colors.textPrimary },
  heroMetrics: { gap: space.lg },
  heroMetric: { gap: 6 },
  big: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 26 },
  spark: { gap: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  watch: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderLeftWidth: 3 },
  watchHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, flexBasis: '45%', gap: 4, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceElevated },
  tileIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  reasons: { gap: space.xs },
  reason: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', paddingVertical: 3 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  advice: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  metrics: { gap: space.lg },
  metric: { gap: 6 },
  metricHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  metricIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  question: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  questionBubble: { flexShrink: 1, paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg - 4, borderBottomLeftRadius: 6, backgroundColor: colors.surfaceHigh },
  observations: { gap: space.sm },
});

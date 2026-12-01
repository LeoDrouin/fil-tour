import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, toneColor } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import { EmptyState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { FilBubble } from '@/fil/FilBubble';
import { useInsights } from '@/hooks/useReadings';
import { weekday } from '@/utils/time';
import { Card } from '@/ui/Card';
import { Bar, MiniBars } from '@/ui/Meter';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

export default function InsightsScreen(): React.ReactElement {
  const insights = useInsights();
  const now = new Date();
  const dayLabels = Array.from({ length: 7 }, (_, i) => weekday(new Date(now.getTime() - (6 - i) * 86400_000).toISOString()).slice(0, 3).replace('.', ''));
  const maxFunnel = Math.max(1, insights.funnel[0]?.value ?? 1);

  if (!insights.hasData) {
    return (
      <Screen wide back title={t('insights.title')} testID="screen-insights">
        <EmptyState title={t('insights.empty.title')} body={t('insights.empty.body')} action={{ label: t('insights.empty.add'), icon: 'plus', onPress: () => router.push('/person/new') }} />
      </Screen>
    );
  }

  return (
    <Screen wide back title={t('insights.title')} subtitle={t('insights.subtitle')} testID="screen-insights">
      <View style={styles.take}>
        <Fil mood="proud" size={72} pose="peek" aura={false} />
        <View style={styles.flex}>
          <FilBubble text={insights.filTake} />
        </View>
      </View>

      <View style={styles.stats}>
        {insights.stats.map((s, i) => (
          <Animated.View key={s.key} entering={FadeInDown.delay(i * stagger)} style={styles.stat}>
            <Text variant="number">{s.value}</Text>
            <Text variant="smallStrong">{s.label}</Text>
            <Text variant="caption" color="textTertiary">{s.hint}</Text>
          </Animated.View>
        ))}
      </View>

      <Section title={t('insights.week')}>
        <Card>
          <MiniBars values={insights.weekActivity} labels={dayLabels} />
          <Text variant="caption" color="textTertiary" style={styles.top}>{t('insights.weekHint')}</Text>
        </Card>
      </Section>

      <Section title={t('insights.funnel')}>
        <Card>
          <View style={styles.funnel}>
            {insights.funnel.map((f) => (
              <View key={f.label} style={styles.funnelRow}>
                <Text variant="smallStrong" style={styles.funnelLabel} numberOfLines={1} adjustsFontSizeToFit>{f.label}</Text>
                <View style={styles.flex}>
                  <Bar value={(f.value / maxFunnel) * 100} height={10} color={colors.primary} />
                </View>
                <Text variant="smallStrong" style={styles.funnelValue}>{f.value}</Text>
              </View>
            ))}
          </View>
          <Text variant="caption" color="textTertiary" style={styles.top}>{t('insights.funnelHint')}</Text>
        </Card>
      </Section>

      {insights.topEngaged.length ? (
        <Section title={t('insights.top')}>
          {insights.topEngaged.map((row) => (
            <Pressable key={row.personId} depth="subtle" onPress={() => router.push({ pathname: '/person/[id]', params: { id: row.personId } })} accessibilityLabel={t('insights.topA11y', { name: row.name, value: row.engagement })} style={styles.engaged}>
              <Text variant="subheading" style={styles.engagedName}>{row.name}</Text>
              <View style={styles.flex}>
                <Bar value={row.engagement} color={colors.accent} />
              </View>
              <Text variant="smallStrong">{row.engagement}</Text>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {insights.patterns.length ? (
        <Section title={t('insights.patterns')}>
          {insights.patterns.map((p) => (
            <Card key={p.id}>
              <View style={styles.patternHead}>
                <View style={[styles.dot, { backgroundColor: toneColor[p.tone].fg }]} />
                <Text variant="subheading" style={styles.flex}>{p.title}</Text>
              </View>
              <Text variant="small" color="textSecondary" style={styles.top}>{p.detail}</Text>
            </Card>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  take: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stat: { width: '47.5%', flexGrow: 1, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 2 },
  top: { marginTop: space.sm },
  funnel: { gap: space.md },
  funnelRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  funnelLabel: { width: 92 },
  funnelValue: { width: 28, textAlign: 'right' },
  engaged: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  engagedName: { width: 90 },
  patternHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

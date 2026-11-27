import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { Fil } from '@/fil/Fil';
import { FilBubble } from '@/fil/FilBubble';
import { NeedsYouList } from '@/features/home/HomeParts';
import { useBrief } from '@/hooks/useReadings';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { goBack } from '@/utils/nav';
import { t, tn } from '@/i18n';

function Line({ icon, color, text, index }: { icon: IconName; color: string; text: string; index: number }): React.ReactElement {
  return (
    <Animated.View entering={FadeInDown.delay(200 + index * 90).duration(360)} style={styles.line}>
      <View style={[styles.lineIcon, { backgroundColor: `${color}1F` }]}>
        <Icon name={icon} size={16} tint={color} />
      </View>
      <Text variant="bodyStrong" style={styles.flex}>
        {text}
      </Text>
    </Animated.View>
  );
}

export default function DailyBrief(): React.ReactElement {
  const { brief, presence, readings } = useBrief();
  const people = useMemo(() => new Map(readings.map((r) => [r.person.id, r.person])), [readings]);

  const lines: { icon: IconName; color: string; text: string }[] = [];
  if (brief.needsAttention) lines.push({ icon: 'alert-circle', color: colors.primary, text: tn('brief.line.attention_one', 'brief.line.attention_other', brief.needsAttention) });
  if (brief.dateOpportunities) lines.push({ icon: 'heart', color: colors.accent, text: tn('brief.line.opps_one', 'brief.line.opps_other', brief.dateOpportunities) });
  if (brief.losingMomentum) lines.push({ icon: 'trending-down', color: colors.warning, text: tn('brief.line.losing_one', 'brief.line.losing_other', brief.losingMomentum) });
  if (brief.nextDate) lines.push({ icon: 'calendar', color: colors.secondary, text: t('brief.line.date', { name: brief.nextDate.person.name, when: brief.nextDate.label }) });

  return (
    <Screen close testID="screen-brief" footer={<Button label={brief.items.length ? t('brief.go') : t('brief.backHome')} size="lg" full onPress={() => goBack('/(tabs)')} />}>
      <Animated.View entering={FadeInDown.duration(400)} style={styles.head}>
        <Text variant="metadata" color="primary">
          {brief.greeting}
        </Text>
        <Text variant="hero">{brief.headline}</Text>
      </Animated.View>
      <View style={styles.filWrap}>
        <Fil mood={presence.mood} size={110} />
      </View>
      {lines.length ? (
        <Section title={t('brief.youHave')}>
          <View style={styles.lines}>
            {lines.map((l, i) => (
              <Line key={`${i}-${l.text}`} {...l} index={i} />
            ))}
          </View>
        </Section>
      ) : (
        <Text variant="body" color="textSecondary" align="center">
          {t('brief.nothing')}
        </Text>
      )}
      <Section title={t('brief.recommends')}>
        <FilBubble text={brief.recommendation} tail="none" size="lg" />
      </Section>
      {brief.items.length ? (
        <Section title={t('brief.startHere')}>
          <NeedsYouList items={brief.items} people={people} />
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.sm, paddingTop: space.lg },
  filWrap: { alignItems: 'center' },
  lines: { gap: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  lineIcon: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});

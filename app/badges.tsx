import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { useDesktop } from '@/design/responsive';
import { stagger } from '@/design/motion';
import { daysLeftInMonth } from '@/domain/badges';
import { BADGE_META, BadgeIcon, CHALLENGE_META, badgeHint, badgeName } from '@/features/goals/BadgeIcon';
import { useBadges } from '@/hooks/useBadges';
import { t, tn, type Key } from '@/i18n';
import { Icon } from '@/ui/Icon';
import { AnimatedBar } from '@/ui/Meter';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { monthName } from '@/utils/time';

export default function Badges(): React.ReactElement {
  const desktop = useDesktop();
  const { badges, challenges, now } = useBadges();
  const earned = badges.filter((b) => b.earned).length;
  const month = monthName(now.getMonth(), true);

  return (
    <Screen wide back title={t('badges.title')} subtitle={t('badges.subtitle')} testID="screen-badges">
      <Section title={`${t('badges.challenges')} · ${month}`}>
        <View style={styles.monthPill}>
          <Icon name="clock" size={12} color="textSecondary" />
          <Text variant="caption" color="textSecondary">
            {tn('badges.daysLeft_one', 'badges.daysLeft_other', daysLeftInMonth(now))}
          </Text>
        </View>
        {challenges.map((c, i) => {
          const meta = CHALLENGE_META[c.id];
          const tint = c.complete ? colors.positive : meta.color;
          return (
            <Animated.View key={c.id} entering={FadeInDown.delay(i * stagger).duration(300)} style={[styles.challenge, c.complete && styles.done]} testID={`challenge-${c.id}`}>
              <View style={[styles.icon, { backgroundColor: `${tint}22` }]}>
                <Icon name={c.complete ? 'check' : meta.icon} size={18} tint={tint} />
              </View>
              <View style={styles.flex}>
                <View style={styles.row}>
                  <Text variant="bodyStrong" style={styles.flex}>
                    {t(`challenge.${c.id}` as Key)}
                  </Text>
                  <Text variant="label" tint={tint}>
                    {c.done}/{c.target}
                  </Text>
                </View>
                <AnimatedBar value={c.done / c.target} color={tint} height={6} delay={i * stagger} />
              </View>
            </Animated.View>
          );
        })}
      </Section>

      <Section title={`${t('badges.collection')} · ${t('badges.count', { earned, total: badges.length })}`}>
        <View style={styles.grid}>
          {badges.map((b, i) => (
            <Animated.View key={b.id} entering={FadeInDown.delay(i * 30).duration(280)} style={[styles.badge, desktop && styles.badgeDesktop, b.earned && { borderColor: `${BADGE_META[b.id].color}55` }]} testID={`badge-${b.id}`}>
              <BadgeIcon id={b.id} earned={b.earned} size={56} />
              <Text variant="label" align="center" numberOfLines={2} color={b.earned ? 'textPrimary' : 'textSecondary'}>
                {badgeName(b.id, b.secret)}
              </Text>
              {/* In full: it says how to earn the badge, cut short it says nothing. */}
              <Text variant="caption" align="center" color="textTertiary">
                {badgeHint(b.id, b.secret)}
              </Text>
              {!b.earned && !b.secret && b.target > 1 ? (
                <View style={styles.badgeBar}>
                  <AnimatedBar value={b.current / b.target} color={BADGE_META[b.id].color} height={4} />
                </View>
              ) : null}
            </Animated.View>
          ))}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  monthPill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.surface },
  challenge: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  done: { backgroundColor: colors.positiveSoft, borderColor: 'rgba(110,226,174,0.3)' },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  badge: { flexBasis: '31%', alignItems: 'center', gap: 6, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  badgeBar: { width: '80%', marginTop: 2 },
  // Five to a line on a computer: the ten badges in two even rows.
  badgeDesktop: { flexBasis: '19%', flexGrow: 1 },
});

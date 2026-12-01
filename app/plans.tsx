import React, { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { useDesktop } from '@/design/responsive';
import { PAID_PLANS, PLAN_INFO } from '@/domain/plans';
import { PLAN_STYLE, PlanBadge } from '@/features/plans/PlanBadge';
import { planBenefits, planPrice } from '@/features/plans/planInfo';
import { t } from '@/i18n';
import { refreshAccount } from '@/services/account';
import { usePlan, useSession } from '@/services/supabase';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export default function Plans(): React.ReactElement {
  const desktop = useDesktop();
  const session = useSession();
  const current = usePlan();
  // The plan shown as "yours" is read again on every visit: it may have just changed.
  useFocusEffect(
    useCallback(() => {
      void refreshAccount();
    }, []),
  );

  return (
    <Screen wide back title={t('plans.title')} subtitle={t('plans.subtitle')} testID="screen-plans">
      {!session ? (
        <View style={styles.signedOut}>
          <Text variant="small" color="textSecondary">
            {t('plans.signedOut')}
          </Text>
          <Button label={t('account.signUp')} icon="user-plus" size="sm" onPress={() => router.push('/account')} />
        </View>
      ) : null}

      {current === 'free' ? (
        <View style={styles.currentFree} testID="plan-free">
          <PlanBadge plan="free" size="md" />
          <Text variant="small" color="textSecondary" style={styles.flex}>
            {t('plans.currentFree', { count: PLAN_INFO.free.dailyAI })}
          </Text>
        </View>
      ) : null}

      {/* A computer shows the three plans side by side, to compare at a glance. */}
      <View style={desktop ? styles.row : styles.column}>
      {PAID_PLANS.map((plan) => {
        const isCurrent = !!session && plan === current;
        const accent = PLAN_STYLE[plan].fg;
        return (
          <View key={plan} style={[styles.card, desktop && styles.cardDesktop, isCurrent && { borderColor: accent }]} testID={`plan-${plan}`}>
            <View style={styles.head}>
              <PlanBadge plan={plan} size="md" />
              {isCurrent ? (
                <Text variant="caption" tint={accent}>
                  {t('plans.current')}
                </Text>
              ) : null}
            </View>
            <Text variant="title">{planPrice(plan)}</Text>
            <View style={styles.perDay}>
              <Icon name="cpu" size={16} tint={accent} />
              <Text variant="bodyStrong">{t('plans.perDay', { count: PLAN_INFO[plan].dailyAI })}</Text>
            </View>
            <View style={styles.benefits}>
              {planBenefits(plan).map((b) => (
                <View key={b.key} style={styles.benefit}>
                  <Icon name={b.icon} size={15} tint={accent} />
                  <Text variant="small" color="textSecondary" style={styles.flex}>
                    {t(b.key, b.params)}
                  </Text>
                </View>
              ))}
            </View>
            {desktop ? <View style={styles.flex} /> : null}
            {!isCurrent ? <Button label={t('plans.soon')} variant="secondary" full disabled onPress={() => undefined} /> : null}
          </View>
        );
      })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  signedOut: { gap: space.sm, alignItems: 'flex-start' },
  card: { gap: space.md, padding: space.xl, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  perDay: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  benefits: { gap: space.sm },
  currentFree: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  column: { gap: space.xxl },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: space.lg },
  cardDesktop: { flex: 1, minWidth: 0 },
});

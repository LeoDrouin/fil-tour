import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { planAllows, requiredPlan } from '@/domain/plans';
import { supabase, usePlan } from '@/services/supabase';
import { useAccountStore } from '@/state/accountStore';
import { useProfileStore } from '@/state/profileStore';
import { Loading } from '@/ui/Loading';
import { t } from '@/i18n';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { PlanBadge } from './PlanBadge';
import { planBenefits } from './planInfo';

export type FeatureAccess = 'loading' | 'allowed' | 'blocked';

/**
 * Whether the user's plan opens an AI feature. Without accounts (development),
 * everything stays open, like the server does. While the account loads, the
 * plan last seen on this phone decides, so a paying user never sees the gate
 * flash at launch; 'loading' only when there is none yet.
 */
export function useFeatureAccess(task: string): FeatureAccess {
  const plan = usePlan();
  const loaded = useAccountStore((s) => s.loaded);
  const lastPlan = useProfileStore((s) => s.profile.lastPlan);
  if (!supabase) return 'allowed';
  const effective = loaded ? plan : lastPlan;
  if (!effective) return 'loading';
  return planAllows(effective, task) ? 'allowed' : 'blocked';
}

export function useFeatureAllowed(task: string): boolean {
  return useFeatureAccess(task) === 'allowed';
}

/** The plan benefit that is the locked feature itself: listed first, so the gate says what it opens. */
const TASK_PERK: Readonly<Record<string, string>> = {
  transform: 'plans.b.rewrite',
  profileReview: 'plans.b.profile',
  debrief: 'plans.b.followUp',
  ask: 'plans.b.ask',
  practice: 'plans.b.practice',
  compatibility: 'plans.b.compat',
  photoRank: 'plans.b.photoRank',
  bio: 'plans.b.bio',
};

/** Shows the feature when the plan includes it; otherwise, what it takes to unlock it. */
export function PlanGate({ task, children }: { task: string; children: React.ReactNode }): React.ReactElement {
  const access = useFeatureAccess(task);
  if (access === 'allowed') return <>{children}</>;
  if (access === 'loading') return <Loading />;
  const needed = requiredPlan(task) ?? 'gold';
  const vipOnly = needed === 'vip';
  const own = TASK_PERK[task];
  const all = planBenefits(needed).filter((b) => b.key !== 'plans.b.cancel' && b.key !== 'plans.b.badge');
  const perks = [...all.filter((b) => b.key === own), ...all.filter((b) => b.key !== own)].slice(0, 5);
  return (
    <View style={styles.card} testID={`plan-gate-${task}`}>
      <LinearGradient colors={['rgba(242,196,109,0.22)', 'rgba(255,143,184,0.08)', 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.badges}>
        {vipOnly ? null : <PlanBadge plan="gold" size="md" />}
        <PlanBadge plan="vip" size="md" />
      </View>
      <Text variant="heading">{t(vipOnly ? 'gate.titleVip' : 'gate.title')}</Text>
      <Text variant="small" color="textSecondary">
        {t(vipOnly ? 'gate.bodyVip' : 'gate.body')}
      </Text>
      <View style={styles.perks}>
        {perks.map((b) => (
          <View key={b.key} style={styles.perk} testID={b.key === own ? 'plan-gate-this' : undefined}>
            <Icon name={b.icon} size={14} tint={colors.gold} />
            <Text variant={b.key === own ? 'smallStrong' : 'small'} style={styles.flex}>
              {t(b.key, b.params)}
            </Text>
          </View>
        ))}
      </View>
      <Button testID="plan-gate-see" label={t('plans.see')} icon="star" full onPress={() => router.push('/plans')} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(242,196,109,0.35)', overflow: 'hidden' },
  badges: { flexDirection: 'row', gap: space.sm },
  perks: { gap: space.sm },
  perk: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});

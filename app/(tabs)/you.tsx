import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Plan } from '@/domain/plans';
import { PlanBadge } from '@/features/plans/PlanBadge';
import { usageText } from '@/features/plans/planInfo';
import { aiIsTrial, aiQuota, REFERRAL_CREDITS } from '@/domain/plans';
import { useBadges } from '@/hooks/useBadges';
import { useReadings, useWeekGoals } from '@/hooks/useReadings';
import { getLanguage, LANG_LABEL, LANGS, t, type Lang } from '@/i18n';
import { refreshAccount } from '@/services/account';
import { checkAIStatus, type AIStatus } from '@/services/ai/client';
import { aiUsageCounts, usedForPlan, type AIUsageCounts, signOut, usePlan, useSession } from '@/services/supabase';
import { removeSamplePeople } from '@/state/actions';
import { useAccountStore } from '@/state/accountStore';
import { usePeopleStore } from '@/state/peopleStore';
import { favoriteStyle, useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { confirm } from '@/ui/Confirm';
import { Icon } from '@/ui/Icon';
import { TierBadge } from '@/features/goals/TierBadge';
import { tierProgress } from '@/features/goals/WeekRing';
import { AnimatedBar, TIER_STYLE, tierName } from '@/features/goals/tiers';
import { Bar } from '@/ui/Meter';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Divider, Row, Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';

/** The profile card takes the colors of the user's plan. */
const HERO: Record<Plan, readonly [string, string, ...string[]]> = {
  free: ['#33215C', '#5B2E8C', '#8A3FA8'],
  plus: ['#2A1F66', '#4B3BB0', '#7A5CE0'],
  gold: ['#4A3208', '#9C7220', '#D8A93F'],
  vip: ['#4F1747', '#9B2F7E', '#D35BA6'],
};

const WHITE_SOFT = 'rgba(255,255,255,0.78)';

/** Switching language remounts the app (see the root layout); come back here afterwards. */
function changeLanguage(language: Lang): void {
  if (language === getLanguage()) return;
  useProfileStore.getState().update({ language });
  setTimeout(() => router.navigate('/(tabs)/you'), 0);
}

function Stat({ value, label }: { value: string; label: string }): React.ReactElement {
  return (
    <View style={styles.stat}>
      <Text variant="heading" tint="#FFFFFF">
        {value}
      </Text>
      <Text variant="caption" tint={WHITE_SOFT} numberOfLines={2} align="center">
        {label}
      </Text>
    </View>
  );
}

function Trait({ label, value, color }: { label: string; value: number; color: string }): React.ReactElement {
  return (
    <View style={styles.trait}>
      <Text variant="smallStrong" numberOfLines={1} style={styles.traitLabel}>
        {label}
      </Text>
      <View style={styles.flex}>
        <Bar value={value * 100} color={color} height={7} />
      </View>
      <Text variant="caption" color="textTertiary" numberOfLines={1} style={styles.traitPct}>
        {Math.round(value * 100)}%
      </Text>
    </View>
  );
}

export default function You(): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const hasSample = usePeopleStore((s) => s.people.some((p) => p.isSample));
  const { readings } = useReadings();
  const week = useWeekGoals();
  const { badges } = useBadges();
  const session = useSession();
  const plan = usePlan();
  const username = useAccountStore((s) => s.username);
  const isAdmin = useAccountStore((s) => s.isAdmin);
  const aiBonus = useAccountStore((s) => s.aiBonus);
  const [ai, setAi] = useState<AIStatus | null>(null);
  const [usage, setUsage] = useState<AIUsageCounts | null>(null);

  useEffect(() => {
    let alive = true;
    void checkAIStatus().then((s) => alive && setAi(s));
    return () => {
      alive = false;
    };
  }, []);

  // Fresh every time the page comes back into view: using Fil elsewhere changes it.
  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let alive = true;
      // The plan too: it may have changed since (upgrade, cancellation).
      void refreshAccount();
      void aiUsageCounts().then((n) => alive && setUsage(n));
      return () => {
        alive = false;
      };
    }, [session]),
  );

  // An empty name (never set) falls back too, so the header is never blank.
  const name = username || profile.name || t('you.title');
  // Same count as the People tab, so the two never disagree.
  const peopleCount = readings.filter((r) => !r.person.archived).length;
  const fav = favoriteStyle(profile.style);
  const s = profile.style;
  const openStyle = () => router.push('/settings/style');

  const leave = async () => {
    const ok = await confirm({ title: t('account.signOutTitle'), message: t('account.signOutMessage'), confirmLabel: t('account.signOut') });
    if (!ok) return;
    // The tabs layout sends a signed-out user to the login screen by itself; a
    // second redirect from this (by then unmounted) tab fails.
    await signOut();
  };

  return (
    <Screen tab navTitle={t('tab.you')} testID="screen-you">
      <Animated.View entering={FadeInDown.duration(380)}>
        <LinearGradient colors={HERO[plan]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.avatarRing}>
              <Avatar name={name} size={64} hue={3} />
            </View>
            {/* The plan sits under the name so a long username keeps the whole width. */}
            <View style={[styles.flex, styles.identity]}>
              <Text variant="title" tint="#FFFFFF" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityRole="header">
                {name}
              </Text>
              <Text variant="small" tint={WHITE_SOFT} numberOfLines={1}>
                {session?.user.email ?? t(`you.objective.${profile.objective}`)}
              </Text>
              <View style={styles.planChip}>
                <PlanBadge plan={plan} size="md" admin={isAdmin} />
              </View>
            </View>
            {session ? (
              <Pressable onPress={() => router.push('/pseudo')} accessibilityLabel={t('you.editName')} hitSlop={8} style={styles.editName}>
                <Icon name="edit-2" size={16} tint="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>

          <Pressable testID="you-tier" depth="subtle" onPress={() => router.push('/goals')} accessibilityLabel={t('goals.tierA11y', { tier: tierName(week.tier.id) })} style={styles.tier}>
            <TierBadge tier={week.tier.id} size={48} pulse />
            <View style={styles.flex}>
              <Text variant="subheading" tint="#FFFFFF">
                {t('goals.tierLabel', { tier: tierName(week.tier.id) })}
              </Text>
              <AnimatedBar value={tierProgress(week)} color={TIER_STYLE[week.tier.id].tone} height={5} />
              <Text variant="caption" tint={WHITE_SOFT} numberOfLines={2}>
                {week.nextTier ? t('goals.toNext') : t('goals.maxTier')}
              </Text>
            </View>
            <Icon name="chevron-right" size={18} tint="#FFFFFF" />
          </Pressable>

          <View style={styles.stats}>
            <Stat value={String(week.streak)} label={t('you.stat.streak')} />
            <View style={styles.statDivider} />
            <Stat value={String(peopleCount)} label={t('you.stat.people')} />
            <View style={styles.statDivider} />
            <Stat value={usageText(usedForPlan(usage, plan), plan, '/', aiQuota(plan, aiBonus, isAdmin))} label={t(aiIsTrial(plan) && !isAdmin ? 'you.stat.aiTrial' : 'you.stat.ai')} />
          </View>

          <Pressable testID="you-plan" depth="subtle" onPress={() => router.push('/plans')} accessibilityLabel={plan === 'free' ? t('you.upgrade') : t('you.myPlan')} style={styles.cta}>
            <Icon name={plan === 'free' ? 'star' : 'award'} size={15} tint={HERO[plan][1]} />
            <Text variant="label" tint={HERO[plan][1]}>
              {plan === 'free' ? t('you.upgrade') : t('you.myPlan')}
            </Text>
            <Icon name="arrow-right" size={15} tint={HERO[plan][1]} />
          </Pressable>
        </LinearGradient>
      </Animated.View>

      {ai && !ai.configured ? (
        <View style={styles.alert} accessibilityRole="alert" accessibilityLabel={`${t('you.ai.offTitle')}. ${ai.reachable ? t('you.ai.noKey') : t('you.ai.unreachable')} ${t('you.ai.offHint')}`}>
          <Icon name="alert-triangle" size={16} tint={colors.warning} />
          <View style={styles.flex}>
            <Text variant="smallStrong" numberOfLines={2}>{t('you.ai.offTitle')}</Text>
            <Text variant="caption" color="textSecondary" numberOfLines={2}>
              {t('you.ai.offHint')}
            </Text>
          </View>
        </View>
      ) : null}

      {isAdmin ? (
        <View style={styles.group}>
          <Row
            icon="shield"
            iconTint={colors.positive}
            iconBg={colors.positiveSoft}
            label={t('admin.entry')}
            description={t('admin.entryHint')}
            onPress={() => router.push('/admin')}
            testID="you-admin"
          />
        </View>
      ) : null}

      <Section title={t('you.voice')}>
        <Card>
          <View style={styles.voice}>
            <Text variant="small" color="textSecondary">
              {t('you.voiceExplain')}
            </Text>
            <View style={styles.traits}>
              <Trait label={t('you.humor')} value={s.humor} color={colors.secondary} />
              <Trait label={t('you.flirt')} value={s.flirt} color={colors.accent} />
              <Trait label={t('you.direct')} value={s.directness} color={colors.primary} />
            </View>
            <View style={styles.badges}>
              <Badge label={t(`you.tone.${s.tone}`)} tone="primary" />
              <Badge label={t(`you.length.${s.length}`)} tone="muted" dot={false} />
              <Badge label={t(`you.emoji.${s.emoji}`)} tone="muted" dot={false} />
              {fav ? <Badge label={t('you.usuallyPicks', { style: t(`style.${fav}`) })} tone="positive" /> : null}
            </View>
            <Button testID="settings-style" label={t('you.voiceEdit')} icon="sliders" iconRight="arrow-right" full onPress={openStyle} accessibilityHint={t('you.voiceA11y')} />
          </View>
        </Card>
      </Section>

      <Section title={t('you.tools')}>
        <View style={styles.group}>
          <Row icon="user-check" iconTint="#8FC3FF" iconBg="rgba(143,195,255,0.14)" label={t('you.review')} description={t('you.reviewHint')} onPress={() => router.push('/profile-review')} />
          <Divider inset={46} />
          <Row icon="bookmark" iconTint={colors.gold} iconBg={colors.goldSoft} label={t('you.history')} description={t('you.historyHint')} onPress={() => router.push('/history')} />
          <Divider inset={46} />
          <Row icon="target" iconTint={colors.accent} iconBg={colors.accentSoft} label={t('goals.title')} value={`${week.completed}/${week.goals.length}`} onPress={() => router.push('/goals')} />
          <Divider inset={46} />
          <Row testID="you-badges" icon="award" iconTint={colors.gold} iconBg={colors.goldSoft} label={t('badges.row')} value={`${badges.filter((b) => b.earned).length}/${badges.length}`} onPress={() => router.push('/badges')} />
          <Divider inset={46} />
          <Row testID="you-polls" icon="bar-chart-2" iconTint={colors.primary} iconBg={colors.primarySoft} label={t('poll.row')} description={t('poll.rowHint')} onPress={() => router.push('/polls')} />
          <Divider inset={46} />
          <Row testID="you-invite" icon="gift" iconTint={colors.accent} iconBg={colors.accentSoft} label={t('invite.row')} description={t('invite.rowHint', { count: REFERRAL_CREDITS })} onPress={() => router.push('/invite')} />
          {Platform.OS !== 'web' ? (
            <>
              <Divider inset={46} />
              <Row testID="you-keyboard" icon="type" iconTint={colors.primary} iconBg={colors.primarySoft} label={t('keyboard.row')} description={t('keyboard.rowHint')} onPress={() => router.push('/keyboard')} />
            </>
          ) : null}
        </View>
      </Section>

      <Section title={t('you.settings')}>
        <View style={styles.group}>
          <Row
            icon="user"
            iconTint={colors.primary}
            iconBg={colors.primarySoft}
            label={t('account.title')}
            description={session ? t('you.privacyHint') : t('you.accountHint')}
            onPress={() => router.push('/account')}
            testID="settings-account"
          />
          <Divider inset={46} />
          <Row
            icon="bell"
            iconTint={colors.secondary}
            iconBg={colors.secondarySoft}
            label={t('you.notifications')}
            value={profile.notifications.enabled ? t('common.on') : t('common.off')}
            onPress={() => router.push('/settings/notifications')}
            testID="settings-notifications"
          />
          <Divider inset={46} />
          <Row icon="shield" iconTint={colors.positive} iconBg={colors.positiveSoft} label={t('you.privacy')} onPress={() => router.push('/settings/privacy')} testID="settings-privacy" />
          {hasSample ? (
            <>
              <Divider inset={46} />
              <Row
                icon="x-circle"
                label={t('you.removeExample')}
                onPress={() => {
                  removeSamplePeople();
                  toast.info(t('you.exampleRemoved'));
                }}
              />
            </>
          ) : null}
        </View>
        <View style={styles.language}>
          <Icon name="globe" size={16} color="textTertiary" />
          <Text variant="smallStrong" color="textSecondary">
            {t('you.language')}
          </Text>
          <View style={styles.flex}>
            <Segmented accessibilityLabel={t('you.language')} value={getLanguage()} onChange={changeLanguage} options={LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] }))} />
          </View>
        </View>
      </Section>

      {session ? <Button testID="you-sign-out" label={t('account.signOut')} icon="log-out" variant="ghost" onPress={() => void leave()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatarRing: { padding: 3, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.22)' },
  editName: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  planChip: { alignSelf: 'flex-start', marginTop: space.xs, borderRadius: radius.full, backgroundColor: 'rgba(11,10,15,0.55)' },
  identity: { gap: 2 },
  tier: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, paddingRight: space.md, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.22)' },
  stats: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.18)' },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.25)' },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.md, borderRadius: radius.full, backgroundColor: '#FFFFFF' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.md, backgroundColor: colors.warningSoft },
  voice: { gap: space.lg },
  traits: { gap: space.md },
  trait: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  // Minimum widths, not fixed ones: with large system text a word must never break mid-way.
  traitLabel: { minWidth: 84 },
  traitPct: { minWidth: 36, textAlign: 'right' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  language: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
});
